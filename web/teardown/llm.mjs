// LLM 增强层 —— 可选。没配置就完全跳过，拆解照常跑。
//
// 配置来源（优先级从高到低）：
//   1. 环境变量 TEARDOWN_LLM_BASE_URL / TEARDOWN_LLM_API_KEY / TEARDOWN_LLM_MODEL
//   2. 与 agent.mjs 同目录的 config.json
//   3. 当前工作目录的 config.json
//
// 安全约定：
//   - 任何情况下不打印完整密钥，只打印掩码；
//   - 不把配置写进 breakdown.json；
//   - config.json 已在 .gitignore 里。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function maskKey(k) {
  if (!k) return '(未设置)';
  if (k.length <= 8) return '****';
  return k.slice(0, 3) + '****' + k.slice(-4);
}

// 读配置：兼容记事本存出的 UTF-8 BOM，并在出错时给出人话
function readConfigFile(p) {
  let txt = fs.readFileSync(p, 'utf8');
  if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);   // 去掉 BOM
  txt = txt.trim();
  if (!txt) throw new Error('文件是空的');
  try {
    return JSON.parse(txt);
  } catch (e) {
    throw new Error(`JSON 格式有问题：${e.message}。常见原因：少了逗号、多了逗号、引号是中文引号`);
  }
}

export function loadLlmConfig() {
  const env = {
    baseUrl: process.env.TEARDOWN_LLM_BASE_URL,
    apiKey: process.env.TEARDOWN_LLM_API_KEY,
    model: process.env.TEARDOWN_LLM_MODEL,
  };

  let file = {};
  let source = 'none';
  for (const p of [path.join(HERE, 'config.json'), path.resolve(process.cwd(), 'config.json')]) {
    if (fs.existsSync(p)) {
      try { file = readConfigFile(p); source = p; break; }
      catch (e) { console.error(`⚠️  读取 ${p} 失败：${e.message}`); }
    }
  }

  // 常见误存：把 config.json 存成了 config.js
  if (!source) {
    const wrong = path.join(HERE, 'config.js');
    if (fs.existsSync(wrong)) {
      console.error(`⚠️  发现 config.js，但程序只读 config.json —— 请把文件名改回 config.json（扩展名要是 .json）`);
    }
  }

  const cfg = {
    baseUrl: (env.baseUrl || file.baseUrl || '').replace(/\/+$/, ''),
    apiKey: env.apiKey || file.apiKey || '',
    model: env.model || file.model || '',
    timeoutMs: Number(file.timeoutMs || 120000),
    // 透传厂商特有参数（如关闭思考模式），原样并入请求体
    extraBody: file.extraBody && typeof file.extraBody === 'object' ? file.extraBody : {},
    raw: file,
  };
  cfg.enabled = Boolean(cfg.baseUrl && cfg.apiKey && cfg.model);
  cfg.source = env.baseUrl || env.apiKey ? 'env' : (cfg.enabled ? 'config.json' : 'none');

  // 常见误操作：key 还没换，仍是中文占位符
  if (cfg.apiKey && /[^\x20-\x7e]/.test(cfg.apiKey)) {
    console.error('⚠️  apiKey 里还含有中文（多半是没替换掉占位符），请填成 sk- 开头的那串');
  }
  return cfg;
}

export function describe(cfg) {
  if (!cfg.enabled) return '未配置（跳过 L1/L3，只出结构与篇幅）';
  return `${cfg.model} @ ${cfg.baseUrl} · key ${maskKey(cfg.apiKey)} · 来源 ${cfg.source}`;
}

// 连通性自检：不打印密钥，不发送业务内容
export async function checkLlm(cfg) {
  if (!cfg.enabled) return { ok: false, reason: '未配置 baseUrl / apiKey / model' };
  const t0 = Date.now();
  try {
    const r = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        ...cfg.extraBody,
        model: cfg.model,
        messages: [{ role: 'user', content: '只回复两个字：可用' }],
        max_tokens: 64,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, reason: `HTTP ${r.status}`, body: text.slice(0, 300) };
    const j = JSON.parse(text);
    return { ok: true, ms: Date.now() - t0, reply: (j.choices?.[0]?.message?.content || '').trim() };
  } catch (e) {
    return { ok: false, reason: e.name === 'TimeoutError' ? '超时' : e.message };
  }
}

