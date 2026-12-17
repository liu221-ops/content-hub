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
  signal?: AbortSignal;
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
/** 人工校订转写：edits 为 [{index, text}]，只改文本不动时间码 */
export const patchTranscript = (reportId: number, edits: { index: number; text: string }[]) =>
  req(`/reports/${reportId}/transcript`, { method: 'PATCH', body: JSON.stringify({ edits }) });
export const listReports = (id: number) => req(`/items/${id}/reports`);
export const getReport = (id: number) => req(`/reports/${id}`);
export const listAnalysisRuns = () => req('/analysis/runs');

/* ---------- 环境与设置 ---------- */
export const getEnv = () => req('/env');
/** probe=true 会真的用专用 Chrome 打开抖音首页探一次登录态（几秒） */
export const getChromeStatus = (probe = false) => req(`/chrome/status${probe ? '?probe=1' : ''}`);
export const openChromeLogin = () => req('/chrome/open-login', { method: 'POST', body: '{}' });

/** 用已登录的专用 Chrome 读「我自己的主页」，返回 secUid / 昵称 */
export type SelfAccount = {
  loggedIn: boolean;
  blocked: boolean;
  secUid: string | null;
  nickname: string | null;
  profileUrl: string | null;
  error: string | null;
};

export const getSelfAccount = () => req<SelfAccount>('/chrome/self');

/* ---------- 互动：评论与私信 ---------- */
export type CommentRow = {
  id: number;
  itemId: number;
  itemTitle: string | null;
  commentId: string;
  author: string;
  text: string;
  like: number | null;
  replyCount: number | null;
  publishedAt: string | null;
  firstSeenAt: string;
};

export type DmRow = {
  id: number;
  messageId: string;
  conversationId: string;
  peerName: string;
  direction: 'in' | 'out' | 'unknown';
  text: string;
  sentAt: string | null;
  firstSeenAt: string;
};

export type InteractionRun = {
  id: number;
  source: string;
  status: 'queued' | 'running' | 'success' | 'failed' | 'blocked';
  items: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type InteractionSummary = {
  comments: { total: number; today: number; lastSeenAt: string | null };
  dms: { total: number; today: number; lastSeenAt: string | null };
  lastRun: InteractionRun | null;
  queue: { queued: number; working: boolean; blockedUntil: string | null };
};

export const getInteractionSummary = () => req<InteractionSummary>('/interactions/summary');

export const collectInteractions = (scope: 'comments' | 'dms' | 'all', itemIds?: number[], limit?: number) =>
  req<InteractionRun>('/interactions/collect', {
    method: 'POST',
    body: JSON.stringify({ scope, itemIds, limit }),
  });

export const collectItemComments = (itemId: number) =>
  req<InteractionRun>(`/items/${itemId}/comments/collect`, { method: 'POST', body: '{}' });

export const listComments = (params: { itemId?: number; q?: string; limit?: number; offset?: number } = {}) => {
  const q = new URLSearchParams();
  if (params.itemId) q.set('itemId', String(params.itemId));
  if (params.q) q.set('q', params.q);
  q.set('limit', String(params.limit ?? 30));
  q.set('offset', String(params.offset ?? 0));
  return req<{ total: number; comments: CommentRow[] }>(`/comments?${q.toString()}`);
};

export const listDms = (params: { limit?: number; offset?: number } = {}) => {
  const q = new URLSearchParams();
  q.set('limit', String(params.limit ?? 30));
  q.set('offset', String(params.offset ?? 0));
  return req<{ total: number; messages: DmRow[] }>(`/dms?${q.toString()}`);
};
export const getLlmConfig = () => req('/llm/config');
export const getLlmUsage = () => req('/llm/usage');
export const getAsrConfig = () => req('/asr/config');
export const getMonitoringPolicy = () => req('/monitoring/policy');
export const getMediaCache = () => req('/media/cache');
export const saveMediaQuota = (gb: number) => req('/media/quota', { method: 'PUT', body: JSON.stringify({ gb }) });
export const clearMediaCache = () => req('/media/cache/clear', { method: 'POST', body: '{}' });
export const getAccessStatus = () => req('/access/status');

/* ---------- 一句话入口的 AI 能力 ---------- */
export type AiStatus = { configured: boolean; model?: string; baseUrl?: string; name?: string | null };
export type AiSuggestion = {
  ok: boolean;
  model?: string;
  intent?: string;
  topics: { title: string; angle: string }[];
  keywords: string[];
  similarQuery: string;
  accountHint: string;
};

export const getAiStatus = () => reqLocal<AiStatus>('/api/ai/status');
export const testAi = () =>
  reqLocal<{ ok: boolean; ms?: number; model?: string; reply?: string; error?: string }>('/api/ai/test', { method: 'POST', body: '{}' });
/** 一句话 → 选题 / 相似爆款检索词 / 目标账号方向（服务端调模型） */
export const suggestByAi = (intent: string, hotWords: string[] = [], hotEvents: string[] = []) =>
  reqLocal<AiSuggestion>('/api/ai/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intent, hotWords, hotEvents }),
  });

