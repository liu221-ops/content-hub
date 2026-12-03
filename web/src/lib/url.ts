// 链接处理：从抖音分享文案里取出链接、规范化查重、按域名猜平台。
import type { Platform } from '../data/entities';

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'spm', 'share_token', 'share_token_expire', 'timestamp', 'from',
  'is_from_webapp', 'sender_device', 'web_id', 'modal_id',
];

/** 从「复制打开抖音，看看… https://v.douyin.com/xxx/」这类文案里提取第一个链接 */
export function extractUrl(text: string): string {
  const match = text.match(/https?:\/\/[^\s，。；、'"）)】]+/i);
  return match ? match[0] : '';
}

export function isHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 去掉追踪参数、末尾斜杠和 www 前缀，用于判断是不是同一条素材 */
export function normalizeUrl(raw: string): string {
  const value = extractUrl(raw) || raw.trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    url.hash = '';
    url.hostname = url.hostname.replace(/^www\./i, '');
    TRACKING_PARAMS.forEach((key) => url.searchParams.delete(key));
    const text = url.toString();
    if (text.endsWith('/')) return text.slice(0, -1);
    return text;
  } catch {
    return value.replace(/\/+$/, '').toLowerCase();
  }
}

export function guessPlatform(raw: string): Platform {
  const value = extractUrl(raw) || raw;
  try {
    const host = new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
    if (host.endsWith('douyin.com') || host.endsWith('iesdouyin.com')) return '抖音';
    if (host.endsWith('xiaohongshu.com') || host.endsWith('xhslink.com')) return '小红书';
    if (host.endsWith('bilibili.com') || host.endsWith('b23.tv')) return 'B站';
    if (host === 'mp.weixin.qq.com' || host.endsWith('weixin.qq.com')) return '公众号';
    return '网页';
  } catch {
    return '网页';
  }
}

/** 平台内容 id：抖音 video/modal_id、B站 BV 号、小红书 note id */
export function extractVideoId(raw: string): string {
  const value = extractUrl(raw) || raw;
  const patterns = [
    /\/video\/(\d+)/,
    /[?&]modal_id=(\d+)/,
    /\/video\/(BV[0-9A-Za-z]+)/,
    /\/(?:explore|discovery\/item)\/([0-9a-zA-Z]+)/,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return '';
}

export type ParsedLink = {
  url: string;
  platform: Platform;
  /** 分享文案里带的标题；只有链接时为空 */
  title: string;
  /** 分享文案里带的作者 */
  author: string;
  videoId: string;
};

/** 把分享文案里的标题、作者清理成可入库的短标题 */
function cleanShareTitle(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/#[^\s#]+/g, ' ')
    .replace(/复制打开抖音|打开抖音看看|看看|的作品/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * 本地识别链接输入：
 * - 纯链接：只能拿到平台和内容 id，拿不到标题（短链离线无法展开）
 * - 抖音分享文案（"…看看【作者的作品】标题 #话题 https://v.douyin.com/…"）：可带出作者和标题
 */
export function parseLinkInput(text: string): ParsedLink {
  const url = extractUrl(text);
  const platform = guessPlatform(url || text);
  const head = url ? text.slice(0, text.indexOf(url)) : text;
  let title = '';
  let author = '';
  const workMatch = head.match(/看看【(.+?)的作品】([\s\S]*)/);
  if (workMatch) {
    author = workMatch[1].trim();
    title = cleanShareTitle(workMatch[2]);
  } else {
    const bracketMatch = head.match(/【(.+?)】([\s\S]*)/);
    if (bracketMatch) {
      author = bracketMatch[1].trim();
      title = cleanShareTitle(bracketMatch[2]);
    }
  }
  return { url, platform, title, author, videoId: extractVideoId(url) };
}

