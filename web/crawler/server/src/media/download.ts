import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import { withPage } from '../collectors/chrome';
import { fetchItemDetail } from '../collectors/douyin/adapter';
import { getItem, setItemCache } from '../db/repo';
import { logger } from '../logger';
import { applyDetail } from '../monitoring/detail';
import { enforceQuota, itemDir } from './cache';

const MAX_BYTES = 300 * 1024 * 1024;
const MIN_BYTES = 100 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

export async function downloadItemVideo(itemId: number): Promise<{ path: string; bytes: number }> {
  const item = getItem(itemId);
  if (!item) throw new Error('item_not_found');

  const detail = await withPage('douyin', (page) => fetchItemDetail(page, item.platform_id));
  if (detail.blocked) throw new Error('blocked');
  applyDetail(itemId, detail);
  if (!detail.videoUrl) throw new Error('video_url_unavailable');

  const dir = itemDir(item.platform, item.platform_id);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'video.mp4');
  const temp = `${target}.part`;

  const response = await fetch(detail.videoUrl, {
    headers: { Referer: 'https://www.douyin.com/', 'User-Agent': USER_AGENT },
  });
  if (!response.ok || !response.body) throw new Error(`download_failed_${response.status}`);

  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_BYTES) throw new Error('video_too_large');

  let bytes = 0;
  const source = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
  source.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) source.destroy(new Error('video_too_large'));
  });

  try {
    await pipeline(source, fs.createWriteStream(temp));
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }

  if (bytes < MIN_BYTES) {
    fs.rmSync(temp, { force: true });
    throw new Error('download_too_small');
  }

  fs.renameSync(temp, target);
  setItemCache(itemId, 'cached', target);
  const evicted = enforceQuota();
  logger.info('video cached', { itemId, bytes, evicted });
  return { path: target, bytes };
}
