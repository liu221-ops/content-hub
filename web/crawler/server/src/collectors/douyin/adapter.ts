import type { HTTPResponse, Page } from 'puppeteer-core';
import type { CollectorItem, ItemMetrics } from '@shared/types';
import { sleep } from '../chrome';
import { detectBlock } from './login';
import { extractTimeToken, lastCountToken, parseCount, parsePublishTime } from './parse';

export interface RawCard {
  id: string;
  href: string;
  title: string;
  cover: string | null;
  text: string;
  likeText: string | null;
  timeText: string | null;
  isTop: boolean;
}

export interface RawCardsPage {
  cards: RawCard[];
  profileName: string | null;
  followersText: string | null;
  feedError: boolean;
  loginRequired: boolean;
}

export interface AccountCardsResult {
  items: CollectorItem[];
  blocked: boolean;
  feedError: boolean;
  loginRequired: boolean;
  profileName: string | null;
  followers: number | null;
  raw: RawCardsPage;
}

export interface RawDetail {
  desc: string | null;
  author: string | null;
  like: string | null;
  comment: string | null;
  collect: string | null;
  share: string | null;
  time: string | null;
  cover: string | null;
  videoSrc: string | null;
  ssrVideoUrl: string | null;
}

export interface ItemDetail {
  title: string;
  text: string;
  author: string | null;
  coverUrl: string | null;
  publishedAt: string | null;
  metrics: ItemMetrics;
  videoUrl: string | null;
  blocked: boolean;
  raw: RawDetail;
}

const CARD_LIMIT = 30;

// In-page scripts are passed as strings so the TypeScript runner cannot inject helpers into the browser context.
const CARDS_SCRIPT = `(() => {
  const pickText = (root, selectors) => {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      const text = element && element.textContent ? element.textContent.trim() : '';
      if (text) return text;
    }
    return null;
  };

  const list = document.querySelector('[data-e2e="user-post-list"]') || document;
  const cards = [];
  const seen = new Set();

  for (const anchor of Array.from(list.querySelectorAll('a[href*="/video/"]'))) {
    const href = anchor.getAttribute('href') || '';
    const match = href.match(/\\/video\\/(\\d+)/);
    if (!match || seen.has(match[1])) continue;
    seen.add(match[1]);

    const card = anchor.closest('li') || anchor.closest('[data-e2e]') || anchor.parentElement || anchor;
    const image = card.querySelector('img');
    const text = (card.textContent || '').replace(/\\s+/g, ' ').trim();

    cards.push({
      id: match[1],
      href: href,
      title: (anchor.getAttribute('title') || (image && image.getAttribute('alt')) || '').trim(),
      cover: image ? image.getAttribute('src') : null,
      text: text,
      likeText: pickText(card, ['[data-e2e="video-card-like"]', '[class*="like"]']),
      timeText: pickText(card, ['[data-e2e="video-card-time"]', '[class*="time"]', 'time']),
      isTop: /置顶/.test(text),
    });
  }

  const bodyText = document.body ? document.body.innerText : '';
  const listText = list === document ? bodyText : (list.textContent || '');

  return {
    cards: cards,
    profileName: pickText(document, ['[data-e2e="user-info"] h1', '[data-e2e="user-info"] [class*="nickname"]']),
    followersText: pickText(document, ['[data-e2e="user-info-fans"]']),
    feedError: /服务异常|重新.{0,4}拉取数据|加载失败/.test(listText),
    loginRequired: /请先登录|扫码登录|登录后查看/.test(bodyText),
  };
})()`;

const DETAIL_SCRIPT = `(() => {
  const pickText = (selectors) => {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      const text = element && element.textContent ? element.textContent.trim() : '';
      if (text) return text;
    }
    return null;
  };
  const meta = (name) => {
    const element = document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]');
    return element ? element.getAttribute('content') : null;
  };

  const findPlayUrl = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 8) return null;
    const playAddr = node.play_addr;
    if (playAddr && Array.isArray(playAddr.url_list) && playAddr.url_list.length) return playAddr.url_list[0];
    for (const value of Object.values(node)) {
      const found = findPlayUrl(value, depth + 1);
      if (found) return found;
    }
    return null;
  };

  let ssrVideoUrl = null;
  try {
    if (window._ROUTER_DATA) ssrVideoUrl = findPlayUrl(window._ROUTER_DATA, 0);
    if (!ssrVideoUrl) {
      const script = document.querySelector('#RENDER_DATA');
      if (script && script.textContent) ssrVideoUrl = findPlayUrl(JSON.parse(decodeURIComponent(script.textContent)), 0);
    }
  } catch (error) {
    ssrVideoUrl = null;
  }

  const video = document.querySelector('video');
  const pageTitle = document.title ? document.title.replace(/\\s*-\\s*抖音$/, '').trim() : '';
  const infoText = pickText(['[data-e2e="detail-video-info"]', '[data-e2e="video-desc"]']);
  const avatar = document.querySelector('[data-e2e="user-info"] img[alt]');

  return {
    desc: pageTitle || (infoText ? infoText.replace(/^展开/, '').trim() : null) || meta('og:description'),
    author:
      pickText(['[data-e2e="user-info"] [data-click-from="title"]', '[data-e2e="user-info"] [class*="nickname"]']) ||
      (avatar ? avatar.getAttribute('alt') : null),
    like: pickText(['[data-e2e="video-player-digg"]']),
    comment: pickText(['[data-e2e="feed-comment-icon"]', '[data-e2e="video-player-comment"]']),
    collect: pickText(['[data-e2e="video-player-collect"]']),
    share: pickText(['[data-e2e="video-player-share"]']),
    time: pickText(['[data-e2e="detail-video-publish-time"]']),
    cover: (video && video.getAttribute('poster')) || meta('lark:url:video_cover_image_url') || meta('og:image'),
    videoSrc: (video && (video.currentSrc || video.getAttribute('src'))) || null,
    ssrVideoUrl: ssrVideoUrl,
  };
})()`;