/* ---------- 内置 MCP Server 状态 ---------- */
export type McpStatus = {
  server: {
    name: string;
    transport: string;
    command: string;
    args: string[];
    file: string;
    exists: boolean;
  };
  endpoint: string;
  bindHost: string;
  remoteTokenRequired: boolean;
  tools: { name: string; description: string; input: string[] }[];
};

export const getMcpStatus = () => reqLocal<McpStatus>('/api/mcp/status');

/* ---------- 热点事件（AIHOT 公开只读接口） ---------- */
export type HotEvent = {
  rank: number;
  id: string;
  title: string;
  summary: string;
  sourceCount: number;
  latestAt: string;
  storyUrl: string;
  originalUrl: string;
  sourceName?: string;
};

export type HotEventFeed = {
  ok: boolean;
  source: string;
  sourceUrl?: string;
  fetchedAt?: string;
  /** true = 在线取失败，用的是上次成功的那份缓存 */
  stale?: boolean;
  items: HotEvent[];
};

export const getHotEvents = (limit = 8, refresh = false) =>
  reqLocal<HotEventFeed>(`/api/hot/events?limit=${limit}${refresh ? '&refresh=1' : ''}`);

/* ---------- 设置（写） ---------- */
export type EndpointInput = {
  id?: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
};

/** 新增或更新模型端点；apiKey 不传表示保持原值 */
export const saveEndpoint = (input: EndpointInput) =>
  req('/llm/endpoints', { method: 'PUT', body: JSON.stringify(input) });

export const deleteEndpoint = (id: string) =>
  req(`/llm/endpoints/${id}`, { method: 'DELETE' });

export const testEndpoint = (id: string) =>
  req(`/llm/endpoints/${id}/test`, { method: 'POST', body: '{}' });

/** 用途路由：每项是端点 id 或 null */
export const saveLlmRoles = (roles: { light?: string | null; deep?: string | null; fallback?: string | null }) =>
  req('/llm/roles', { method: 'PUT', body: JSON.stringify(roles) });

export const saveAsrConfig = (input: {
  whisperCpp?: { binaryPath?: string; modelPath?: string };
  cloud?: { baseUrl?: string; apiKey?: string; model?: string };
}) => req('/asr/config', { method: 'PUT', body: JSON.stringify(input) });

export const saveMonitoringPolicy = (policy: {
  windowDays?: number; defaultPerDay?: number; risingPerDay?: number; hotPerDay?: number;
}) => req('/monitoring/policy', { method: 'PUT', body: JSON.stringify(policy) });

/* ---------- 结构银行与打分 ----------
 * 这几个是我们自己后端算的（读 crawler 的 SQLite），不在 /api/hub 前缀下，
 * 所以用独立的请求函数。
 */
async function reqLocal<T = unknown>(path: string, options: ReqOptions = {}): Promise<T> {
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers: options.headers,
    body: options.body,
    signal: options.signal,
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) throw new HubError((data as { error?: string })?.error || `HTTP ${res.status}`, res.status, data);
  return data as T;
}

export const getStatsOverview = () => reqLocal('/api/stats/overview');
/** 样本热词：已拆解视频屏上文字的高频词 */
export const getHotWords = (limit = 24) => reqLocal(`/api/stats/hot-words?limit=${limit}`);
export const getStructureBank = (accountId?: number) =>
  reqLocal('/api/stats/structure-bank' + (accountId ? `?accountId=${accountId}` : ''));
export const getPatternBank = (accountId?: number) =>
  reqLocal('/api/stats/patterns' + (accountId ? `?accountId=${accountId}` : ''));
export const getItemScore = (itemId: number) => reqLocal(`/api/stats/score/${itemId}`);
export const getAccountProfile = (accountId: number) => reqLocal(`/api/stats/profile/${accountId}`);

/* ---------- 方法库 ---------- */
export const getMethodCards = () => reqLocal('/api/method-cards');
export const buildMethodCards = () => reqLocal('/api/method-cards/build');

