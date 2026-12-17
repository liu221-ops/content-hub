import type { HTTPResponse, Page } from 'puppeteer-core';
import { sleep } from '../chrome';
import { detectBlock } from './login';

export interface RawDm {
  messageId: string;
  conversationId: string;
  peerName: string;
  direction: 'in' | 'out' | 'unknown';
  text: string;
  sentAt: string | null;
}

export interface DirectMessagesResult {
  messages: RawDm[];
  blocked: boolean;
  /** 匹配到的 JSON 响应个数，用来判断页面到底有没有在请求私信接口 */
  captured: number;
  /** 最终停留的页面地址 */
  url: string;
  pageTitle: string;
  /** 页面可见文字前 240 字：停在登录页/风控页时一眼能看出来 */
  bodyPreview: string;
  hint: string | null;
}

// 抖音私信网页端没有稳定公开接口，这里只做「打开私信页 + 读它自己发出的 JSON 响应」，
// 抓不到就返回诊断信息，不猜接口、不伪造数据。
const DM_URLS = Array.from(new Set([
  process.env.DOUYIN_DM_URL,
  'https://creator.douyin.com/creator-micro/interactive/message',
  'https://www.douyin.com/message',
].filter((item): item is string => Boolean(item))));

const DM_API_PATTERN = /(imapi|message|conversation|chat|session)/i;
const MAX_MESSAGES = 100;

function parseTimestamp(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value === 'string' && value) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return parseTimestamp(numeric);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function readText(record: Record<string, unknown>): string {
  const direct = record.text;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();

  const content = record.content;
  if (typeof content === 'string' && content.trim()) return content.trim();
  if (content && typeof content === 'object') {
    const inner = (content as Record<string, unknown>).text;
    if (typeof inner === 'string' && inner.trim()) return inner.trim();
  }

  const message = record.message;
  if (typeof message === 'string' && message.trim()) return message.trim();
  return '';
}

function normalizeMessage(record: Record<string, unknown>): RawDm | null {
  const id = record.server_message_id ?? record.message_id ?? record.msg_id ?? record.id;
  if (id === undefined || id === null) return null;

  const conversation = record.conversation_id ?? record.conv_id ?? record.conversationId ?? record.session_id;
  const conversationId = conversation === undefined || conversation === null ? '' : String(conversation);
  // 没有会话 id 的多半是系统通知/普通业务数据，不当私信收
  if (!conversationId) return null;

  const text = readText(record);
  if (!text) return null;

  const sender = (record.sender ?? {}) as Record<string, unknown>;
  const peer = (record.peer ?? {}) as Record<string, unknown>;
  const conv = (record.conversation ?? {}) as Record<string, unknown>;
  const peerName = String(sender.nickname ?? peer.nickname ?? conv.name ?? conv.nickname ?? '');

  const flag = record.is_mine ?? record.is_self ?? record.is_me;
  const direction: RawDm['direction'] = flag === true ? 'out' : flag === false ? 'in' : 'unknown';

  return {
    messageId: String(id),
    conversationId,
    peerName,
    direction,
    text,
    sentAt: parseTimestamp(record.created_at ?? record.create_time ?? record.sent_at ?? record.timestamp),
  };
}

function extractMessages(payload: unknown, out: RawDm[], depth = 0): void {
  if (!payload || typeof payload !== 'object' || depth > 6) return;
  if (Array.isArray(payload)) {
    for (const entry of payload) extractMessages(entry, out, depth + 1);
    return;
  }
  const record = payload as Record<string, unknown>;
  const hit = normalizeMessage(record);
  if (hit) {
    out.push(hit);
    return;
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') extractMessages(value, out, depth + 1);
  }
}

export async function fetchDirectMessages(page: Page): Promise<DirectMessagesResult> {
  const bucket: unknown[] = [];
  let captured = 0;

  const onResponse = (response: HTTPResponse) => {
    if (!DM_API_PATTERN.test(response.url())) return;
    const contentType = String(response.headers()['content-type'] ?? '');
    if (!/json/i.test(contentType)) return;
    captured += 1;
    void response
      .json()
      .then((payload: unknown) => bucket.push(payload))
      .catch(() => undefined);
  };

  page.on('response', onResponse);
  let blocked = false;
  let pageTitle = '';
  let bodyPreview = '';
  let lastNavigationError: string | null = null;
  try {
    for (const url of DM_URLS) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch((error: unknown) => {
        lastNavigationError = error instanceof Error ? error.message : String(error);
      });
      await sleep(4000);
      blocked = await detectBlock(page).catch(() => false);
      if (blocked) break;

      pageTitle = await page.title().catch(() => '');
      bodyPreview = (await page
        .evaluate(`(() => (document.body ? document.body.innerText : '').slice(0, 240))()`)
        .catch(() => '')) as string;

      // 私信内容通常要点开一个会话才会请求；只点第一个，避免把整列会话都标成已读
      await page
        .evaluate(`(() => {
          const nodes = Array.from(document.querySelectorAll(
            '[data-e2e*="conversation"], [class*="conversation-item"], [class*="session-item"]',
          ));
          if (nodes.length && typeof nodes[0].click === 'function') nodes[0].click();
          return nodes.length;
        })()`)
        .catch(() => 0);
      await sleep(3500);

      if (bucket.length > 0) break;
    }
  } finally {
    page.off('response', onResponse);
  }

  const collected: RawDm[] = [];
  for (const payload of bucket) extractMessages(payload, collected);

  const seen = new Set<string>();
  const messages = collected
    .filter((message) => {
      if (seen.has(message.messageId)) return false;
      seen.add(message.messageId);
      return true;
    })
    .sort((a, b) => (b.sentAt ?? '').localeCompare(a.sentAt ?? ''))
    .slice(0, MAX_MESSAGES);

  let hint: string | null = null;
  if (messages.length === 0) {
    if (blocked) {
      hint = '私信页出现验证码或风控页，先在专用 Chrome 窗口里过验证再重试。';
    } else if (lastNavigationError) {
      hint = `私信页打不开：${lastNavigationError}（检查这台机器的网络或代理）`;
    } else if (/登录|扫码|验证码/.test(`${pageTitle} ${bodyPreview}`)) {
      hint = '私信页停在登录页：先在专用 Chrome 扫码登录抖音，再回来重试。';
    } else {
      hint = `没有解析到私信（匹配到 ${captured} 个接口响应）。抖音私信网页端没有稳定公开接口，这里只做尽力读取：可以先用专用 Chrome 打开私信页确认能正常显示消息，再重试。`;
    }
  }

  return {
    messages,
    blocked,
    captured,
    url: page.url(),
    pageTitle,
    bodyPreview,
    hint,
  };
}
