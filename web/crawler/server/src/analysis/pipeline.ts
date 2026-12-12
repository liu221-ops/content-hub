import type {
  AnalysisReport,
  AnalysisReportContent,
  AnalysisSegment,
  ItemMetrics,
  Transcript,
  TranscriptSegment,
} from '@shared/types';
import { transcribe } from '../asr';
import { getItem, insertAnalysisReport, latestItemMetrics, nextReportVersion } from '../db/repo';
import { chat, extractJson } from '../llm/client';
import { extractAudio } from '../media/artifacts';
import { runLocalFeatures } from './features';
import { normalizeReport, normalizeSegments } from './normalize';
import { attachSegmentStats, buildTimeline, buildSpeechStats } from './timeline';
import { applyCommercialRules, promoSignals } from './commercial-rules';
import { ruleChecks, modelChecks, selfTestCheck, summarize } from './validation';
import { writeSegmentShots, attachShots } from './shots';

const SEGMENT_LABELS = ['Hook', '痛点', '论证', '演示', '反转', 'CTA'] as const;

const SEGMENT_SYSTEM = `你是短视频结构分析助手。输入是一条口播/视频的带时间戳字幕。
请把全片切分为功能段落，每段只能使用以下标签之一：${SEGMENT_LABELS.join(' / ')}。
规则：
1. 只依据字幕内容判断，不要臆测画面；
2. 时间戳使用字幕里出现过的秒数，段落按时间升序、互不重叠；
3. 某类段落不存在时不要补；
4. note 用一句中文说明这段在做什么。
只输出 JSON：{"segments":[{"label":"Hook","start":0,"end":3.2,"note":"..."}]}`;

const INTERPRET_SYSTEM = `你是短视频拆解顾问。输入是一条视频的字幕、功能分段和客观数据。
请输出可复用的创作洞察，遵守：
1. 只依据给定材料，材料没有的信息不得编造，尤其是播放量、转化率等数字；
2. 结论要具体到可执行的手法，不写空泛评价；
3. 拿不准的地方写进 risks，而不是写成确定结论。
另外要做两项判断：
A. 商单判定 commercial：他是否在给某个品牌/产品做付费推广。
   - 「无」= 正常的测评、资讯、科普、使用体验。提到品牌、参加发布会、夸产品都属于这一类，不是商单；
   - 「疑似」= 出现明确的推广信号，至少满足一条：口播直接推销并引导购买、给出优惠码/折扣码、
     出现"赞助/合作/广告/官方邀请"等表述、通篇只讲一个品牌且没有负面或对比、明显以带货为目的；
   - 「待确认」= 材料不足以判断（例如只有字幕没有画面，或字幕里听不出推广意图）；
   - 注意：科技测评博主经常深度讲某个品牌，这本身不是商单，不要因为品牌曝光多就判「疑似」；
   - evidence 必须引用材料里的具体内容（原句或屏上文字），没有证据就留空数组；
   - confidence 是 0–1 的自评，证据越硬越高。
B. 可迁移性 transferability：这条视频的结构与手法换到别的选题还能不能用。
   - score 用这四档参照打分：
     · 20 以下：完全依赖特定人物或特定事件，离开就没法用；
     · 20–49：结构松散或高度依赖一手素材，迁移价值低；
     · 50–74：结构清晰但要满足比较苛刻的素材条件；
     · 75 以上：结构明确、条件宽松，换选题照样能套。
   - 不要一律给高分，拿不准就给中间档；
   - reasons 说明为什么能/不能复用；requirements 列复用前必须满足的条件。
只输出 JSON：
{"summary":"一句话概括这条视频为什么成立",
 "structure":"表达结构概述",
 "hooks":["开头钩子手法"],
 "reversals":["反转或预期违背点"],
 "cta":"行动号召内容，没有则为 null",
 "reusablePatterns":["可复用套路"],
 "adaptationSuggestions":["换到自己的选题时怎么改"],
 "risks":["不确定或需要人工复核的点"],
 "commercial":{"verdict":"无","confidence":0.8,"evidence":["原句或屏上文字"],"reason":"判断依据"},
 "transferability":{"score":65,"reasons":["..."],"requirements":["..."]}}`;

