// 逐层校验记录
//
// 讨论稿里每一层都有「怎样检验」，且强调「没有校验的拆解不算拆解」。
// 这里把校验分成两类，区别对待：
//   · 规则可判的（素材完整性、字数口径、归位、合并）——确定性计算，结论可复现
//   · 需要判断的（删改、换题、原文对应、改写比较）——一次模型调用，附证据
// 「执行自检」需要拿新话题真写一段再复查，本版先标 skip，不假装做了。
//
// 所有结论都写进报告的 validation 字段，供界面展示与后续复核。

import type { AnalysisSegment, TranscriptSegment, ValidationItem, ValidationRecord } from '@shared/types';
import { chat, extractJson } from '../llm/client';

function item(
  id: string,
  group: ValidationItem['group'],
  status: ValidationItem['status'],
  detail: string,
  evidence: string[] = [],
): ValidationItem {
  return { id, group, status, detail, evidence };
}

/** 素材校验 + 归位 + 合并：全部确定性计算 */
export function ruleChecks(
  transcript: TranscriptSegment[],
  segments: AnalysisSegment[],
  durationSec: number,
): ValidationItem[] {
  const out: ValidationItem[] = [];

  // ---- 素材校验 ----
  const first = transcript[0];
  const last = transcript[transcript.length - 1];
  out.push(
    first && first.start <= 2
      ? item('material.head', '素材校验', 'pass', `开头从 ${first.start.toFixed(1)}s 开始，没有漏头。`)
      : item('material.head', '素材校验', 'warn', `第一段从 ${first ? first.start.toFixed(1) : '?'}s 才开始，开头可能有缺失。`),
  );

  if (durationSec > 0 && last) {
    const tailGap = durationSec - last.end;
    out.push(
      tailGap <= 3
        ? item('material.tail', '素材校验', 'pass', `末段结束于 ${last.end.toFixed(1)}s，距片尾 ${tailGap.toFixed(1)}s，结尾完整。`)
        : item('material.tail', '素材校验', 'warn', `末段结束于 ${last.end.toFixed(1)}s，片长 ${durationSec.toFixed(1)}s，尾部空 ${tailGap.toFixed(1)}s，可能缺尾或无口播收尾。`),
    );
  } else {
    out.push(item('material.tail', '素材校验', 'skip', '拿不到片长，无法判断结尾是否完整。'));
  }

  // 明显停顿
  const gaps: string[] = [];
  for (let i = 1; i < transcript.length; i++) {
    const gap = transcript[i].start - transcript[i - 1].end;
    if (gap >= 3) gaps.push(`${transcript[i - 1].end.toFixed(1)}–${transcript[i].start.toFixed(1)}s（${gap.toFixed(1)}s）`);
  }
  out.push(
    gaps.length
      ? item('material.pause', '素材校验', 'warn', `有 ${gaps.length} 处超过 3 秒的停顿。`, gaps.slice(0, 5))
      : item('material.pause', '素材校验', 'pass', '没有超过 3 秒的停顿。'),
  );

  // 转写疑点：连续重复的词（ASR 在音乐/噪声下常吐「感谢感谢感谢」这类）
  const dupRe = /([\u4e00-\u9fa5]{2,4})\1{2,}/g;
  const suspicious: string[] = [];
  for (const seg of transcript) {
    const m = seg.text.match(dupRe);
    if (m) suspicious.push(`${seg.start.toFixed(1)}s：${m[0].slice(0, 12)}`);
  }
  out.push(
    suspicious.length
      ? item('material.noise', '素材校验', 'warn', `有 ${suspicious.length} 处疑似转写噪声（同一词连续重复），这些位置的字数不计入判断。`, suspicious.slice(0, 5))
      : item('material.noise', '素材校验', 'pass', '没有发现连续重复的转写噪声。'),
  );

  // 字数口径：分段合计与转写总字数是否一致
  const segChars = segments.reduce((a, s) => a + (s.chars ?? 0), 0);
  const trChars = transcript.reduce((a, s) => a + s.text.replace(/\s/g, '').length, 0);
  const diff = trChars > 0 ? Math.abs(segChars - trChars) / trChars : 0;
  out.push(
    diff <= 0.05
      ? item('material.charcount', '素材校验', 'pass', `分段字数合计 ${segChars}，转写总量 ${trChars}，差 ${(diff * 100).toFixed(1)}%，口径一致。`)
      : item('material.charcount', '素材校验', 'warn', `分段字数合计 ${segChars} 与转写总量 ${trChars} 差 ${(diff * 100).toFixed(1)}%，有内容没落进任何板块。`),
  );

  // 占比合计
  const ratioSum = segments.reduce((a, s) => a + (s.ratio ?? 0), 0);
  out.push(
    Math.abs(ratioSum - 1) <= 0.02
      ? item('material.ratio', '素材校验', 'pass', `各段占比合计 ${(ratioSum * 100).toFixed(1)}%。`)
      : item('material.ratio', '素材校验', 'warn', `各段占比合计 ${(ratioSum * 100).toFixed(1)}%，不等于 100%。`),
  );

  // ---- 归位检查 ----
  const empty = segments.filter((s) => !String(s.quote ?? '').trim() && (s.chars ?? 0) === 0);
  out.push(
    empty.length
      ? item('placement.empty', '归位检查', 'warn', `有 ${empty.length} 个板块没有取到任何原文，可能分错了段。`, empty.map((s) => `${s.label} ${s.start.toFixed(1)}–${s.end.toFixed(1)}s`))
      : item('placement.empty', '归位检查', 'pass', '每个板块都取到了原话，原文能放回对应板块。'),
  );

  // 覆盖：有没有时间区间没被任何板块覆盖
  if (durationSec > 0 && segments.length) {
    const sorted = [...segments].sort((a, b) => a.start - b.start);
    const holes: string[] = [];
    let cursor = 0;
    for (const s of sorted) {
      if (s.start - cursor >= 5) holes.push(`${cursor.toFixed(1)}–${s.start.toFixed(1)}s`);
      cursor = Math.max(cursor, s.end);
    }
    if (durationSec - cursor >= 5) holes.push(`${cursor.toFixed(1)}–${durationSec.toFixed(1)}s`);
    out.push(
      holes.length
        ? item('placement.cover', '归位检查', 'warn', `有 ${holes.length} 段时长没被任何板块覆盖，可能有内容漏拆。`, holes.slice(0, 5))
        : item('placement.cover', '归位检查', 'pass', '全片时间被板块完整覆盖。'),
    );
  }

  // ---- 合并检查 ----
  const adjacent: string[] = [];
  for (let i = 1; i < segments.length; i++) {
    if (segments[i].label === segments[i - 1].label) {
      adjacent.push(`${segments[i - 1].label}（${segments[i - 1].start.toFixed(1)}s 与 ${segments[i].start.toFixed(1)}s）`);
    }
  }
  out.push(
    adjacent.length
      ? item('merge.adjacent', '合并检查', 'warn', `有 ${adjacent.length} 处相邻同标签板块，可能共同承担同一叙述任务，可考虑合并。`, adjacent.slice(0, 5))
      : item('merge.adjacent', '合并检查', 'pass', '没有相邻同标签板块，分块边界清楚。'),
  );

  return out;
}

