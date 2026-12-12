import { describe, expect, it } from 'vitest';
import { normalizeReport, normalizeSegments } from './normalize';

describe('normalizeSegments', () => {
  it('drops invalid entries, clamps to duration and sorts by start', () => {
    const segments = normalizeSegments(
      [
        { label: '演示', start: '30', end: 60, note: ' 实测 ' },
        { label: '', start: 0, end: 5 },
        { label: 'Hook', start: 0, end: 3.2 },
        { label: '反转', start: 80, end: 120 },
        { label: '坏数据', start: 'abc', end: 10 },
      ],
      100,
    );

    expect(segments.map((segment) => segment.label)).toEqual(['Hook', '演示', '反转']);
    expect(segments[1].note).toBe('实测');
    expect(segments[2].end).toBe(100);
  });

  it('returns an empty list for non-array input', () => {
    expect(normalizeSegments(undefined, 120)).toEqual([]);
  });
});

describe('normalizeReport', () => {
  it('coerces fields and keeps null cta', () => {
    const report = normalizeReport({
      summary: ' 反常识开场 ',
      structure: '身份点名 → 实测',
      hooks: ['反常识断言', '  ', 42],
      reversals: 'not-an-array',
      cta: null,
      reusablePatterns: ['单功能实测线'],
      adaptationSuggestions: [],
      risks: ['商单存疑'],
    });

    expect(report.summary).toBe('反常识开场');
    expect(report.hooks).toEqual(['反常识断言', '42']);
    expect(report.reversals).toEqual([]);
    expect(report.cta).toBeNull();
    expect(report.risks).toEqual(['商单存疑']);
  });

  it('treats empty string cta as null', () => {
    expect(normalizeReport({ cta: '' }).cta).toBeNull();
  });
});
