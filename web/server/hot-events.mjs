// 热点事件：把「AI 圈这两天在发生什么」接进来当选题入口。
//
// 数据来自 AIHOT 的公开只读接口（匿名、不需要 Key）：
//   - /api/v1/hot-topics         多信源合并后的热点榜（过去 48 小时，10 条）
//   - /api/v1/stories/{publicId} 单个事件的综述，用来给卡片补一句摘要
//
// 注意两点：
//   1. 对方强制压缩，请求头必须带 Accept-Encoding，否则直接 406；
//   2. 对方给了 Cache-Control（榜单 60 秒），我们比它宽松得多地缓存 10 分钟，
//      既够「首页话题会更新」，也不会把人家接口当免费 CDN 刷。
//
// 取不到网时退到磁盘缓存（上次成功的那份），页面照样能看，只是标 stale。

import fs from 'node:fs';
import path from 'node:path';
import { dataRoot } from './datadir.mjs';

const API = 'https://aihot.news/api/v1';
const UA = 'content-hub/1.0 (local desktop)';
const TTL = 10 * 60 * 1000;
const MAX_ITEMS = 10;

const cacheFile = () => path.join(dataRoot(), 'cache', 'hot-events.json');

/** 进程内缓存：{ at, payload } */
let memory = null;

function readDisk() {
  try {
    return JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
  } catch {
    return null;
  }
}

function writeDisk(payload) {
  try {
    fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
    const tmp = `${cacheFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, cacheFile());
  } catch {
    // 磁盘缓存失败不影响在线数据
  }
}

async function getJson(pathname, timeout = 12000) {
  const res = await fetch(API + pathname, {
    headers: {
      // 不带压缩头会被 406 挡掉；Node 的 fetch 会自动解 gzip
      'Accept-Encoding': 'gzip',
      Accept: 'application/json',
      'User-Agent': UA,
    },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`AIHOT HTTP ${res.status}`);
  return res.json();
}

function clip(text, max) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/** 综述要去事件详情里取；失败就留空，不让它拖垮整个榜单 */
async function digestOf(storyPublicId) {
  if (!storyPublicId) return { summary: '', originalUrl: '' };
  try {
    const json = await getJson(`/stories/${encodeURIComponent(storyPublicId)}`);
    const story = json?.story ?? {};
    const report = Array.isArray(story.reports) ? story.reports[0] : null;
    return {
      summary: clip(story.digest, 180),
      originalUrl: report?.links?.original ?? '',
    };
  } catch {
    return { summary: '', originalUrl: '' };
  }
}

async function build(limit) {
  const hot = await getJson('/hot-topics');
  const list = (Array.isArray(hot?.items) ? hot.items : []).slice(0, Math.min(limit, MAX_ITEMS));
  const items = [];

  // 并发 3 取综述：最多 4 轮，远离对方 60 次/分的限流线
  for (let i = 0; i < list.length; i += 3) {
    const chunk = list.slice(i, i + 3);
    const extra = await Promise.all(chunk.map((it) => digestOf(it.storyPublicId)));
    chunk.forEach((it, index) => {
      items.push({
        rank: Number(it.rank) || items.length + 1,
        id: String(it.id ?? ''),
        title: clip(it.title, 120),
        summary: extra[index].summary,
        sourceCount: Number(it.sourceCount) || 0,
        latestAt: String(it.latestAt ?? ''),
        storyUrl: it.links?.story ?? '',
        originalUrl: extra[index].originalUrl || it.links?.original || '',
        sourceName: String(it.source?.name ?? ''),
      });
    });
  }

  return {
    ok: true,
    source: 'AIHOT',
    sourceUrl: 'https://aihot.news',
    fetchedAt: new Date().toISOString(),
    items,
  };
}

/**
 * 取当前热点事件。
 * @param {{ limit?: number, force?: boolean }} [options]
 */
export async function getHotEvents(options = {}) {
  const want = Math.max(1, Math.min(MAX_ITEMS, Number(options.limit) || 8));
  const now = Date.now();

  if (!options.force && memory && now - memory.at < TTL) {
    return { ...memory.payload, items: memory.payload.items.slice(0, want), stale: false, cached: true };
  }

  try {
    const payload = await build(want);
    memory = { at: now, payload };
    writeDisk(payload);
    return { ...payload, stale: false, cached: false };
  } catch (error) {
    const fallback = memory?.payload ?? readDisk();
    if (fallback) {
      return {
        ...fallback,
        items: (fallback.items ?? []).slice(0, want),
        stale: true,
        cached: true,
        error: String(error?.message || error),
      };
    }
    throw error;
  }
}
