// 段落级画面：给拆解报告的每个板块写「这段该配什么画面」
//
// 讨论稿要求拆解单里「挂上对应画面，说明画面补充、演示或证明了什么」。
// 之前只有方法卡层面有画面字段，拆解报告的分段里没有。
//
// 依据两类材料写，不凭空编：
//   · 文稿侧：该板块的作用与原话
//   · 画面侧：该板块时间区间内的切点数与屏上文字（OCR）
// 一次调用写完一整条视频的所有板块。

import type { AnalysisSegment, TimelineRow } from '@shared/types';
import { chat, extractJson } from '../llm/client';

export async function writeSegmentShots(
  itemId: number,
  segments: AnalysisSegment[],
  rows: TimelineRow[],
): Promise<{ label: string; shot: string }[]> {
  if (!segments.length) return [];

  const byLabel = new Map<string, TimelineRow[]>();
  for (const r of rows) {
    const list = byLabel.get(r.label) ?? [];
    list.push(r);
    byLabel.set(r.label, list);
  }

  const lines = segments
    .map((s, i) => {
      const related = rows.filter((r) => r.start >= s.start - 0.5 && r.end <= s.end + 0.5);
      const cuts = related.reduce((a, r) => a + Number(r.cuts ?? 0), 0);
      const ocr = [...new Set(related.flatMap((r) => r.ocr ?? []))].slice(0, 6);
      return `${i + 1}. [${s.label}] ${s.start.toFixed(1)}–${s.end.toFixed(1)}s（${s.chars ?? 0}字）
   作用：${String(s.note ?? '').slice(0, 70)}
   原话：${String(s.quote ?? '').slice(0, 70)}
   画面实测：切点 ${cuts} 个；屏上文字 ${ocr.length ? ocr.join('、') : '无'}`;
    })
    .join('\n');

  const system = `你在给一条短视频的拆解报告补「画面配合」。
为每个板块写一句：这段该配什么画面，具体到拍什么、屏幕上出现什么、这个画面在承担什么作用（补充信息 / 演示操作 / 证明结果 / 营造情绪）。
只能依据给出的文稿与原话、切点数、屏上文字来判断，不要编造没出现的场景。
只说画面，不要重复口播内容。每句 20–45 字。

只输出 JSON：
{"shots":[{"index":1,"shot":"…"}]}`;

  const user = `板块清单：\n${lines}`;

  const result = await chat({ role: 'deep', messages: [{ role: 'system', content: system }, { role: 'user', content: user }], itemId });
  const parsed = extractJson<{ shots?: unknown }>(result.content);
  const raw = Array.isArray((parsed as { shots?: unknown[] })?.shots) ? (parsed as { shots: unknown[] }).shots : [];

  const out: { label: string; shot: string }[] = [];
  for (const r of raw) {
    const o = r as { index?: number; shot?: string };
    const idx = Number(o.index);
    const shot = String(o.shot ?? '').trim();
    if (!Number.isFinite(idx) || idx < 1 || idx > segments.length || !shot) continue;
    out.push({ label: `${idx}`, shot });
  }
  return out;
}

/** 把模型结果按序号贴回 segments */
export function attachShots(segments: AnalysisSegment[], shots: { label: string; shot: string }[]): AnalysisSegment[] {
  const byIndex = new Map<number, string>();
  for (const s of shots) byIndex.set(Number(s.label), s.shot);
  return segments.map((seg, i) => {
    const shot = byIndex.get(i + 1);
    return shot ? { ...seg, shot } : seg;
  });
}
