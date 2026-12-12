import type { MonitoringPolicy } from '@shared/types';

export const RISING_LIKES = 1000;
export const HOT_LIKES = 10_000;

const DAY_MS = 86_400_000;

export type DetailTier = 'default' | 'rising' | 'hot';

export function detailTier(like: number | null): DetailTier {
  if (like === null) return 'default';
  if (like >= HOT_LIKES) return 'hot';
  if (like > RISING_LIKES) return 'rising';
  return 'default';
}

export function isHot(like: number | null): boolean {
  return like !== null && like >= HOT_LIKES;
}

export function detailPerDay(tier: DetailTier, policy: MonitoringPolicy): number {
  if (tier === 'hot') return policy.hotPerDay;
  if (tier === 'rising') return policy.risingPerDay;
  return policy.defaultPerDay;
}

export function isDetailDue(input: {
  lastDetailAt: string | null;
  like: number | null;
  policy: MonitoringPolicy;
  now: number;
}): boolean {
  if (!input.lastDetailAt) return true;
  const interval = DAY_MS / detailPerDay(detailTier(input.like), input.policy);
  return input.now - new Date(input.lastDetailAt).getTime() >= interval;
}
