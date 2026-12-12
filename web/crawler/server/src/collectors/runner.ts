import type { CollectRun, CollectorItem } from '@shared/types';
import { recomputeBaseline } from '../analysis/baseline';
import {
  countItems,
  countRunsSince,
  createRun,
  finishRun,
  getAccount,
  insertDetailSnapshot,
  listAccounts,
  markAccountSuccess,
  startRun,
  upsertItem,
} from '../db/repo';
import { eventBus } from '../events';
import { logger } from '../logger';
import { enqueueMonitoringDownloads } from '../media/queue';
import { sleep, withPage } from './chrome';
import { fetchAccountCards } from './douyin/adapter';
import { hasSessionCookies, publishBlockGuidance } from './douyin/login';
import { saveRaw } from './raw';

const JITTER_MIN_MS = 2_500;
const JITTER_MAX_MS = 6_000;
const FIRST_SCRAPE_LIMIT = 20;
const BLOCK_COOLDOWN_MS = 15 * 60_000;
const COOLDOWN_POLL_MS = 5_000;

type FailureCode = 'blocked' | 'login_required' | 'feed_unavailable';

class CollectError extends Error {
  constructor(
    readonly code: FailureCode,
    message: string,
  ) {
    super(message);
  }
}

interface Job {
  runId: number;
  accountId: number;
}

const queue: Job[] = [];
let working = false;
let blockedUntil = 0;

function jitter(): Promise<void> {
  return sleep(JITTER_MIN_MS + Math.floor(Math.random() * (JITTER_MAX_MS - JITTER_MIN_MS)));
}

// First scrape of an account enters the monitoring library with the latest 20 videos plus every pinned one.
function firstScrapeScope(items: CollectorItem[]): CollectorItem[] {
  return [...items.filter((item) => item.is_top), ...items.filter((item) => !item.is_top).slice(0, FIRST_SCRAPE_LIMIT)];
}

function publish(runId: number, accountId: number | null, status: string, message?: string): void {
  eventBus.publish({ type: 'collect.run', ts: new Date().toISOString(), runId, accountId, status, message });
}

export function enqueueCollect(accountId: number, source = 'manual'): CollectRun {
  const account = getAccount(accountId);
  if (!account) throw new Error('account_not_found');
  const run = createRun(accountId, source);
  queue.push({ runId: run.id, accountId });
  publish(run.id, accountId, 'queued');
  void drain();
  return run;
}

export function enqueueDueAccounts(source = 'scheduled'): CollectRun[] {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const runs: CollectRun[] = [];
  for (const account of listAccounts()) {
    if (!account.enabled) continue;
    if (countRunsSince(account.id, since) >= account.collectFreqPerDay) continue;
    runs.push(enqueueCollect(account.id, source));
  }
  return runs;
}

export function queueState(): { queued: number; working: boolean; blockedUntil: string | null } {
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
      while (Date.now() < blockedUntil) await sleep(COOLDOWN_POLL_MS);
      await runJob(job);
    }
  } finally {
    working = false;
  }
}

async function runJob(job: Job): Promise<void> {
  const account = getAccount(job.accountId);
  if (!account) {
    finishRun(job.runId, { status: 'failed', items: 0, error: 'account_not_found' });
    publish(job.runId, job.accountId, 'failed', '账号已删除');
    return;
  }

  startRun(job.runId);
  publish(job.runId, job.accountId, 'running', '正在读取账号主页');

  try {
    const result = await withPage('douyin', async (page) => {
      if (!(await hasSessionCookies(page))) {
        throw new CollectError('login_required', '抖音登录态缺失，请在宿主机专用 Chrome 重新登录');
      }

      await jitter();
      const cards = await fetchAccountCards(page, account.platformId);
      const rawPath = saveRaw('douyin-cards', cards.raw);

      if (cards.blocked) throw new CollectError('blocked', '账号主页出现验证码或风控页面');
      if (cards.loginRequired || cards.feedError) {
        throw new CollectError('feed_unavailable', '作品列表不可用（未登录或页面返回异常）');
      }

      let entered = 0;
      const scoped = countItems(account.id) === 0 ? firstScrapeScope(cards.items) : cards.items;
      for (const item of scoped) {
        const { item: row, isNew } = upsertItem({
          platform: 'douyin',
          platformId: item.id,
          accountId: account.id,
          title: item.title,
          url: item.url,
          coverUrl: item.cover_url ?? null,
          publishedAt: item.published_at ?? null,
          isTop: item.is_top ?? false,
        });
        if (item.metrics) {
          insertDetailSnapshot(row.id, {
            source: 'card',
            title: item.title,
            publishedAt: item.published_at ?? null,
            metrics: item.metrics,
            coverUrl: item.cover_url ?? null,
          });
        }
        if (isNew) entered += 1;
      }

      return {
        items: cards.items.length,
        entered,
        rawPath,
        profileName: cards.profileName,
        followers: cards.followers,
      };
    });

    markAccountSuccess(account.id, { name: result.profileName ?? '', followers: result.followers });
    const baseline = recomputeBaseline(account.id);
    enqueueMonitoringDownloads();
    finishRun(job.runId, { status: 'success', items: result.items, rawPath: result.rawPath });
    publish(
      job.runId,
      job.accountId,
      'success',
      `入库 ${result.entered} 条新作品 · 爆款 ${baseline.breakouts} 条`,
    );
  } catch (error) {
    const code = error instanceof CollectError ? error.code : null;
    const message = error instanceof Error ? error.message : String(error);

    if (code === 'blocked') {
      blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
      publishBlockGuidance();
      finishRun(job.runId, { status: 'blocked', items: 0, error: message });
      publish(job.runId, job.accountId, 'blocked', message);
      logger.warn('collect blocked, queue paused', { runId: job.runId, accountId: job.accountId });
      return;
    }

    if (code === 'login_required') {
      eventBus.publish({
        type: 'host.guidance',
        ts: new Date().toISOString(),
        action: 'douyin-login',
        message: '抖音登录态缺失，请在宿主机专用 Chrome 重新登录后再采集。',
        status: 'waiting',
      });
    }

    finishRun(job.runId, { status: 'failed', items: 0, error: message });
    publish(job.runId, job.accountId, 'failed', message);
    logger.warn('collect failed', { runId: job.runId, accountId: job.accountId, code, message });
  }
}