// 列出该账号可用的模型（不猜版本，让用户自己选）
export async function listModels(cfg) {
  if (!cfg.baseUrl || !cfg.apiKey) return { ok: false, reason: '需要 baseUrl 和 apiKey' };
  try {
    const r = await fetch(`${cfg.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(30000),
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, reason: `HTTP ${r.status}`, body: text.slice(0, 300) };
    const j = JSON.parse(text);
    const items = (j.data || j.models || []).map(m => ({
      id: m.id || m.model || String(m),
      owned: m.owned_by || m.owner || '',
    }));
    return { ok: true, items };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

// 跨视频可比较的固定槽位（自由命名之外的第二层）
export const SLOTS = ['钩子', '铺垫', '立标准', '演示', '转折', '收口'];

const SYSTEM = `你是短视频拆解助手。依据给定字幕与结构块，输出可复用的创作信息。
硬性要求：
1. 只依据给定材料，材料里没有的信息不得编造，尤其是播放量、转化率、销量；
2. 结论要落到可执行的动作，不写"很有感染力""节奏好"这类空话；
3. 拿不准的写进 risks，不要写成确定结论；
4. 引用必须是字幕里出现过的原句。
只输出 JSON，不要任何解释文字。`;

function buildUserPrompt(bd) {
  const indexed = (bd.transcript.segments || [])
    .map((s, i) => `[${i}] ${s.text}`)
    .join('\n')
    .slice(0, 8000);

  const ruleHint = bd.layers.L2_structure.blocks
    .map(b => `  ${b.role} ${b.startSec}-${b.endSec}s（${b.chars}字）`)
    .join('\n');

  // 视觉证据：画面文字、切镜强度、能量峰值
  const vs = bd.visual?.summary || null;
  const visualBlock = bd.visual
    ? [
      '画面与声音信息（来自 OCR 与音频分析，可作为写法依据）：',
      vs?.hasBurnedInText ? `- 画面文字密度 ${vs.ocrPer10s} 条/10秒` : '- 画面几乎无烧入文字',
      vs?.densestScreen ? `- 文字最密的一屏在 ${vs.densestScreen.t}s：${vs.densestScreen.texts.join(' / ').slice(0, 120)}` : '',
      vs?.energyPeak ? `- 能量峰值在 ${vs.energyPeak.t}s（rms ${vs.energyPeak.rms}）` : '',
      vs?.avgCutScore != null ? `- 平均切镜强度 ${vs.avgCutScore}` : '',
      bd.visual.ocrText ? `- 画面文字摘录：\n${String(bd.visual.ocrText).slice(0, 600)}` : '',
    ].filter(Boolean).join('\n')
    : '（本条无画面分析数据，不要臆测画面内容）';

  return `视频标题：${bd.video.title || '未知'}
作者：${bd.video.author || '未知'}
总时长：${bd.video.durationSec} 秒
节奏：每分钟 ${bd.rhythm.cutsPerMin} 次切镜，中位镜头 ${bd.rhythm.medianShotSec} 秒，整体${bd.rhythm.pacing}

${visualBlock}

带编号的字幕（共 ${(bd.transcript.segments || []).length} 句）：
${indexed}

系统用规则做的粗略分段（仅供参考，你可以推翻）：
${ruleHint}

请完成两件事：

【一】重新分段。不要套用"起承转合"这类模板，按这条视频自己的功能来切：
- 切 3–7 段，必须首尾相接、覆盖全部句子，不重叠、不遗漏；
- 每段起一个 2–6 字的中文名字，描述它在干什么（例：甩成品、交代背景、逐项演示、自曝边界、收尾立论）；
- 每段再归到一个固定槽位 slot，只能从这 6 个里选一个（用于跨视频比较）：
  钩子 = 开头抓停留
  铺垫 = 交代处境、痛点、背景
  立标准 = 给出判断、观点、反常识标准
  演示 = 实操、证据、逐项展示
  转折 = 自曝边界、对比、反例、预期违背
  收口 = 结论、报价、行动号召
- 每段写一句功能说明。

【二】逐段提炼写法。

输出 JSON：
{
  "segmentation": [
    { "from": 0, "to": 2, "name": "甩成品", "slot": "钩子", "function": "这段在做什么" }
  ],
  "gist": "一句话概括整条视频讲了什么（不超过 40 字）",
  "hookType": "从 数字冲击/提问/反常识断言/身份点名/结果前置/陈述 中选一个",
  "blockCraft": [
    {
      "blockIndex": 0,
      "writingAction": "这一块可被下一位写作者执行的动作（具体到选什么内容、怎么排）",
      "condition": "这个写法成立的前提条件",
      "shotNote": "这一块配什么画面",
      "quote": "该段字幕中的原句"
    }
  ],
  "risks": ["需要人工复核的点"]
}`;
}

function extractJson(text) {
  const s = text.indexOf('{');
  const e = text.lastIndexOf('}');
  if (s < 0 || e < 0) throw new Error('返回内容不是 JSON');
  return JSON.parse(text.slice(s, e + 1));
}

export async function enrich(breakdown, cfg, log = () => {}) {
  if (!cfg.enabled) return { applied: false, reason: 'not_configured' };

  const t0 = Date.now();
  let payload;
  let lastUsage = null;
  try {
    const r = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        ...cfg.extraBody,
        model: cfg.model,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: buildUserPrompt(breakdown) },
        ],
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 200)}`);
    const j = JSON.parse(text);
    lastUsage = j.usage || null;
    payload = extractJson(j.choices?.[0]?.message?.content || '');
    log(`   LLM 返回 ${Date.now() - t0}ms${lastUsage ? ` · 输入 ${lastUsage.prompt_tokens} / 输出 ${lastUsage.completion_tokens} tok` : ''}`);
  } catch (e) {
    log(`   LLM 失败，保持离线结果：${e.message}`);
    return { applied: false, reason: e.message };
  }

  // L1：梗概
  if (typeof payload.gist === 'string' && payload.gist.trim()) {
    breakdown.layers.L1_summary = { gist: payload.gist.trim(), confidence: 'llm', note: null };
  }
  // 钩子类型以 LLM 为准（规则只能猜）
  if (payload.hookType) {
    breakdown.hook.type = String(payload.hookType).trim();
    breakdown.hook.confidence = 'llm';
  }
  // L2：模型重新分段（替代规则切分）
  let usedModelSegmentation = false;
  if (Array.isArray(payload.segmentation) && payload.segmentation.length >= 2) {
    const segs = breakdown.transcript.segments;
    const ranges = payload.segmentation
      .map(r => ({
        from: Number(r.from), to: Number(r.to),
        name: String(r.name || '').trim(),
        slot: SLOTS.includes(String(r.slot || '').trim()) ? String(r.slot).trim() : '未归类',
        fn: String(r.function || '').trim(),
      }))
      .filter(r => Number.isInteger(r.from) && Number.isInteger(r.to) && r.from >= 0 && r.to < segs.length && r.from <= r.to)
      .sort((a, b) => a.from - b.from);

    // 必须首尾相接、覆盖全部、不重叠，否则不采信
    let contiguous = ranges.length >= 2 && ranges[0].from === 0 && ranges[ranges.length - 1].to === segs.length - 1;
    for (let i = 1; i < ranges.length; i++) if (ranges[i].from !== ranges[i - 1].to + 1) contiguous = false;

    if (contiguous) {
      const blocks = ranges.map((r, i) => {
        const slice = segs.slice(r.from, r.to + 1);
        const chars = slice.reduce((n, s) => n + s.text.length, 0);
        return {
          id: 'B' + (i + 1),
          role: r.name || `第${i + 1}段`,
          slot: r.slot,
          roleDesc: r.fn,
          startSec: slice[0].start,
          endSec: slice[slice.length - 1].end,
          chars,
          ratio: null,
          excerpt: slice[0].text.slice(0, 60),
          confidence: 'llm',
          sentenceRange: [r.from, r.to],
        };
      });
      const total = blocks.reduce((n, b) => n + b.chars, 0) || 1;
      blocks.forEach(b => { b.ratio = Math.round((b.chars / total) * 1000) / 10; });

      breakdown.layers.L2_structure.blocks = blocks;
      breakdown.layers.L2_structure.arc = blocks.map(b => b.role).join(' → ');
      breakdown.layers.L2_structure.method = 'llm-segmented';
      breakdown.layers.L2_structure.confidence = 'llm';
      usedModelSegmentation = true;
    } else {
      breakdown.quality.llmSegmentation = { applied: false, reason: '分段未覆盖全文或存在重叠，已保留规则分段' };
    }
  }

  // L3：逐块写法（按 blockIndex 对应新分段；老格式 blockId 也兼容）
  if (Array.isArray(payload.blockCraft)) {
    const blocks = breakdown.layers.L2_structure.blocks;
    const items = [];
    payload.blockCraft.forEach((c) => {
      const idx = Number.isInteger(c.blockIndex) ? c.blockIndex : blocks.findIndex(b => b.id === c.blockId);
      const b = blocks[idx];
      if (!b) return;
      b.writingAction = c.writingAction || null;
      b.condition = c.condition || null;
      b.shotNote = c.shotNote || null;
      if (b.writingAction) b.confidence = 'llm';
      items.push({
        blockId: b.id, role: b.role,
        quote: c.quote || null,
        writingAction: c.writingAction || null,
        condition: c.condition || null,
        shotNote: c.shotNote || null,
      });
    });
    breakdown.layers.L3_craft = { items, confidence: items.length ? 'llm' : 'pending', note: null };
  }
  breakdown.layers.L2_structure.confidence =
    breakdown.layers.L2_structure.confidence === 'heuristic' ? 'heuristic+llm-checked' : breakdown.layers.L2_structure.confidence;

  // 方法卡同步刷新
  if (Array.isArray(payload.risks) && payload.risks.length) {
    breakdown.quality.llmRisks = payload.risks.map(String);
  }
  breakdown.quality.llm = { applied: true, model: cfg.model, ms: Date.now() - t0, usage: lastUsage };
  return { applied: true };
}
