// 内置 MCP Server 的工具清单：一个工具就是对本地 HTTP 接口的一次封装。
//
// 这里只放「能给 Agent 干活」的读写能力，不放 /api/state 这种整包状态读取，
// 避免 Agent 一次误写就把首页配置覆盖掉。
//
// 地址默认 http://127.0.0.1:8787，可用 CONTENT_HUB_API 覆盖（比如换了端口）。

const BASE = () => process.env.CONTENT_HUB_API || 'http://127.0.0.1:8787';

async function call(pathname, { method = 'GET', body, timeout = 240000 } = {}) {
  const res = await fetch(BASE() + pathname, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 400) };
  }
  if (!res.ok) {
    const reason = data?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(String(reason));
  }
  return data;
}

function clip(value, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 作品只回 Agent 真正会用的字段，别把整个抖音详情塞过去 */
function itemBrief(it) {
  return {
    id: it.id,
    title: clip(it.title, 120),
    account: it.accountName ?? null,
    platform: it.platform ?? null,
    publishedAt: it.publishedAt ?? null,
    analysisState: it.analysisState ?? null,
    relativeHeat: it.relativeHeat ?? null,
    metrics: it.metrics ?? null,
    url: it.url ?? null,
  };
}

export const TOOLS = [
  {
    name: 'search_items',
    description: '在本地采集库里搜已抓到的作品（爆款视频）。可按关键词、账号、是否已拆解筛选，按热度或发布时间排序。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '标题关键词，留空表示不筛' },
        accountId: { type: 'number', description: '只看某个账号的作品' },
        analyzedOnly: { type: 'boolean', description: '只看已经拆解过的' },
        sort: { type: 'string', enum: ['heat', 'published', 'likes'], description: '排序方式，默认按热度' },
        limit: { type: 'number', description: '最多返回多少条，默认 12，上限 50' },
      },
    },
    async run(args = {}) {
      const params = new URLSearchParams();
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 12));
      params.set('limit', String(limit));
      params.set('sort', ['heat', 'published', 'likes'].includes(String(args.sort)) ? String(args.sort) : 'heat');
      if (args.query) params.set('q', String(args.query));
      if (args.accountId) params.set('accountId', String(args.accountId));
      if (args.analyzedOnly) params.set('analyzed', '1');
      const page = await call(`/api/hub/api/items?${params.toString()}`);
      return { total: page?.total ?? null, items: (page?.items ?? []).map(itemBrief) };
    },
  },
  {
    name: 'get_item',
    description: '看单个作品的详情（标题、账号、指标、下载/拆解状态、视频地址）。',
    inputSchema: {
      type: 'object',
      properties: { itemId: { type: 'number', description: '作品 ID' } },
      required: ['itemId'],
    },
    async run(args = {}) {
      if (!args.itemId) throw new Error('缺少 itemId');
      return await call(`/api/hub/api/items/${Number(args.itemId)}`);
    },
  },
  {
    name: 'list_reports',
    description: '列出某个作品已有的拆解报告（含报告 ID、生成时间、状态）。',
    inputSchema: {
      type: 'object',
      properties: { itemId: { type: 'number', description: '作品 ID' } },
      required: ['itemId'],
    },
    async run(args = {}) {
      if (!args.itemId) throw new Error('缺少 itemId');
      return await call(`/api/hub/api/items/${Number(args.itemId)}/reports`);
    },
  },
  {
    name: 'get_report',
    description: '读一份拆解报告全文：逐字稿、镜头切分、结构分段、可复用套路等，写脚本前用来分析别人的做法。',
    inputSchema: {
      type: 'object',
      properties: { reportId: { type: 'number', description: '报告 ID（先调 list_reports）' } },
      required: ['reportId'],
    },
    async run(args = {}) {
      if (!args.reportId) throw new Error('缺少 reportId');
      return await call(`/api/hub/api/reports/${Number(args.reportId)}`);
    },
  },
  {
    name: 'list_hot_events',
    description: '取 AI 行业当下热点榜（多信源合并，含一句事件综述）。适合不先抓视频、直接从热点起选题。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '条数，默认 8，最多 10' } },
    },
    async run(args = {}) {
      const limit = Math.max(1, Math.min(10, Number(args.limit) || 8));
      const feed = await call(`/api/hot/events?limit=${limit}`);
      return { source: feed?.source ?? 'AIHOT', stale: Boolean(feed?.stale), items: feed?.items ?? [] };
    },
  },
  {
    name: 'get_method_cards',
    description: '读方法库：从拆解报告归纳出的可复用结构（框架、各板块字数占比、写法要求、适用标签）。生成脚本前先挑卡。',
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '按话题粗筛标题/标签命中的卡，可留空' },
        limit: { type: 'number', description: '最多返回多少张，默认 12' },
      },
    },
    async run(args = {}) {
      const stored = await call('/api/method-cards');
      const keyword = String(args.topic ?? '').trim();
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 12));
      const cards = (stored?.cards ?? [])
        .filter((card) => {
          if (!keyword) return true;
          const haystack = [card.title, ...(card.topicTags ?? [])].join(' ');
          return haystack.includes(keyword);
        })
        .slice(0, limit)
        .map((card) => ({
          id: card.id,
          title: card.title,
          framework: card.framework,
          blocks: (card.blockWritings ?? []).map((b) => ({ label: b.label, ratio: b.medianRatio })),
          sampleCount: card.sampleCount,
          checkStatus: card.checkStatus,
          topicTags: card.topicTags ?? [],
          expressionTask: card.expressionTask ?? null,
          conditions: card.conditions ?? [],
        }));
      return { total: stored?.cardCount ?? null, generatedAt: stored?.generatedAt ?? null, cards };
    },
  },
  {
    name: 'suggest_topics',
    description: '把一句话需求落成可执行的下一步：3–4 个完整选题、相似爆款检索词、该看哪类目标账号。',
    inputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', description: '用户的一句话，例如「想做一条 AI 会议纪要工具实测」' },
        hotWords: { type: 'array', items: { type: 'string' }, description: '可选：本地样本热词' },
        hotEvents: { type: 'array', items: { type: 'string' }, description: '可选：当前行业热点标题' },
      },
      required: ['intent'],
    },
    async run(args = {}) {
      const intent = String(args.intent ?? '').trim();
      if (!intent) throw new Error('缺少 intent');
      return await call('/api/ai/suggest', {
        method: 'POST',
        body: {
          intent,
          hotWords: Array.isArray(args.hotWords) ? args.hotWords.map(String) : [],
          hotEvents: Array.isArray(args.hotEvents) ? args.hotEvents.map(String) : [],
        },
        timeout: 90000,
      });
    },
  },
  {
    name: 'generate_script',
    description: '按方法卡生成脚本（内容设定 → 匹配方法卡 → 逐段写作 → 独立核查），结果会存进脚本库。会真实调用模型，耗时较长。',
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '话题，通常是完整一句话' },
        audience: { type: 'string', description: '目标受众，可留空（用账号定位里的）' },
        lengthWords: { type: 'number', description: '目标口播字数，默认 600' },
        candidates: { type: 'number', description: '生成几版，默认 3' },
        cardIds: { type: 'array', items: { type: 'string' }, description: '指定方法卡 ID，留空由模型匹配' },
        materials: {
          type: 'array',
          items: {
            type: 'object',
            properties: { title: { type: 'string' }, platform: { type: 'string' }, note: { type: 'string' } },
          },
          description: '可引用素材（模型只能引用这些，不得编造）',
        },
      },
      required: ['topic'],
    },
    async run(args = {}) {
      const topic = String(args.topic ?? '').trim();
      if (!topic) throw new Error('缺少 topic');
      return await call('/api/generate', {
        method: 'POST',
        body: {
          topic,
          audience: args.audience,
          lengthWords: Number(args.lengthWords) || 600,
          candidates: Math.max(1, Math.min(4, Number(args.candidates) || 3)),
          cardIds: Array.isArray(args.cardIds) ? args.cardIds : undefined,
          materials: Array.isArray(args.materials) ? args.materials : [],
        },
        timeout: 900000,
      });
    },
  },
  {
    name: 'list_generations',
    description: '列出历史生成记录（话题、版本数、每版核查结论），可按话题关键词筛。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '按话题关键词筛，可留空' },
        limit: { type: 'number', description: '最多返回多少条，默认 10' },
      },
    },
    async run(args = {}) {
      const result = await call('/api/generations');
      const keyword = String(args.query ?? '').trim();
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 10));
      const items = (result?.items ?? [])
        .filter((item) => (keyword ? String(item.topic ?? '').includes(keyword) : true))
        .slice(0, limit)
        .map((item) => ({
          id: item.id,
          topic: item.topic,
          savedAt: item.savedAt,
          candidateCount: item.candidateCount,
          model: item.model,
          candidates: (item.candidates ?? []).map((c) => ({
            cardTitle: c.cardTitle,
            verdict: c.verdict,
            issueCount: c.issueCount,
            totalChars: c.totalChars,
          })),
        }));
      return { items };
    },
  },
  {
    name: 'get_generation',
    description: '读一次生成的完整结果：每版脚本的逐段口播、画面、字数、核查意见。',
    inputSchema: {
      type: 'object',
      properties: { generationId: { type: 'string', description: '生成记录 ID（先调 list_generations）' } },
      required: ['generationId'],
    },
    async run(args = {}) {
      const id = String(args.generationId ?? '').trim();
      if (!id) throw new Error('缺少 generationId');
      return await call(`/api/generations/${encodeURIComponent(id)}`);
    },
  },
  {
    name: 'add_feedback',
    description: '给某版脚本或某张方法卡打标注（好 / 不好 / 待改 + 原因）。下次生成会自动避开被指出过的问题。',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['script', 'report'], description: '标注对象类型，默认 script' },
        targetId: { type: 'string', description: '脚本 ID 或报告 ID' },
        cardId: { type: 'string', description: '关联的方法卡 ID，可留空' },
        blockLabel: { type: 'string', description: '具体到哪一段，如 Hook，可留空' },
        verdict: { type: 'string', enum: ['好', '不好', '待改'], description: '结论' },
        comment: { type: 'string', description: '原因，越具体下次越有用' },
      },
      required: ['verdict', 'comment'],
    },
    async run(args = {}) {
      const verdict = String(args.verdict ?? '').trim();
      const comment = String(args.comment ?? '').trim();
      if (!verdict || !comment) throw new Error('verdict 和 comment 都必须给');
      return await call('/api/feedback', {
        method: 'POST',
        body: {
          targetType: args.targetType === 'report' ? 'report' : 'script',
          targetId: args.targetId ?? null,
          cardId: args.cardId ?? null,
          blockLabel: args.blockLabel ?? null,
          verdict,
          comment,
        },
      });
    },
  },
  {
    name: 'list_comments',
    description: '读本地采集到的抖音评论（可按作品或关键词筛），用来找观众的真实提问、争议点和值得回复的评论。',
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'number', description: '只看某个作品的评论' },
        query: { type: 'string', description: '评论内容或作者关键词，可留空' },
        limit: { type: 'number', description: '最多返回多少条，默认 20，上限 100' },
      },
    },
    async run(args = {}) {
      const params = new URLSearchParams();
      params.set('limit', String(Math.max(1, Math.min(100, Number(args.limit) || 20))));
      if (args.itemId) params.set('itemId', String(Number(args.itemId)));
      if (args.query) params.set('q', String(args.query));
      const page = await call(`/api/hub/api/comments?${params.toString()}`);
      return {
        total: page?.total ?? null,
        comments: (page?.comments ?? []).map((comment) => ({
          author: comment.author,
          text: clip(comment.text, 200),
          like: comment.like,
          publishedAt: comment.publishedAt,
          itemTitle: clip(comment.itemTitle, 80),
        })),
      };
    },
  },
  {
    name: 'list_dms',
    description: '读本地采集到的抖音私信（尽力采集，可能为空）。用来找合作邀约、粉丝提问这类需要回复的消息。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '最多返回多少条，默认 20，上限 100' } },
    },
    async run(args = {}) {
      const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
      const page = await call(`/api/hub/api/dms?limit=${limit}`);
      return {
        total: page?.total ?? null,
        messages: (page?.messages ?? []).map((message) => ({
          peer: message.peerName,
          direction: message.direction,
          text: clip(message.text, 200),
          sentAt: message.sentAt,
        })),
      };
    },
  },
];

/** 给设置页用：只暴露名字、说明和参数名，不带实现 */
export function toolSummary() {
  return TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input: Object.keys(tool.inputSchema?.properties ?? {}),
  }));
}
