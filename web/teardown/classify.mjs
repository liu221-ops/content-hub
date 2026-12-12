// 账号画像：按 03-0.2 的「风格 8 字段 + 方向 5 字段」给账号打标
//
// 用法：
//   node classify.mjs --dir <批量输出目录> --out <输出文件> [--account 账号名]
//
// 三类来源，优先级从硬到软：
//   1. 规则计算   时长带、节奏、更新频率、画面文字密度、切镜强度
//   2. 视觉判断   出镜形态、制作规格、表达形态（需要配 vision 模型，否则用启发式）
//   3. 文本判断   人设、情绪基调、母题、赛道、受众、层级、时效
//
// 输出：account-profile.json

import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const has = (n) => argv.includes(n);

const dir = flag('--dir');
const outFile = flag('--out') || '_classify/account-profile.json';
const accountName = flag('--account') || '';

// ---------- 词表（与 03-0.2 严格一致）----------
const ENUMS = {
  expression: ['口播独白', '对话访谈', '剧情演绎', '混剪解说', '录屏实操', '图文轮播', '纪录片式'],
  persona: ['专家', '体验者', '裁判', '陪伴者', '段子手', '创业者', '机构媒体'],
  pacing: ['快', '中', '慢'],
  production: ['手机直拍', '半专业', '专业棚拍', '动画合成'],
  on_camera: ['真人出镜', '只出声', '无人物'],
  tone: ['冷静理性', '兴奋煽动', '克制幽默', '焦虑施压', '温和科普'],
  duration_band: ['<30s', '30-60s', '1-3min', '3-10min', '>10min'],
  cadence: ['日更', '周3-5', '周1-2', '不定期'],
  motif: ['工具实测', '产品与模型发布', '行业事件与商业', '教程与方法', '观点与争论', '人物与团队', '翻车与复盘', '横向对比'],
  track: ['AI编程', 'AI视频', 'AI图像', 'AI Agent', '大模型', '硬件设备', '科研教育', '电商营销', '通用科技'],
  audience: ['开发者', '产品经理', '设计师', '创作者', '学生', '企业主', '泛科技爱好者'],
  layer: ['资讯', '解读', '方法', '观点', '预测'],
  shelf_life: ['热点', '半常青', '常青'],
};

// ---------- 1. 规则计算 ----------
function bandOf(durationSec) {
  if (durationSec < 30) return '<30s';
  if (durationSec <= 60) return '30-60s';
  if (durationSec <= 180) return '1-3min';
  if (durationSec <= 600) return '3-10min';
  return '>10min';
}

function pacingOf(medianShotSec) {
  if (medianShotSec == null) return null;
  if (medianShotSec < 2) return '快';
  if (medianShotSec <= 5) return '中';
  return '慢';
}

// 视觉启发式：没有视觉模型时，用 OCR 与切镜特征猜出镜形态与表达形态
function heuristicVisual(bd) {
  const v = bd.visual;
  const ocr = v?.ocr || [];
  const dur = bd.video.durationSec || 1;
  const textPer10s = v?.summary?.ocrPer10s ?? (ocr.length / dur) * 10;
  const cutsPerMin = bd.rhythm.cutsPerMin ?? 0;
  const medianShot = bd.rhythm.medianShotSec ?? 0;

  // 画面文字多 + 切镜少 → 更像录屏/图文讲解
  let expression = null;
  if (textPer10s >= 12 && cutsPerMin <= 12) expression = '录屏实操';
  else if (textPer10s >= 8 && cutsPerMin > 20) expression = '混剪解说';
  else if (textPer10s < 4) expression = '口播独白';

  // 出镜：无法从 OCR 判断，只有"画面文字很密"能弱推断为无人物
  const on_camera = textPer10s >= 20 ? '无人物' : null;

  return {
    expression,
    on_camera,
    production: null,      // 必须靠视觉模型，启发式给不出
    basis: { textPer10s: Math.round(textPer10s * 10) / 10, cutsPerMin, medianShot },
  };
}