let asrChain: Promise<unknown> = Promise.resolve();

function withAsrLock<T>(task: () => Promise<T>): Promise<T> {
  const next = asrChain.then(task, task);
  asrChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function formatTranscript(segments: TranscriptSegment[]): string {
  return segments
    .map((segment) => `[${segment.start.toFixed(1)}-${segment.end.toFixed(1)}] ${segment.text.trim()}`)
    .filter(Boolean)
    .join('\n');
}

function formatMetrics(metrics: ItemMetrics): string {
  const parts: string[] = [];
  if (metrics.like !== null) parts.push(`点赞 ${metrics.like}`);
  if (metrics.comment !== null) parts.push(`评论 ${metrics.comment}`);
  if (metrics.collect !== null) parts.push(`收藏 ${metrics.collect}`);
  if (metrics.share !== null) parts.push(`分享 ${metrics.share}`);
  return parts.join('，') || '无';
}

async function segmentWithLightModel(itemId: number, transcript: Transcript): Promise<AnalysisSegment[]> {
  const result = await chat({
    role: 'light',
    itemId,
    messages: [
      { role: 'system', content: SEGMENT_SYSTEM },
      { role: 'user', content: `字幕：\n${formatTranscript(transcript.segments)}` },
    ],
  });
  const payload = extractJson<{ segments?: unknown }>(result.content);
  const duration = transcript.segments.at(-1)?.end ?? 0;
  return normalizeSegments(payload.segments, duration);
}

async function interpretWithDeepModel(
  itemId: number,
  input: { title: string; text: string; publishedAt: string | null; metrics: ItemMetrics },
  transcript: Transcript,
  segments: AnalysisSegment[],
): Promise<AnalysisReportContent> {
  const segmentText = segments
    .map((segment) => `${segment.label} ${segment.start.toFixed(1)}-${segment.end.toFixed(1)}：${segment.note}`)
    .join('\n');
  const buildMessages = (extra?: string) => [
    { role: 'system' as const, content: INTERPRET_SYSTEM },
    {
      role: 'user' as const,
      content: [
        `标题：${input.title || '无'}`,
        `文案：${input.text || '无'}`,
        `发布时间：${input.publishedAt ?? '未知'}`,
        `客观数据：${formatMetrics(input.metrics)}`,
        `功能分段：\n${segmentText || '无'}`,
        `字幕：\n${formatTranscript(transcript.segments)}`,
        ...(extra ? [extra] : []),
      ].join('\n\n'),
    },
  ];

  const result = await chat({ role: 'deep', itemId, messages: buildMessages() });
  const content = normalizeReport(extractJson<Record<string, unknown>>(result.content));

  // 模型偶尔会漏掉 commercial / transferability 两个字段。
  // 缺任何一个就补一次，并明确点出来，避免报告里出现"未产出"的空洞。
  if (!content.commercial || !content.transferability) {
    const missing = [
      !content.commercial ? 'commercial' : null,
      !content.transferability ? 'transferability' : null,
    ].filter(Boolean).join(' 和 ');
    const retry = await chat({
      role: 'deep',
      itemId,
      messages: buildMessages(`上一次输出缺少 ${missing}，这次必须包含，且按给定结构填写。`),
    });
    const second = normalizeReport(extractJson<Record<string, unknown>>(retry.content));
    content.commercial = content.commercial ?? second.commercial ?? null;
    content.transferability = content.transferability ?? second.transferability ?? null;
  }

  return content;
}

export type ProgressReporter = (layer: string, message: string) => void;

export async function analyzeItem(itemId: number, onProgress?: ProgressReporter): Promise<AnalysisReport> {
  const item = getItem(itemId);
  if (!item) throw new Error('item_not_found');
  if (!item.media_path) throw new Error('media_not_cached');

  onProgress?.('asr', '提取音频');
  const { transcript, local } = await withAsrLock(async () => {
    const audio = await extractAudio(itemId);
    onProgress?.('asr', '语音识别');
    const result = await transcribe(audio);
    onProgress?.('features', '本地特征');
    return { transcript: result, local: await runLocalFeatures(itemId) };
  });
  if (transcript.segments.length === 0) throw new Error('asr_empty');

  onProgress?.('segment', '功能分段');
  const rawSegments = await segmentWithLightModel(itemId, transcript);

  // 字数、占比、原文引用：确定性计算，不靠模型
  const segments = attachSegmentStats(rawSegments, transcript.segments);

  onProgress?.('interpret', '技巧解读');
  const content = await interpretWithDeepModel(
    itemId,
    {
      title: item.title,
      text: item.text,
      publishedAt: item.published_at,
      metrics: latestItemMetrics(itemId),
    },
    transcript,
    segments,
  );

  // 时间轴对齐表：把转写/切点/OCR/能量按结构段归位
  const timeline = buildTimeline(segments, transcript.segments, local.features, local.degraded);
  content.timeline = timeline;
  // 结构分段本身也要进报告：界面的「结构分段与篇幅」读的是这个字段
  content.segments = segments;

  // 段落级画面：依据文稿与画面实测写「这段该配什么画面」
  try {
    const shots = await writeSegmentShots(itemId, segments, timeline.rows);
    if (shots.length) content.segments = attachShots(segments, shots);
  } catch {
    // 画面写不出来不该让整条分析失败，分段照旧保留
  }
  // 口播统计：时间码是真是估算、各说话人字数
  content.speech = buildSpeechStats(transcript.segments);
  // 商单：用词法信号收敛模型结论（模型单靠"只讲一个品牌"会过度判疑似）
  content.commercial = applyCommercialRules(content.commercial ?? null, promoSignals(transcript.segments));

  // 逐层校验：规则项确定性计算，判断项一次模型调用
  onProgress?.('validate', '逐层校验');
  const ruleItems = ruleChecks(
    transcript.segments,
    segments,
    timeline.durationSec ?? 0,
  );
  let modelItems = [];
  try {
    modelItems = await modelChecks(itemId, content.structure ?? '', content.summary ?? '', segments);
  } catch (error) {
    // 校验失败不该让整条分析失败，但必须如实记下来
    modelItems = [{
      id: 'model.failed',
      group: '删改检查' as const,
      status: 'skip' as const,
      detail: `模型校验调用失败：${error instanceof Error ? error.message : String(error)}`,
      evidence: [],
    }];
  }
  const allItems = [...ruleItems, ...modelItems];

  // 执行自检：拿篇幅最大的一块做换题试写（最值得检验的写法）
  const biggest = [...segments].sort((a, b) => (b.chars ?? 0) - (a.chars ?? 0))[0];
  if (biggest) {
    try {
      allItems.push(await selfTestCheck(itemId, biggest));
    } catch (error) {
      allItems.push({
        id: 'selftest.failed',
        group: '执行自检' as const,
        status: 'skip' as const,
        detail: `执行自检调用失败：${error instanceof Error ? error.message : String(error)}`,
        evidence: [],
      });
    }
  }
  content.validation = {
    checkedAt: new Date().toISOString(),
    items: allItems,
    summary: summarize(allItems),
    method: {
      rules: ruleItems.map((x) => x.id),
      model: modelItems.filter((x) => x.id !== 'model.failed').map((x) => x.id),
    },
  };

  return insertAnalysisReport({
    itemId,
    version: nextReportVersion(itemId),
    layers: local.features ? 'L0+L1' : 'L0',
    status: local.degraded.length > 0 ? 'partial' : 'complete',
    transcript,
    segments,
    report: content,
    features: local.features,
    degraded: local.degraded,
  });
}
