// 首页一句话入口背后的模型能力：把一句话变成可执行的下一步。
//
//   一句话 → 推荐选题（完整句子） + 相似爆款检索词 + 目标账号方向
//
// 模型配置复用生成链路那套（llm.json，和 crawler 共用一份文件），
// 没配就明确返回 no_llm_config，前端据此提示去设置里配，不用本地假数据冒充。

import { loadLlm, chat, extractJson } from './generate.mjs';

/** 当前有没有可用模型（只回模型名与地址，不回密钥） */
export function aiStatus() {
  const cfg = loadLlm();
  if (!cfg) return { configured: false };
  return { configured: true, model: cfg.model, baseUrl: cfg.baseUrl, name: cfg.name ?? null };
}

/** 连通性测试：真的发一次最小请求，前端能看到耗时和回复 */
export async function testAi() {
  const cfg = loadLlm();
  if (!cfg) return { ok: false, error: '还没有配置模型' };
  const t0 = Date.now();
  try {
    const reply = await chat(cfg, '你是连通性自检。', '只回复两个字：可用', 30000, { temperature: 0, maxTokens: 32 });
    return { ok: true, ms: Date.now() - t0, model: cfg.model, reply: String(reply).trim().slice(0, 40) };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, model: cfg.model, error: e.name === 'TimeoutError' ? '请求超时' : e.message };
  }
}

const SYSTEM = `你是短视频选题策划。用户会给一句话需求，你要把它落成能马上执行的下一步。
硬性要求：
1. 只做文字策划，不编造播放量、转化率、销量、具体账号名；
2. 选题写成完整的一句话标题，直接能当视频标题用，不要写"关于……的思考"这类空话；
3. 检索词用于在作品库里按标题/账号搜索，要短（2–6 个字），优先用用户这句话里已有的名词；
4. 中文输出，不解释，只输出 JSON。`;

/** 一句话 → 选题 / 检索词 / 账号方向 */
export async function suggestFromIntent(input = {}) {
  const cfg = loadLlm();
  if (!cfg) {
    const err = new Error('no_llm_config');
    err.code = 'no_llm_config';
    throw err;
  }
  const intent = String(input.intent || '').trim();
  if (!intent) {
    const err = new Error('intent_required');
    err.code = 'intent_required';
    throw err;
  }
  const hotWords = Array.isArray(input.hotWords)
    ? input.hotWords.map((w) => String(w)).filter(Boolean).slice(0, 16)
    : [];
  // 行业热点（AIHOT 榜单标题）：用户没先抓视频、想直接蹭热点时，让模型知道现在发生什么
  const hotEvents = Array.isArray(input.hotEvents)
    ? input.hotEvents.map((w) => String(w)).filter(Boolean).slice(0, 8)
    : [];

  const user = [
    `用户的一句话：${intent}`,
    hotWords.length ? `这些是用户已拆解视频里屏上反复出现的词（可参考，不必强行使用）：${hotWords.join('、')}` : '',
    hotEvents.length ? `今天 AI 圈正在发生的事（可挑一个和用户这句话有关的当选题由头，无关就别用）：\n- ${hotEvents.join('\n- ')}` : '',
    '',
    '请输出：',
    '- topics：3–4 个可拍的选题，每个含 title（完整一句话标题）和 angle（一句话说清切口，20 字内）；',
    '- keywords：3–5 个用于搜相似爆款的短检索词；',
    '- similarQuery：其中最可能命中标题的 1 个词；',
    '- accountHint：该去看哪类目标账号，一句话（20–30 字）。',
    '',
    'JSON 格式：',
    '{"topics":[{"title":"…","angle":"…"}],"keywords":["…"],"similarQuery":"…","accountHint":"…"}',
  ].filter((line) => line !== '').join('\n');

  let raw;
  try {
    raw = await chat(cfg, SYSTEM, user, 45000);
  } catch (e) {
    const err = new Error(`llm_failed: ${e.name === 'TimeoutError' ? '请求超时' : e.message}`);
    err.code = 'llm_failed';
    throw err;
  }

  const parsed = extractJson(raw);
  const topics = (Array.isArray(parsed?.topics) ? parsed.topics : [])
    .map((t) => ({ title: String(t?.title ?? '').trim(), angle: String(t?.angle ?? '').trim() }))
    .filter((t) => t.title)
    .slice(0, 4);
  const keywords = (Array.isArray(parsed?.keywords) ? parsed.keywords : [])
    .map((k) => String(k ?? '').trim())
    .filter(Boolean)
    .slice(0, 5);

  // 空结果不能当成功，宁可让前端显示失败再走兜底
  if (!topics.length || !keywords.length) {
    const err = new Error('llm_empty_result');
    err.code = 'llm_empty_result';
    throw err;
  }

  return {
    ok: true,
    model: cfg.model,
    intent,
    topics,
    keywords,
    similarQuery: String(parsed?.similarQuery ?? keywords[0]).trim() || keywords[0],
    accountHint: String(parsed?.accountHint ?? '').trim(),
  };
}
