import type { MaterialMetrics, Platform } from '../data/entities';

export type ParseResult = {
  ok: true;
  url: string;
  platform: Platform;
  title: string;
  author: string;
  publishedAt: string;
  metrics: MaterialMetrics;
  fetched: boolean;
  reason: string;
};

export type ParseFailure = { ok: false; error: string };

/**
 * 调本地服务抓链接元数据。
 * 返回 null 表示服务没启动（不是链接的问题），调用方应提示改用分享文案。
 */
export async function parseLinkRemote(input: string): Promise<ParseResult | ParseFailure | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 40000);
  try {
    const response = await fetch('/api/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: input }),
      signal: controller.signal,
    });
    if (response.status >= 500) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      return { ok: false, error: (payload && payload.error) || `识别失败（${response.status}）` };
    }
    return payload as ParseResult;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { ok: false, error: '解析超时，抖音详情可能被风控拦住' };
    }
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