// ---------- 2. 视觉模型（可选）----------
function loadVisionConfig() {
  const p = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'config.json');
  if (!fs.existsSync(p)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
    const v = j.vision || {};
    // vision 段可以只写 model，其余回落到顶层（同一家、同一个 key）
    const baseUrl = v.baseUrl || j.baseUrl;
    const apiKey = v.apiKey || j.apiKey;
    const model = v.model;
    if (!baseUrl || !apiKey || !model) return null;
    return { baseUrl, apiKey, model };
  } catch { return null; }
}

async function askVision(cfg, imagePaths) {
  const content = [{ type: 'text', text: '这是同一条短视频的几张关键帧。只依据画面回答，不要臆测。' }];
  for (const p of imagePaths.slice(0, 4)) {
    if (!fs.existsSync(p)) continue;
    const b64 = fs.readFileSync(p).toString('base64');
    content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } });
  }
  if (content.length === 1) return null;

  content.push({
    type: 'text',
    text: `输出 JSON：
{
 "onCamera": "真人出镜 / 只出声 / 无人物 —— 画面里有没有人，按出现最多的情况",
 "production": "手机直拍 / 半专业 / 专业棚拍 / 动画合成 —— 看背景、灯光、收音、后期包装",
 "expression": "口播独白 / 对话访谈 / 剧情演绎 / 混剪解说 / 录屏实操 / 图文轮播 / 纪录片式 —— 主要时间花在人说话还是画面推进"
}`,
  });

  const r = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content }],
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(120000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`vision HTTP ${r.status}: ${text.slice(0, 160)}`);
  const j = JSON.parse(text);
  const body = j.choices?.[0]?.message?.content || '';
  const s = body.indexOf('{'), e = body.lastIndexOf('}');
  if (s < 0) return null;
  return JSON.parse(body.slice(s, e + 1));
}

// ---------- 3. 文本模型 ----------
function loadLlmConfig() {
  const p = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'config.json');
  if (!fs.existsSync(p)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
    if (!j.baseUrl || !j.apiKey || !j.model) return null;
    return { ...j, extraBody: j.extraBody || {} };
  } catch { return null; }
}

