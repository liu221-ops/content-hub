import type { AnalysisReportContent, AnalysisSegment } from '@shared/types';

function asNumber(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => String(entry).trim()).filter(Boolean);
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
  };
}
