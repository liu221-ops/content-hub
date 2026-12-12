// 结构段的字数/占比/原文引用，以及时间轴对齐表
//
// 这两件事都是确定性计算，不调模型：
//   · 字数：把每条字幕按与结构段的时间重叠比例估算落位，再求和
//     （一条字幕跨两个段时按重叠秒数分摊，比"整条归给第一段"更准）
//   · 时间轴：把切点、OCR、能量按区间归到结构段上，形成一张可核对的表

import type {
  AnalysisSegment,
  LocalFeatures,
  Timeline,
  TimelineRow,
  TranscriptSegment,
} from '@shared/types';

/** 统计每条字幕的字符数（去掉空白与省略号类噪声，保留标点之外的实义字符） */
function charCount(text: string): number {
  return text.replace(/\s/g, '').length;
}

/**
 * 把字幕落位到结构段上，算出每段字数与占比，并附上原文引用。
 * 返回新的 segments 数组（不修改入参）。
 */
export function attachSegmentStats(
  segments: AnalysisSegment[],
  transcriptSegments: TranscriptSegment[],
): AnalysisSegment[] {
  if (!segments.length || !transcriptSegments.length) {
    return segments.map((s) => ({ ...s, chars: 0, ratio: 0, quote: '' }));
  }

  const buckets = segments.map(() => ({ chars: 0, texts: [] as string[] }));

  for (const line of transcriptSegments) {
    const len = charCount(line.text);
    if (!len) continue;
    const lineStart = line.start;
    const lineSpan = Math.max(line.end - line.start, 0.001);

    // 找出这条字幕与哪些结构段有时间重叠
    const overlaps: { index: number; seconds: number }[] = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const from = Math.max(lineStart, seg.start);
      const to = Math.min(line.end, seg.end);
      if (to > from) overlaps.push({ index: i, seconds: to - from });
    }

    if (!overlaps.length) {
      // 落在所有段之外（分段没覆盖到）→ 归给时间上最近的一段，避免字数丢失
      let nearest = 0;
      let best = Infinity;
      for (let i = 0; i < segments.length; i++) {
        const dist = Math.min(Math.abs(segments[i].start - line.end), Math.abs(line.end - segments[i].end));
        if (dist < best) { best = dist; nearest = i; }
      }
      buckets[nearest].chars += len;
      buckets[nearest].texts.push(line.text.trim());
      continue;
    }

    const totalOverlap = overlaps.reduce((a, o) => a + o.seconds, 0) || lineSpan;
    for (const o of overlaps) {
      const share = o.seconds / totalOverlap;
      buckets[o.index].chars += len * share;
      buckets[o.index].texts.push(line.text.trim());
    }
  }

  const totalChars = buckets.reduce((a, b) => a + b.chars, 0) || 1;

  return segments.map((seg, i) => ({
    ...seg,
    chars: Math.round(buckets[i].chars),
    ratio: Math.round((buckets[i].chars / totalChars) * 1000) / 1000,
    quote: buckets[i].texts.join(' ').slice(0, 400),
  }));
}

/** 口播统计：时间码精度 + 各说话人字数 */
export function buildSpeechStats(transcriptSegments: TranscriptSegment[]) {
  const exact = transcriptSegments.filter((s) => s.timing === 'exact').length;
  const estimated = transcriptSegments.filter((s) => s.timing === 'estimated').length;
  const timing: 'exact' | 'estimated' | 'mixed' =
    exact && estimated ? 'mixed' : exact ? 'exact' : 'estimated';

  const hasSpeakerSplit = transcriptSegments.some((s) => Boolean(s.speaker));
  const bySpeaker = new Map<string, { chars: number; segments: number }>();
  for (const s of transcriptSegments) {
    const id = hasSpeakerSplit ? String(s.speaker ?? '未标注') : '全部';
    const chars = s.text.replace(/\s/g, '').length;
    const cur = bySpeaker.get(id) ?? { chars: 0, segments: 0 };
    cur.chars += chars;
    cur.segments += 1;
    bySpeaker.set(id, cur);
  }
  const total = [...bySpeaker.values()].reduce((a, b) => a + b.chars, 0) || 1;

  return {
    timing,
    exactSegments: exact,
    estimatedSegments: estimated,
    hasSpeakerSplit,
    speakers: [...bySpeaker.entries()]
      .map(([id, v]) => ({ id, chars: v.chars, share: Math.round((v.chars / total) * 1000) / 1000, segments: v.segments }))
      .sort((a, b) => b.chars - a.chars),
  };
}

/** 按区间聚合信号，生成时间轴对齐表 */
export function buildTimeline(
  segments: AnalysisSegment[],
  transcriptSegments: TranscriptSegment[],
  features: LocalFeatures | null,
  degraded: { layer: string; reason: string }[],
): Timeline {
  const duration = Math.max(
    segments.at(-1)?.end ?? 0,
    transcriptSegments.at(-1)?.end ?? 0,
    features?.energy.at(-1)?.t ?? 0,
  );

  const cuts = features?.sceneCuts ?? [];
  const ocr = features?.ocr ?? [];
  const energy = features?.energy ?? [];

  const rows: TimelineRow[] = segments.map((seg) => {
    const inRange = <T extends { t: number }>(list: T[]) => list.filter((x) => x.t >= seg.start && x.t < seg.end);

    const text = transcriptSegments
      .filter((line) => line.end > seg.start && line.start < seg.end)
      .map((line) => line.text.trim())
      .join(' ');

    const segCuts = inRange(cuts);
    const segOcr = inRange(ocr);
    const segEnergy = inRange(energy);
    const rms = segEnergy.map((e) => e.rms);

    return {
      start: Math.round(seg.start * 10) / 10,
      end: Math.round(seg.end * 10) / 10,
      label: seg.label,
      note: seg.note,
      text: text.slice(0, 400),
      cuts: segCuts.length,
      ocr: [...new Set(segOcr.map((o) => o.text.trim()))].slice(0, 6),
      energyAvg: rms.length ? Math.round((rms.reduce((a, b) => a + b, 0) / rms.length) * 10000) / 10000 : null,
      energyPeak: rms.length ? Math.round(Math.max(...rms) * 10000) / 10000 : null,
    };
  });

  return {
    durationSec: Math.round(duration * 10) / 10,
    signals: {
      transcript: transcriptSegments.length,
      cuts: cuts.length,
      ocr: ocr.length,
      energy: energy.length,
      degraded: degraded.map((d) => d.layer),
    },
    rows,
  };
}