async function askText(cfg, sampleText) {
  const r = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      ...cfg.extraBody,
      model: cfg.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: `你是短视频账号分析助手。只依据给定材料判断，材料不足的字段填 null，不要猜。
只输出 JSON，不要解释文字。`,
        },
        {
          role: 'user',
          content: `下面是一个账号多条视频的标题与内容梗概。请判断这个账号的「人设 / 情绪基调 / 内容方向」。
每个字段只能从给定选项里选一个。

人设 persona: ${ENUMS.persona.join(' / ')}
情绪基调 tone: ${ENUMS.tone.join(' / ')}
母题 motif: ${ENUMS.motif.join(' / ')}
赛道 track: ${ENUMS.track.join(' / ')}
受众 audience: ${ENUMS.audience.join(' / ')}
层级 layer: ${ENUMS.layer.join(' / ')}
时效 shelf_life: ${ENUMS.shelf_life.join(' / ')}

材料：
${sampleText}

输出：
{"persona":"","tone":"","motif":"","track":"","audience":"","layer":"","shelf_life":"","reason":"每个字段一句话依据，共 7 句"}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(180000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`llm HTTP ${r.status}: ${text.slice(0, 160)}`);
  const j = JSON.parse(text);
  const body = j.choices?.[0]?.message?.content || '';
  const s = body.indexOf('{'), e = body.lastIndexOf('}');
  if (s < 0) return null;
  const parsed = JSON.parse(body.slice(s, e + 1));
  parsed._usage = j.usage || null;
  return parsed;
}

// ---------- 主流程 ----------
function collect(dirRoot) {
  const items = [];
  for (const d of fs.readdirSync(dirRoot)) {
    const f = path.join(dirRoot, d, 'breakdown.json');
    if (!fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8'));
    items.push({ dir: d, id: d.replace(/^\d+-/, ''), b });
  }
  return items;
}

const items = collect(dir);
if (!items.length) { console.error('没找到 breakdown.json'); process.exit(1); }

// 逐条：规则 + 视觉
const perItem = [];
const visionCfg = loadVisionConfig();
console.log(`视觉模型：${visionCfg ? visionCfg.model : '未配置（用启发式）'}`);

for (const { id, b } of items) {
  const heur = heuristicVisual(b);
  let vis = null;
  if (visionCfg) {
    try {
      vis = await askVision(visionCfg, (b.media?.frames || []).map(f => f.path));
      console.log(`  ${id} 视觉判断: ${JSON.stringify(vis).slice(0, 90)}`);
    } catch (e) {
      console.log(`  ${id} 视觉失败: ${e.message.slice(0, 60)}`);
    }
  }
  perItem.push({
    id,
    durationSec: b.video.durationSec,
    duration_band: bandOf(b.video.durationSec),
    pacing: pacingOf(b.rhythm.medianShotSec),
    expression: vis?.expression || heur.expression || null,
    on_camera: vis?.onCamera || heur.on_camera || null,
    production: vis?.production || null,
    _heur: heur.basis,
    _gist: b.layers.L1_summary.gist || '',
    _title: b.video.title || '',
    _publishedAt: b.video.publishedAt || null,
  });
}

// 账号级：文本判断
const llmCfg = loadLlmConfig();
let textJudgement = null;
if (llmCfg) {
  const sample = perItem
    .slice(0, 12)
    .map((x, i) => `${i + 1}. ${x._title || '(无标题)'} —— ${x._gist || '(无梗概)'}`)
    .join('\n');
  try {
    console.log('\n文本判断中…');
    textJudgement = await askText(llmCfg, sample);
    console.log('  ', JSON.stringify(textJudgement).slice(0, 260));
  } catch (e) {
    console.log('  文本判断失败:', e.message.slice(0, 120));
  }
}

// 更新频率
function cadenceOf(rows) {
  const dates = rows.map(r => r._publishedAt).filter(Boolean).map(d => new Date(d)).filter(d => !isNaN(d));
  if (dates.length < 2) return null;
  const days = (Math.max(...dates) - Math.min(...dates)) / 86400000;
  if (days <= 0) return null;
  const perWeek = (dates.length / days) * 7;
  if (perWeek >= 6) return '日更';
  if (perWeek >= 3) return '周3-5';
  if (perWeek >= 1) return '周1-2';
  return '不定期';
}

// 众数
function mode(list) {
  const c = {};
  for (const x of list) { if (!x) continue; c[x] = (c[x] || 0) + 1; }
  const e = Object.entries(c).sort((a, b) => b[1] - a[1]);
  return e.length ? { value: e[0][0], count: e[0][1], dist: c } : { value: null, count: 0, dist: {} };
}

const profile = {
  schemaVersion: '1.0',
  generatedAt: new Date().toISOString(),
  account: accountName || '(未命名)',
  sampleCount: perItem.length,
  style: {
    expression: mode(perItem.map(x => x.expression)),
    persona: textJudgement?.persona ?? null,
    pacing: mode(perItem.map(x => x.pacing)),
    production: mode(perItem.map(x => x.production)),
    on_camera: mode(perItem.map(x => x.on_camera)),
    tone: textJudgement?.tone ?? null,
    duration_band: mode(perItem.map(x => x.duration_band)),
    cadence: cadenceOf(perItem),
  },
  direction: {
    motif: textJudgement?.motif ?? null,
    track: textJudgement?.track ?? null,
    audience: textJudgement?.audience ?? null,
    layer: textJudgement?.layer ?? null,
    shelf_life: textJudgement?.shelf_life ?? null,
  },
  reasoning: {
    text: textJudgement?.reason ?? null,
    usage: textJudgement?._usage ?? null,
    visualModel: visionCfg?.model ?? null,
  },
  perItem,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(profile, null, 2), 'utf8');

console.log('\n========== 账号画像 ==========');
console.log(`样本 ${profile.sampleCount} 条\n`);
console.log('【风格 8 字段】');
for (const [k, v] of Object.entries(profile.style)) {
  const val = v && typeof v === 'object' ? `${v.value}（${v.count}/${profile.sampleCount}）` : (v ?? 'null');
  console.log(`  ${k.padEnd(14)} ${val}`);
}
console.log('\n【方向 5 字段】');
for (const [k, v] of Object.entries(profile.direction)) {
  console.log(`  ${k.padEnd(14)} ${v ?? 'null'}`);
}
console.log(`\n写入: ${outFile}`);
