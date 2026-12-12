import { listAccountItemLikes, setAccountBaseline, setItemLifecycle } from '../db/repo';
import { logger } from '../logger';
import { BASELINE_WINDOW, isBreakout, median } from './breakout';

const SCAN_WINDOW = 60;
const WEEK_MS = 7 * 86_400_000;

export interface BaselineResult {
  baselineLikes: number | null;
  postsPerWeek: number | null;
  breakouts: number;
}

export function recomputeBaseline(accountId: number): BaselineResult {
  const items = listAccountItemLikes(accountId, SCAN_WINDOW);
  const now = Date.now();

  const baselineLikes = median(
    items
      .filter((item) => item.is_top === 0)
      .slice(0, BASELINE_WINDOW)
      .map((item) => item.like_count)
      .filter((value): value is number => value !== null),
  );

  const postsPerWeek = items.filter((item) => {
    if (!item.published_at) return false;
    const age = now - new Date(item.published_at).getTime();
    return age >= 0 && age <= WEEK_MS;
  }).length;

  setAccountBaseline(accountId, baselineLikes, postsPerWeek);

  let breakouts = 0;
  for (const item of items) {
    const qualifies = isBreakout({
      like: item.like_count,
      baseline: baselineLikes,
      publishedAt: item.published_at,
      now,
    });
    if (qualifies) breakouts += 1;
    setItemLifecycle(item.id, qualifies ? 'breakout' : 'normal');
  }

  logger.info('baseline recomputed', { accountId, baselineLikes, postsPerWeek, breakouts });
  return { baselineLikes, postsPerWeek, breakouts };
}
