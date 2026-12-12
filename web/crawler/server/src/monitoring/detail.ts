import type { ItemDetail } from '../collectors/douyin/adapter';
import { getItem, insertDetailSnapshot, pruneDetailSnapshots, upsertItem } from '../db/repo';

const RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export function applyDetail(itemId: number, detail: ItemDetail): void {
  const item = getItem(itemId);
  if (!item) return;

  upsertItem({
    platform: item.platform,
    platformId: item.platform_id,
    accountId: item.account_id,
    title: detail.title,
    text: detail.text,
    url: item.url,
    coverUrl: detail.coverUrl,
    publishedAt: detail.publishedAt,
    isTop: item.is_top === 1,
  });
  insertDetailSnapshot(itemId, {
    source: 'detail',
    title: detail.title,
    publishedAt: detail.publishedAt,
    metrics: detail.metrics,
    coverUrl: detail.coverUrl,
    playableUrl: detail.videoUrl,
  });
}

export function pruneOldSnapshots(now = Date.now()): number {
  return pruneDetailSnapshots(new Date(now - RETENTION_DAYS * DAY_MS).toISOString());
}
