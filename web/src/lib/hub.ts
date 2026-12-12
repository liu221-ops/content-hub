// crawler 服务（Fastify，默认 4780）的客户端封装
//
// 所有请求走我们自己的后端转发：/api/hub/* → http://127.0.0.1:4780*
// 好处：token 只在服务端读一次，浏览器拿不到；也不用处理跨域。
//
// ⚠️ 路径要写两段 api：/api/hub/api/items
//   前一段是我们的转发前缀，后一段是 crawler 的真实路由（完整列表见 server/http/routes）

const BASE = '/api/hub/api';

export class HubError extends Error {
  status: number;
  detail: unknown;
  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.name = 'HubError';
    this.status = status;
    this.detail = detail;
  }
}

type ReqOptions = {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
};

async function req<T = unknown>(path: string, options: ReqOptions = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    method: options.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body,
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* 非 JSON 响应 */ }
  if (!res.ok) {
    const errBody = data as { error?: string } | null;
    throw new HubError(errBody?.error || `HTTP ${res.status}`, res.status, data);
  }
  return data as T;
}

/** crawler 是否在线（502/503 时返回 null，不抛错） */
export async function hubHealth(): Promise<unknown | null> {
  try {
    return await req('/health');
  } catch (e) {
    if (e instanceof HubError && (e.status === 502 || e.status === 503)) return null;
    throw e;
  }
}

/* ---------- 账号与采集 ---------- */
export const listAccounts = () => req('/accounts');
export const addAccount = (input: string) => req('/accounts', { method: 'POST', body: JSON.stringify({ input }) });
export const removeAccount = (id: number) => req(`/accounts/${id}`, { method: 'DELETE' });
export const collectAccount = (id: number) => req(`/accounts/${id}/collect`, { method: 'POST', body: '{}' });
export const getCollectQueue = () => req('/collect/queue');
export const listRuns = () => req('/runs');

/* ---------- 作品 ---------- */
export const listItems = (params: Record<string, string | number | undefined> = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return req('/items' + (s ? `?${s}` : ''));
};
export const getItem = (id: number) => req(`/items/${id}`);
export const getSnapshots = (id: number) => req(`/items/${id}/snapshots`);
export const addManualItem = (input: string) => req('/items/manual', { method: 'POST', body: JSON.stringify({ input }) });
export const downloadItem = (id: number) => req(`/items/${id}/download`, { method: 'POST', body: '{}' });
export const getArtifacts = (id: number) => req(`/items/${id}/artifacts`);

/* ---------- 拆解报告 ---------- */
export const analyzeItem = (id: number) => req(`/items/${id}/analyze`, { method: 'POST', body: '{}' });
export const listReports = (id: number) => req(`/items/${id}/reports`);
export const getReport = (id: number) => req(`/reports/${id}`);
export const listAnalysisRuns = () => req('/analysis/runs');

/* ---------- 环境与设置 ---------- */
export const getEnv = () => req('/env');
export const getChromeStatus = () => req('/chrome/status');
export const openChromeLogin = () => req('/chrome/open-login', { method: 'POST', body: '{}' });
export const getLlmConfig = () => req('/llm/config');
export const getLlmUsage = () => req('/llm/usage');
export const getAsrConfig = () => req('/asr/config');
export const getMonitoringPolicy = () => req('/monitoring/policy');
export const getMediaCache = () => req('/media/cache');
export const getAccessStatus = () => req('/access/status');

/* ---------- 媒体地址（给 <img>/<video> 用，不是 JSON） ---------- */
export const artifactUrl = (itemId: number, kind: string) => `/api/hub/api/media/artifact?itemId=${itemId}&kind=${kind}`;
export const mediaFileUrl = (itemId: number) => `/api/hub/api/media/file?itemId=${itemId}`;