/* ---------- 按方法生成 ---------- */
export const generateScript = (input: {
  topic: string; audience?: string; style?: string; lengthWords?: number; candidates?: number; cardIds?: string[];
  /** 话题下勾选的素材：作为唯一可引用的事实来源传进模型 */
  materials?: { title: string; platform?: string; note?: string }[];
  /** 设置页的账号定位：语气/禁忌词/时长/平台等直接作为生成约束 */
  profile?: {
    domain: string; audience: string; tone: string; platforms: string[];
    defaultDuration: string; speakingRate: string; cadence: string; cta: string; banned: string[];
  };
}) => reqLocal('/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(input),
});

/* ---------- 历史生成记录 ---------- */
export type GenerationSummary = {
  id: string;
  savedAt: string;
  topic: string | null;
  audience: string | null;
  lengthWords: number | null;
  candidateCount: number;
  model: string | null;
  candidates: {
    cardTitle: string;
    verdict: string | null;
    issueCount: number;
    totalChars: number | null;
    durationSec?: number | null;
    error: string | null;
  }[];
};

export const listGenerations = () => reqLocal('/api/generations');
export const getGeneration = (id: string) => reqLocal(`/api/generations/${encodeURIComponent(id)}`);
/** 删除 = 移入回收站 */
export const deleteGeneration = (id: string) => reqLocal(`/api/generations/${encodeURIComponent(id)}`, { method: 'DELETE' });
/** 重建方法卡：从 crawler 最新拆解报告重新归纳（会保留已补充的标签/画面） */
export const rebuildMethodCards = () => reqLocal('/api/method-cards/build', { method: 'POST' });

/** 给旧记录补分镜稿（时间码/景别/画面/口播） */
export const generateShots = (id: string) => reqLocal(`/api/generations/${encodeURIComponent(id)}/shots`, { method: 'POST' });

export type TrashItem = {
  id: string;
  deletedAt: string;
  savedAt: string;
  topic: string | null;
  audience: string | null;
  candidateCount: number;
  model: string | null;
};
/** 回收站：目前收纳被删除的生成记录 / 脚本 */
export const listTrash = () => reqLocal('/api/trash') as Promise<{ items: TrashItem[] }>;
export const restoreGeneration = (id: string) => reqLocal(`/api/trash/${encodeURIComponent(id)}/restore`, { method: 'POST' });
export const purgeGeneration = (id: string) => reqLocal(`/api/trash/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const emptyTrash = () => reqLocal('/api/trash', { method: 'DELETE' }) as Promise<{ removed: number }>;

/** 同条件重复生成对比 */
export const repeatGeneration = (generationId: string, times = 2) => reqLocal('/api/generate/repeat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ generationId, times }),
});

/** 保存编辑后的脚本块 */
export const updateCandidateScript = (
  generationId: string,
  candidateIndex: number,
  blocks: { index: number; text?: string; shot?: string }[],
) => reqLocal(`/api/generations/${encodeURIComponent(generationId)}/candidates/${candidateIndex}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ blocks }),
});

/* ---------- 反馈标注 ---------- */export type FeedbackItem = {
  id: string;
  targetType: 'script' | 'report';
  targetId: string | null;
  cardId: string | null;
  blockLabel: string | null;
  verdict: '好' | '不好' | '待改';
  comment: string;
  createdAt: string;
};

export const listFeedback = (filter: { cardId?: string; targetId?: string } = {}) => {
  const q = new URLSearchParams();
  if (filter.cardId) q.set('cardId', filter.cardId);
  if (filter.targetId) q.set('targetId', filter.targetId);
  const s = q.toString();
  return reqLocal(`/api/feedback${s ? `?${s}` : ''}`);
};

export const addFeedback = (input: {
  targetType?: 'script' | 'report';
  targetId?: string | null;
  cardId?: string | null;
  blockLabel?: string | null;
  verdict: '好' | '不好' | '待改';
  comment: string;
}) => reqLocal('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(input),
});

export const deleteFeedback = (id: string) => reqLocal(`/api/feedback/${encodeURIComponent(id)}`, { method: 'DELETE' });


/* ---------- 媒体地址（给 <img>/<video> 用，不是 JSON） ---------- */
export const artifactUrl = (itemId: number, kind: string) => `/api/hub/api/media/artifact?itemId=${itemId}&kind=${kind}`;
export const mediaFileUrl = (itemId: number) => `/api/hub/api/media/file?itemId=${itemId}`;
export const previewUrl = (itemId: number) => `/api/hub/api/media/preview?itemId=${itemId}`;
