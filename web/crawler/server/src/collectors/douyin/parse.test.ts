import { describe, expect, it } from 'vitest';
import { extractTimeToken, lastCountToken, parseCount, parsePublishTime } from './parse';

describe('parseCount', () => {
  it('parses plain, unit and separator formats', () => {
    expect(parseCount('5400')).toBe(5400);
    expect(parseCount('3.2万')).toBe(32_000);
    expect(parseCount('1.2亿')).toBe(120_000_000);
    expect(parseCount('12,345')).toBe(12_345);
  });

  it('returns null for missing values', () => {
    expect(parseCount('')).toBeNull();
    expect(parseCount('—')).toBeNull();
    expect(parseCount(null)).toBeNull();
  });
});

describe('parsePublishTime', () => {
  const now = new Date('2026-12-09T12:00:00Z');

  it('parses relative expressions', () => {
    expect(parsePublishTime('3小时前', now)).toBe('2026-12-09T09:00:00.000Z');
    expect(parsePublishTime('2天前', now)).toBe('2026-12-07T12:00:00.000Z');
    expect(parsePublishTime('刚刚', now)).toBe('2026-12-09T11:59:00.000Z');
  });

  it('parses absolute dates', () => {
    expect(parsePublishTime('2026-12-06', now)).toBe(new Date(2026, 11, 6).toISOString());
  });

  it('parses the detail page publish time with clock', () => {
    expect(parsePublishTime('发布时间：2024-03-06 18:56', now)).toBe(new Date(2024, 2, 6, 18, 56).toISOString());
  });

  it('returns null for unknown text', () => {
    expect(parsePublishTime('置顶', now)).toBeNull();
  });
});

describe('token helpers', () => {
  it('finds time and count tokens inside card text', () => {
    expect(extractTimeToken('置顶 3天前 1.2万')).toBe('3天前');
    expect(lastCountToken('标题 3天前 1.2万')).toBe('1.2万');
  });
});
