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
只输出 JSON：
{"summary":"一句话概括这条视频为什么成立",
 "structure":"表达结构概述",
 "hooks":["开头钩子手法"],
 "reversals":["反转或预期违背点"],
 "cta":"行动号召内容，没有则为 null",
 "reusablePatterns":["可复用套路"],
 "adaptationSuggestions":["换到自己的选题时怎么改"],
 "risks":["不确定或需要人工复核的点"]}`;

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
  const result = await chat({
    role: 'deep',
    itemId,
    messages: [
      { role: 'system', content: INTERPRET_SYSTEM },
      {
        role: 'user',
        content: [
          `标题：${input.title || '无'}`,
          `文案：${input.text || '无'}`,
          `发布时间：${input.publishedAt ?? '未知'}`,
          `客观数据：${formatMetrics(input.metrics)}`,
          `功能分段：\n${segmentText || '无'}`,
          `字幕：\n${formatTranscript(transcript.segments)}`,
        ].join('\n\n'),
      },
    ],
  });
  return normalizeReport(extractJson<Record<string, unknown>>(result.content));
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
  const segments = await segmentWithLightModel(itemId, transcript);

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
