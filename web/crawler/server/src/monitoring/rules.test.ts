import { describe, expect, it } from 'vitest';
import type { MonitoringPolicy } from '@shared/types';
import { detailPerDay, detailTier, isDetailDue, isHot } from './rules';

const policy: MonitoringPolicy = { windowDays: 7, defaultPerDay: 1, risingPerDay: 2, hotPerDay: 4 };
const now = Date.parse('2026-12-09T12:00:00.000Z');
const hoursAgo = (hours: number): string => new Date(now - hours * 3_600_000).toISOString();

describe('detail tiers', () => {
  it('classifies likes into default, rising and hot', () => {
    expect(detailTier(null)).toBe('default');
    expect(detailTier(1000)).toBe('default');
    expect(detailTier(1001)).toBe('rising');
    expect(detailTier(9999)).toBe('rising');
    expect(detailTier(10_000)).toBe('hot');
  });

  it('maps tiers to the configured per-day frequency', () => {
    expect(detailPerDay('default', policy)).toBe(1);
    expect(detailPerDay('rising', policy)).toBe(2);
    expect(detailPerDay('hot', policy)).toBe(4);
  });

  it('marks 10k likes as hot', () => {
    expect(isHot(9999)).toBe(false);
    expect(isHot(10_000)).toBe(true);
    expect(isHot(null)).toBe(false);
  });
});

describe('detail due', () => {
  it('is due when no detail snapshot exists yet', () => {
    expect(isDetailDue({ lastDetailAt: null, like: 10, policy, now })).toBe(true);
  });

  it('follows the tier interval', () => {
    expect(isDetailDue({ lastDetailAt: hoursAgo(23), like: 10, policy, now })).toBe(false);
    expect(isDetailDue({ lastDetailAt: hoursAgo(25), like: 10, policy, now })).toBe(true);
    expect(isDetailDue({ lastDetailAt: hoursAgo(11), like: 5000, policy, now })).toBe(false);
    expect(isDetailDue({ lastDetailAt: hoursAgo(13), like: 5000, policy, now })).toBe(true);
    expect(isDetailDue({ lastDetailAt: hoursAgo(5), like: 20_000, policy, now })).toBe(false);
    expect(isDetailDue({ lastDetailAt: hoursAgo(7), like: 20_000, policy, now })).toBe(true);
  });
});
