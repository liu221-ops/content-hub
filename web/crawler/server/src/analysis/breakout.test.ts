import { describe, expect, it } from 'vitest';
import { isBreakout, median } from './breakout';

describe('median', () => {
  it('handles odd and even samples', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('returns null without samples', () => {
    expect(median([])).toBeNull();
  });
});

describe('isBreakout', () => {
  const now = new Date('2026-12-09T12:00:00Z').getTime();

  it('requires 3x baseline within 72 hours', () => {
    expect(isBreakout({ like: 300, baseline: 100, publishedAt: '2026-12-08T12:00:00Z', now })).toBe(true);
    expect(isBreakout({ like: 250, baseline: 100, publishedAt: '2026-12-08T12:00:00Z', now })).toBe(false);
    expect(isBreakout({ like: 900, baseline: 100, publishedAt: '2026-12-01T12:00:00Z', now })).toBe(false);
  });

  it('is false when metrics or baseline are missing', () => {
    expect(isBreakout({ like: null, baseline: 100, publishedAt: '2026-12-08T12:00:00Z', now })).toBe(false);
    expect(isBreakout({ like: 900, baseline: null, publishedAt: '2026-12-08T12:00:00Z', now })).toBe(false);
    expect(isBreakout({ like: 900, baseline: 0, publishedAt: '2026-12-08T12:00:00Z', now })).toBe(false);
    expect(isBreakout({ like: 900, baseline: 100, publishedAt: null, now })).toBe(false);
  });
});