/** 删改 / 换题 / 原文对应 / 改写比较：一次模型调用 */
export async function modelChecks(
  itemId: number,
  structure: string,
  summary: string,
  segments: AnalysisSegment[],
): Promise<ValidationItem[]> {
  const segLines = segments
    .map((s, i) => `${i + 1}. [${s.label}] ${s.start.toFixed(1)}–${s.end.toFixed(1)}s（${s.chars ?? 0}字）作用：${String(s.note ?? '').slice(0, 60)}｜原话：${String(s.quote ?? '').slice(0, 130)}`)
    .join('\n');

  const system = `你是短视频结构审稿人。对一份已拆解的结构做四项校验，只依据给出的材料判断，不要补充你没看到的内容。
每项给 pass（成立）/warn（有问题）/fail（不成立）与一句具体理由。

1. 删改检查（group="删改检查"）：删掉或移动其中一块，具体损失什么？如果某块删掉几乎无损，说明它没有承担独立任务。
2. 换题检查（group="换题检查"）：这个结构能否约束下一次写作？只对这条视频成立的偶然安排，不算能约束。
3. 原文对应（group="原文对应"）：抽查 2–3 个板块，每个判断能否在给出的原话里找到支撑？找不到就是 warn。
4. 改写比较（group="改写比较"）：挑 1 个板块，换一种表达会少掉哪些信息或体验？如果换掉没有损失，说明写法记录太笼统。

只输出 JSON：
{"items":[{"group":"删改检查","status":"pass","detail":"具体理由","evidence":["支撑这个结论的原句或板块名"]}]}`;

  const user = `内容梗概：${summary}\n\n整篇结构：${structure}\n\n板块明细：\n${segLines}`;

  const result = await chat({ role: 'deep', messages: [{ role: 'system', content: system }, { role: 'user', content: user }], itemId });
  const parsed = extractJson<{ items?: unknown }>(result.content);
  const raw = Array.isArray((parsed as { items?: unknown[] })?.items) ? (parsed as { items: unknown[] }).items : [];

  const allowed = new Set(['删改检查', '换题检查', '原文对应', '改写比较']);
  const out: ValidationItem[] = [];
  for (const r of raw) {
    const o = r as { group?: string; status?: string; detail?: string; evidence?: unknown };
    const group = String(o.group ?? '');
    if (!allowed.has(group)) continue;
    const status = o.status === 'pass' || o.status === 'fail' ? o.status : 'warn';
    out.push(
      item(
        `model.${group}.${out.length}`,
        group as ValidationItem['group'],
        status,
        String(o.detail ?? '').slice(0, 300),
        Array.isArray(o.evidence) ? o.evidence.map(String).slice(0, 4) : [],
      ),
    );
  }

  // 模型没给出某一项时如实标注，不假装通过
  for (const g of allowed) {
    if (!out.some((x) => x.group === g)) {
      out.push(item(`model.${g}.missing`, g as ValidationItem['group'], 'skip', '这次模型没有给出这一项的判断。'));
    }
  }
  return out;
}

export function summarize(items: ValidationItem[]): ValidationRecord['summary'] {
  return {
    pass: items.filter((x) => x.status === 'pass').length,
    warn: items.filter((x) => x.status === 'warn').length,
    fail: items.filter((x) => x.status === 'fail').length,
    skip: items.filter((x) => x.status === 'skip').length,
  };
}
