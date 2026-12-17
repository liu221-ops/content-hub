import type { HTTPResponse, Page } from 'puppeteer-core';
import { sleep } from '../chrome';
import { detectBlock } from './login';
import { parseCount } from './parse';

export interface RawComment {
  commentId: string;
  author: string;
  text: string;
  like: number | null;
  replyCount: number | null;
  publishedAt: string | null;
}

export interface VideoCommentsResult {
  comments: RawComment[];
  blocked: boolean;
  /** api = 从评论接口的 JSON 响应里读到的；dom = 从页面 DOM 兜底读到的 */
  source: 'api' | 'dom' | 'none';
  raw: { url: string; apiPayloads: number; domItems: number };
}

const COMMENT_API_PATTERN = /\/comment\/list\//i;
const MAX_COMMENTS = 60;
const SCROLL_STEPS = 6;

// 页面内脚本用字符串传入，避免 TypeScript 的编译产物混进浏览器上下文。
const SCROLL_SCRIPT = `(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const findScrollable = () => {
    const nodes = Array.from(document.querySelectorAll('[data-e2e*="comment"], [class*="comment"]'));
    for (const node of nodes) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 80) return node;
    }
    return null;
  };
  const target = findScrollable() || document.scrollingElement;
  let steps = 0;
  for (let i = 0; i < ${SCROLL_STEPS}; i += 1) {
    if (!target) break;
    target.scrollTop = target.scrollTop + Math.max(target.clientHeight * 1.2, 600);
    steps += 1;
    await wait(900);
  }
  return steps;
})()`;

const COMMENT_DOM_SCRIPT = `(() => {
  const pickText = (root, selectors) => {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      const text = element && element.textContent ? element.textContent.trim() : '';
      if (text) return text;
    }
    return null;
  };
  const primary = Array.from(document.querySelectorAll('[data-e2e="comment-item"]'));
  const nodes = primary.length ? primary : Array.from(document.querySelectorAll('[class*="comment-item"], [class*="commentItem"]'));
  const out = [];
  for (const node of nodes) {
    const text = pickText(node, [
      '[data-e2e="comment-item-content"]',
      '[class*="comment-item-content"]',
      '[class*="comment-content"]',
      'p',
    ]);
    if (!text) continue;
    out.push({
      author: pickText(node, [
        '[data-e2e="comment-item-username"]',
        '[class*="username"]',
        'a[href*="/user/"]',
      ]),
      text: text,
      likeText: pickText(node, ['[data-e2e="comment-item-like"]', '[class*="like"]']),
      timeText: pickText(node, ['time', '[class*="time"]']),
    });
  }
  return out;
})()`;

interface DomComment {
  author: string | null;
  text: string;
  likeText: string | null;
  timeText: string | null;
}

function parseTimestamp(value: number | undefined): string | null {
  if (!value || !Number.isFinite(value)) return null;
  const ms = value > 1e12 ? value : value * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return parseCount(value);
  return null;
}

/** 评论接口的返回结构里，comments 数组可能在顶层，也可能埋在一层 data 里 */
function extractApiComments(payload: unknown, out: RawComment[], depth = 0): void {
  if (!payload || typeof payload !== 'object' || depth > 4) return;
  const record = payload as Record<string, unknown>;
  const list = record.comments;
  if (Array.isArray(list)) {
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const comment = entry as Record<string, unknown>;
      const user = (comment.user ?? {}) as Record<string, unknown>;
      const commentId = comment.cid ?? comment.comment_id;
      const text = typeof comment.text === 'string' ? comment.text.trim() : '';
      if (!commentId || !text) continue;
      out.push({
        commentId: String(commentId),
        author: String(user.nickname ?? ''),
        text,
        like: toNumber(comment.digg_count ?? comment.like_count),
        replyCount: toNumber(comment.reply_comment_total ?? comment.reply_count),
        publishedAt: parseTimestamp(toNumber(comment.create_time ?? comment.create_at) ?? undefined),
      });
    }
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') extractApiComments(value, out, depth + 1);
  }
}

/** DOM 兜底：拿不到评论接口的 JSON 时，从页面上可见的评论节点读 */
function domCommentId(author: string, text: string, timeText: string): string {
  const input = `${author}|${text}|${timeText}`;
  let hash = 5381;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash * 33) ^ input.charCodeAt(index)) >>> 0;
  }
  return `dom-${hash.toString(36)}`;
}

function dedupe(comments: RawComment[]): RawComment[] {
  const seen = new Set<string>();
  const out: RawComment[] = [];
  for (const comment of comments) {
    if (seen.has(comment.commentId)) continue;
    seen.add(comment.commentId);
    out.push(comment);
  }
  return out;
}

export async function fetchVideoComments(page: Page, videoId: string): Promise<VideoCommentsResult> {
  const captured: RawComment[] = [];
  let apiPayloads = 0;

  const onResponse = (response: HTTPResponse) => {
    if (!COMMENT_API_PATTERN.test(response.url())) return;
    const contentType = String(response.headers()['content-type'] ?? '');
    if (!/json/i.test(contentType)) return;
    apiPayloads += 1;
    void response
      .json()
      .then((payload: unknown) => extractApiComments(payload, captured))
      .catch(() => {});
  };

  page.on('response', onResponse);
  let blocked = false;
  let domItems = 0;
  try {
    await page.goto(`https://www.douyin.com/video/${videoId}`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await sleep(2000);

    // 桌面端视频页的评论区有时要手动点开，找不到就当作已经展开
    await page.evaluate(`(() => {
      const button = document.querySelector('[data-e2e="feed-comment-icon"], [data-e2e="video-player-comment"]');
      if (button && typeof button.click === 'function') button.click();
      return true;
    })()`).catch(() => undefined);
    await sleep(1200);

    await page.evaluate(SCROLL_SCRIPT).catch(() => 0);
    await sleep(1200);

    blocked = await detectBlock(page);

    if (captured.length === 0) {
      const dom = (await page.evaluate(COMMENT_DOM_SCRIPT).catch(() => [])) as DomComment[];
      domItems = dom.length;
      for (const entry of dom) {
        const text = (entry.text || '').trim();
        if (!text) continue;
        const author = (entry.author || '').trim();
        const timeText = (entry.timeText || '').trim();
        captured.push({
          commentId: domCommentId(author, text, timeText),
          author,
          text,
          like: parseCount(entry.likeText),
          replyCount: null,
          publishedAt: null,
        });
      }
    }
  } finally {
    page.off('response', onResponse);
  }

  const comments = dedupe(captured).slice(0, MAX_COMMENTS);
  return {
    comments,
    blocked,
    source: comments.length === 0 ? 'none' : apiPayloads > 0 ? 'api' : 'dom',
    raw: { url: page.url(), apiPayloads, domItems },
  };
}
