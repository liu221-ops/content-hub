import type { CollectRun } from '@shared/types';
import { sleep, withPage } from '../collectors/chrome';
import { fetchVideoComments } from '../collectors/douyin/comments';
import { publishBlockGuidance } from '../collectors/douyin/login';
import { fetchDirectMessages } from '../collectors/douyin/messages';
import { saveRaw } from '../collectors/raw';
import { createRun, finishRun, getItem, listItems, startRun, upsertComment, upsertDm } from '../db/repo';
import { eventBus } from '../events';
import { logger } from '../logger';
import { monitoringPolicy } from '../monitoring/policy';

export type InteractionScope = 'comments' | 'dms' | 'all';

const JITTER_MIN_MS = 3_000;
const JITTER_MAX_MS = 6_000;
const BLOCK_COOLDOWN_MS = 15 * 60_000;
const COOLDOWN_POLL_MS = 5_000;
/** 一次最多翻几个作品的评论：每个都要开一次页面，太多会长时间占着浏览器 */
export const MAX_ITEMS_PER_RUN = 10;
export const DEFAULT_ITEM_LIMIT = 5;

interface Job {
  runId: number;
  scope: InteractionScope;
  itemIds: number[];
}

class CollectError extends Error {
  constructor(
    readonly code: 'blocked',
    message: string,
  ) {
    super(message);
  }
}

const queue: Job[] = [];
let working = false;
let blockedUntil = 0;

function publish(runId: number, status: string, message?: string): void {
  eventBus.publish({ type: 'collect.run', ts: new Date().toISOString(), runId, accountId: null, status, message });
}

function jitter(): Promise<void> {
  return sleep(JITTER_MIN_MS + Math.floor(Math.random() * (JITTER_MAX_MS - JITTER_MIN_MS)));
}

interface InteractionItem {
  id: number;
  platformId: string;
  title: string;
}

function resolveItems(itemIds: number[] | undefined, limit: number): InteractionItem[] {
  const ids = itemIds?.slice(0, MAX_ITEMS_PER_RUN);
  if (ids && ids.length > 0) {
    const items: InteractionItem[] = [];
    for (const id of ids) {
      const item = getItem(id);
      if (!item || item.platform !== 'douyin') continue;
      items.push({ id: item.id, platformId: item.platform_id, title: item.title });
    }
    return items;
  }

  // 没指定作品时翻最近发布的作品：评论通常集中在最新几条上
  const page = listItems({
    monitor: 'monitoring',
    sort: 'published',
    monitorWindowDays: monitoringPolicy().windowDays,
    limit: Math.min(limit, MAX_ITEMS_PER_RUN),
    offset: 0,
  });
  return page.items
    .filter((item) => item.platform === 'douyin')
    .map((item) => ({ id: item.id, platformId: item.platformId, title: item.title }));
}

export function enqueueInteraction(
  scope: InteractionScope,
  itemIds?: number[],
  limit = DEFAULT_ITEM_LIMIT,
): CollectRun {
  const items = scope === 'dms' ? [] : resolveItems(itemIds, limit);
  const source = scope === 'all' ? 'interaction' : scope;
  const run = createRun(null, source);
  queue.push({ runId: run.id, scope, itemIds: items.map((item) => item.id) });
  publish(run.id, 'queued');
  void drain();
  return run;
}

export function interactionQueueState(): { queued: number; working: boolean; blockedUntil: string | null } {
  return {
    queued: queue.length,
    working,
    blockedUntil: blockedUntil > Date.now() ? new Date(blockedUntil).toISOString() : null,
  };
}

async function drain(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift()!;
      await runJob(job);
    }
  } finally {
    working = false;
  }
}

async function runJob(job: Job): Promise<void> {
  startRun(job.runId);
  publish(job.runId, 'running', '正在读取互动数据');

  let added = 0;
  let collected = 0;
  const notes: string[] = [];

  try {
    if (job.scope !== 'dms') {
      if (job.itemIds.length === 0) notes.push('没有可翻评论的作品：先在采集页添加账号并采集一次作品');
      for (const itemId of job.itemIds) {
        while (Date.now() < blockedUntil) await sleep(COOLDOWN_POLL_MS);
        await jitter();

        const item = getItem(itemId);
        if (!item) continue;
        const result = await withPage('douyin', (page) => fetchVideoComments(page, item.platform_id));
        saveRaw('douyin-comments', result.raw);

        if (result.blocked) {
          blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
          publishBlockGuidance();
          throw new CollectError('blocked', '评论页出现验证码或风控页面');
        }
        for (const comment of result.comments) {
          if (upsertComment({ itemId, ...comment })) added += 1;
        }
        collected += result.comments.length;
        if (result.comments.length === 0) notes.push(`《${item.title || item.platform_id}》没读到评论`);
        publish(job.runId, 'running', `已读 ${collected} 条评论`);
      }
    }

    if (job.scope !== 'comments') {
      while (Date.now() < blockedUntil) await sleep(COOLDOWN_POLL_MS);
      const result = await withPage('douyin', (page) => fetchDirectMessages(page));
      saveRaw('douyin-dms', {
        url: result.url,
        captured: result.captured,
        hint: result.hint,
        pageTitle: result.pageTitle,
        bodyPreview: result.bodyPreview,
        messages: result.messages.slice(0, 20),
      });

      if (result.blocked) {
        blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
        publishBlockGuidance();
        throw new CollectError('blocked', '私信页出现验证码或风控页面');
      }
      for (const message of result.messages) {
        if (upsertDm(message)) added += 1;
      }
      collected += result.messages.length;
      if (result.hint) notes.push(result.hint);
    }

    finishRun(job.runId, {
      status: 'success',
      items: added,
      error: notes.length ? notes.join('；').slice(0, 500) : null,
    });
    publish(job.runId, 'success', `读到 ${collected} 条，新增 ${added} 条${notes.length ? ' · 有注意事项' : ''}`);
    logger.info('interaction collect done', { runId: job.runId, collected, added, notes: notes.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = error instanceof CollectError ? 'blocked' : 'failed';
    finishRun(job.runId, { status, items: added, error: message });
    publish(job.runId, status, message);
    logger.warn('interaction collect failed', { runId: job.runId, scope: job.scope, message });
  }
}
