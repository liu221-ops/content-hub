import type {
  AnalysisReportContent,
  AnalysisSegment,
  CommercialVerdict,
  Transferability,
} from '@shared/types';

function asNumber(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => String(entry).trim()).filter(Boolean);
}

const VERDICTS = ['无', '疑似', '待确认'] as const;

/** 商单判定：只接受三个合法取值；缺证据的一律降级为「待确认」 */
function normalizeCommercial(raw: unknown): CommercialVerdict | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const verdictRaw = String(c.verdict ?? '').trim();
  const verdict = (VERDICTS as readonly string[]).includes(verdictRaw) ? (verdictRaw as CommercialVerdict['verdict']) : '待确认';
  const confidenceRaw = asNumber(c.confidence);
  const confidence = confidenceRaw === null ? 0 : Math.max(0, Math.min(1, confidenceRaw));
  const evidence = asStringArray(c.evidence);
  // 判「疑似」但没有证据 → 降级，避免无依据的结论
  const finalVerdict: CommercialVerdict['verdict'] = verdict === '疑似' && evidence.length === 0 ? '待确认' : verdict;
  return {
    verdict: finalVerdict,
    confidence,
    evidence,
    reason: String(c.reason ?? '').trim(),
  };
}

/** 可迁移性：分数夹到 0–100，等级按分数推导，不采信模型自报的等级 */
function normalizeTransferability(raw: unknown): Transferability | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const scoreRaw = asNumber(t.score);
  if (scoreRaw === null) return null;
  const score = Math.max(0, Math.min(100, Math.round(scoreRaw)));
  const level: Transferability['level'] = score >= 70 ? '高' : score >= 40 ? '中' : '低';
  return {
    score,
    level,
    reasons: asStringArray(t.reasons),
    requirements: asStringArray(t.requirements),
  };
}

export function normalizeSegments(raw: unknown, duration: number): AnalysisSegment[] {
  const list = Array.isArray(raw) ? raw : [];
  const segments: AnalysisSegment[] = [];
  for (const entry of list) {
    const candidate = entry as { label?: unknown; start?: unknown; end?: unknown; note?: unknown };
    const start = asNumber(candidate.start);
    const end = asNumber(candidate.end);
    const label = String(candidate.label ?? '').trim();
    if (start === null || end === null || !label) continue;
    const clampedStart = Math.max(0, Math.min(start, duration));
    const clampedEnd = Math.max(clampedStart, Math.min(end, duration));
    segments.push({ label, start: clampedStart, end: clampedEnd, note: String(candidate.note ?? '').trim() });
  }
  return segments.sort((a, b) => a.start - b.start);
}

export function normalizeReport(raw: Record<string, unknown>): AnalysisReportContent {
  const cta = raw.cta === null || raw.cta === undefined || raw.cta === '' ? null : String(raw.cta).trim();
  return {
    summary: String(raw.summary ?? '').trim(),
    structure: String(raw.structure ?? '').trim(),
    hooks: asStringArray(raw.hooks),
    reversals: asStringArray(raw.reversals),
    cta,
    reusablePatterns: asStringArray(raw.reusablePatterns),
    adaptationSuggestions: asStringArray(raw.adaptationSuggestions),
    risks: asStringArray(raw.risks),
    commercial: normalizeCommercial(raw.commercial),
    transferability: normalizeTransferability(raw.transferability),
  };
}
