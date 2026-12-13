import { enqueueAnalysis } from '../analysis/queue';
import { getItem, latestItemMetrics, listItemsForDownload, setItemCache } from '../db/repo';
import { eventBus } from '../events';
import { logger } from '../logger';
import { isHot } from '../monitoring/rules';
import { extractArtifacts } from './artifacts';
import { downloadItemVideo } from './download';

const queue: number[] = [];
let working = false;

// 单条下载必须有上限：详情页偶发卡死时，withPage 里的等待会一直挂着，
// 整条队列跟着停摆（实测停了几个小时，后面的作品全都没缓存上）。
const DOWNLOAD_TIMEOUT_MS = 150_000;

function withTimeout<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function publish(itemId: number, status: string, message?: string): void {
  eventBus.publish({ type: 'media.run', ts: new Date().toISOString(), itemId, status, message });
}

export function enqueueDownload(itemId: number): boolean {
  if (!getItem(itemId) || queue.includes(itemId)) return false;
  queue.push(itemId);
  publish(itemId, 'queued');
  void drain();
  return true;
}

export function enqueueMonitoringDownloads(): number {
  let count = 0;
  for (const item of listItemsForDownload()) {
    if (enqueueDownload(item.id)) count += 1;
  }
  return count;
}

export function mediaQueueState(): { queued: number; working: boolean } {
  return { queued: queue.length, working };
}

async function drain(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (queue.length > 0) {
      const itemId = queue.shift()!;
      setItemCache(itemId, 'downloading', null);
      publish(itemId, 'downloading');
      try {
        const result = await withTimeout(downloadItemVideo(itemId), DOWNLOAD_TIMEOUT_MS, 'download_timeout');
        publish(itemId, 'cached', `${(result.bytes / 1024 / 1024).toFixed(1)} MB`);
        try {
          await extractArtifacts(itemId);
          publish(itemId, 'artifacts', '封面与前 10 秒片段已归档');
          const item = getItem(itemId);
          if (item?.lifecycle === 'breakout') {
            enqueueAnalysis(itemId, 'breakout');
          } else if (isHot(latestItemMetrics(itemId).like)) {
            enqueueAnalysis(itemId, 'hot');
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          publish(itemId, 'artifacts_failed', message);
          logger.warn('artifact extraction failed', { itemId, message });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setItemCache(itemId, 'failed', null);
        publish(itemId, 'failed', message);
        logger.warn('video download failed', { itemId, message });
      }
    }
  } finally {
    working = false;
  }
}
