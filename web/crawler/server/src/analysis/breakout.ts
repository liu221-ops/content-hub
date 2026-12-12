export const BASELINE_WINDOW = 20;
export const BREAKOUT_MULTIPLE = 3;
export const BREAKOUT_WINDOW_MS = 72 * 3_600_000;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

export function isBreakout(input: {
  like: number | null;
  baseline: number | null;
  publishedAt: string | null;
  now: number;
}): boolean {
  if (input.like === null || input.baseline === null || input.baseline <= 0 || !input.publishedAt) return false;
  const age = input.now - new Date(input.publishedAt).getTime();
  return age <= BREAKOUT_WINDOW_MS && input.like / input.baseline >= BREAKOUT_MULTIPLE;
}
