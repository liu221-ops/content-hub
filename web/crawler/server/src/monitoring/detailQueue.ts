import { sleep, withPage } from '../collectors/chrome';
import { fetchItemDetail } from '../collectors/douyin/adapter';
import { publishBlockGuidance } from '../collectors/douyin/login';
import { saveRaw } from '../collectors/raw';
import { getItem, listMonitoredItems } from '../db/repo';
import { eventBus } from '../events';
import { logger } from '../logger';
import { applyDetail, pruneOldSnapshots } from './detail';
import { expireDueMonitoring, monitoringPolicy } from './policy';
import { isDetailDue } from './rules';

const JITTER_MIN_MS = 4_000;
const JITTER_MAX_MS = 9_000;
const BLOCK_COOLDOWN_MS = 15 * 60_000;
const COOLDOWN_POLL_MS = 5_000;
const TICK_MS = 10 * 60_000;
/** 每轮最多排这么多条，避免一次把整个监控列表排进队列、连续弹窗十几分钟 */
const MAX_PER_TICK = 3;

const queue: number[] = [];
let working = false;
let blockedUntil = 0;
let timer: NodeJS.Timeout | null = null;

function publish(itemId: number, status: string, message?: string): void {
  eventBus.publish({ type: 'detail.run', ts: new Date().toISOString(), itemId, status, message });
}

function jitter(): Promise<void> {
  return sleep(JITTER_MIN_MS + Math.floor(Math.random() * (JITTER_MAX_MS - JITTER_MIN_MS)));
}

export function enqueueDetail(itemId: number): boolean {
  const item = getItem(itemId);
  if (!item || item.monitor_state !== 'monitoring' || queue.includes(itemId)) return false;
  queue.push(itemId);
  publish(itemId, 'queued');
  void drain();
  return true;
}

export function enqueueDueDetailUpdates(now = Date.now()): number {
  const removed = expireDueMonitoring(now);
  if (removed > 0) logger.info('monitoring window expired', { removed });

  const pruned = pruneOldSnapshots(now);
  if (pruned > 0) logger.info('detail snapshots downsampled', { pruned });

  const policy = monitoringPolicy();
  let queued = 0;
  for (const item of listMonitoredItems()) {
    // 一次最多排这么多：67 条一次全排进去，会连着弹十几分钟窗口
    if (queued >= MAX_PER_TICK) break;
    if (!isDetailDue({ lastDetailAt: item.last_detail_at, like: item.like_count, policy, now })) continue;
    if (enqueueDetail(item.id)) queued += 1;
  }
  return queued;
}

export function detailQueueState(): { queued: number; working: boolean; blockedUntil: string | null } {
  return {
    queued: queue.length,
    working,
    blockedUntil: blockedUntil > Date.now() ? new Date(blockedUntil).toISOString() : null,
  };
}

/**
 * 自动刷新详情的开关。
 *
 * 默认关闭：打开后每 10 分钟会拉起一个**有头** Chrome 去抓抖音详情，
 * 只要服务在跑就会不停弹窗（实测 67 条作品全在监控状态，等于每 10 分钟弹一次）。
 * 想开就设环境变量 SOCIAL_HUB_AUTO_DETAIL=1。
 */
export function autoDetailEnabled(): boolean {
  return process.env.SOCIAL_HUB_AUTO_DETAIL === '1';
}

export function startDetailScheduler(): void {
  if (timer) return;
  if (!autoDetailEnabled()) {
    logger.info('detail scheduler disabled', {
      hint: '自动刷新默认关闭，它会定时拉起 Chrome 打开抖音；需要时设 SOCIAL_HUB_AUTO_DETAIL=1',
    });
    return;
  }
  enqueueDueDetailUpdates();
  timer = setInterval(() => enqueueDueDetailUpdates(), TICK_MS);
  logger.info('detail scheduler started', { tickMs: TICK_MS });
}

export function stopDetailScheduler(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

async function drain(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (queue.length > 0) {
      const itemId = queue.shift()!;
      while (Date.now() < blockedUntil) await sleep(COOLDOWN_POLL_MS);
      await runDetail(itemId);
    }
  } finally {
    working = false;
  }
}

async function runDetail(itemId: number): Promise<void> {
  const item = getItem(itemId);
  if (!item || item.monitor_state !== 'monitoring') return;

  publish(itemId, 'running');
  try {
    await jitter();
    const detail = await withPage('douyin', (page) => fetchItemDetail(page, item.platform_id));
    saveRaw('douyin-detail', detail.raw);

    if (detail.blocked) {
      blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
      publishBlockGuidance();
      publish(itemId, 'blocked', '作品详情页出现验证码或风控页面');
      logger.warn('detail blocked, queue paused', { itemId });
      return;
    }

    applyDetail(itemId, detail);
    publish(itemId, 'success');
    logger.info('detail updated', { itemId, like: detail.metrics.like });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    publish(itemId, 'failed', message);
    logger.warn('detail update failed', { itemId, message });
  }
}