export async function extractCards(page: Page): Promise<RawCardsPage> {
  return (await page.evaluate(CARDS_SCRIPT)) as RawCardsPage;
}

export async function extractDetail(page: Page): Promise<RawDetail> {
  return (await page.evaluate(DETAIL_SCRIPT)) as RawDetail;
}

export async function fetchAccountCards(page: Page, secUid: string): Promise<AccountCardsResult> {
  await page.goto(`https://www.douyin.com/user/${secUid}`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await sleep(2500);
  for (let step = 0; step < 4; step += 1) {
    await page.mouse.wheel({ deltaY: 1400 });
    await sleep(900);
  }

  const blocked = await detectBlock(page);
  const raw = await extractCards(page);

  const items: CollectorItem[] = raw.cards.slice(0, CARD_LIMIT).map((card) => ({
    id: card.id,
    kind: 'content_item',
    title: card.title || card.text.slice(0, 80),
    url: `https://www.douyin.com/video/${card.id}`,
    published_at: parsePublishTime(card.timeText ?? extractTimeToken(card.text)),
    content_type: 'video',
    cover_url: card.cover,
    is_top: card.isTop,
    metrics: {
      like: parseCount(card.likeText ?? lastCountToken(card.text)),
      comment: null,
      collect: null,
      share: null,
    },
  }));

  return {
    items,
    blocked,
    feedError: raw.feedError,
    loginRequired: raw.loginRequired,
    profileName: raw.profileName,
    followers: parseCount(raw.followersText),
    raw,
  };
}

// 抖音详情页的 play_addr 有两种来源：SSR 内联数据、以及页面 hydration 后发出的 XHR。
// 实测：只读 SSR + <video>.currentSrc，46 条里只有 2 条能拿到（日志 video_url_unavailable）。
// 这里改为监听网络响应，从任意 JSON 里递归找 play_addr.url_list —— 这是最稳的来源。

function findPlayUrl(node: unknown, depth = 0): string | null {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  const record = node as Record<string, unknown>;
  const playAddr = record.play_addr as { url_list?: unknown } | undefined;
  if (playAddr && Array.isArray(playAddr.url_list)) {
    const hit = playAddr.url_list.find(
      (item): item is string => typeof item === 'string' && /^https?:\/\//i.test(item),
    );
    if (hit) return hit;
  }
  for (const value of Object.values(record)) {
    const found = findPlayUrl(value, depth + 1);
    if (found) return found;
  }
  return null;
}

async function capturePlayUrl(
  page: Page,
  action: () => Promise<unknown>,
  timeoutMs = 15_000,
): Promise<string | null> {
  let found: string | null = null;
  const onResponse = (response: HTTPResponse) => {
    if (found) return;
    const url = response.url();
    const contentType = String(response.headers()['content-type'] ?? '');
    // 只解析 JSON 响应，避免把视频流自己也读进来
    if (!/json/i.test(contentType)) return;
    if (!/aweme|douyin|video|detail/i.test(url)) return;
    void response
      .json()
      .then((payload: unknown) => {
        if (!found) found = findPlayUrl(payload);
      })
      .catch(() => {});
  };

  page.on('response', onResponse);
  try {
    await action();
    const deadline = Date.now() + timeoutMs;
    while (!found && Date.now() < deadline) await sleep(300);
  } finally {
    page.off('response', onResponse);
  }
  return found;
}

export async function fetchItemDetail(page: Page, videoId: string): Promise<ItemDetail> {
  const capturedUrl = await capturePlayUrl(page, () =>
    page.goto(`https://www.douyin.com/video/${videoId}`, { waitUntil: 'domcontentloaded', timeout: 45_000 }),
  );
  await sleep(1500); // 让 DOM 就位，好取标题/点赞

  const blocked = await detectBlock(page);
  const raw = await extractDetail(page);
  const videoUrl = capturedUrl ?? raw.ssrVideoUrl ?? (raw.videoSrc?.startsWith('http') ? raw.videoSrc : null);

  return {
    title: raw.desc ?? '',
    text: raw.desc ?? '',
    author: raw.author,
    coverUrl: raw.cover,
    publishedAt: parsePublishTime(raw.time),
    metrics: {
      like: parseCount(raw.like),
      comment: parseCount(raw.comment),
      collect: parseCount(raw.collect),
      share: parseCount(raw.share),
    },
    videoUrl,
    blocked,
    raw,
  };
}
