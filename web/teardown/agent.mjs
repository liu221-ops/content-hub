// 拆解 Agent —— 一条命令把视频变成 breakdown.json（可直接被生成端消费）
//
// 用法：
//   node agent.mjs <视频文件> --out <目录> [--transcript <srt|vtt|txt>] [--meta <scrape.json>]
//   node agent.mjs --from-scraper <scrape.json> --out <目录>
//
// 设计原则：
//   1. 不依赖 LLM / ASR，装好 ffmpeg 就能跑；
//   2. 机器能算的（时长、切镜、节奏、字数、占比）全部算准；
//   3. 机器算不了的（梗概、结构判定、写法提炼）给草案 + confidence=pending；
//   4. 输出即接口：breakdown.json 同时是上游爬虫的消费方、下游生成的生产者。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadLlmConfig, describe as describeLlm, checkLlm, enrich, listModels } from './llm.mjs';
import { loadAsrConfig, describeAsr, checkAsr, transcribe } from './asr.mjs';
import { describeVisual, extractVisual, summarizeVisual, ocrContext, extractFaces } from './visual.mjs';
import { readHubLlm, readHubAsr } from './hub-config.mjs';

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const has = (n) => argv.includes(n);
const input = argv[0] && !argv[0].startsWith('--') ? argv[0] : undefined;
const fromScraper = flag('--from-scraper');
const outDir = flag('--out') || 'teardown-out';
const transcriptPath = flag('--transcript');
const metaPath = flag('--meta');

if (!input && !fromScraper && !has('--check-llm') && !has('--check-asr') && !has('--list-models')) {
  console.error('用法: node agent.mjs <视频文件> --out <目录> [--transcript a.srt] [--meta scrape.json]');
  console.error('      node agent.mjs --list-models      列出该账号可用模型（不用猜模型名）');
  console.error('      node agent.mjs --check-llm        只检查 LLM 配置');
  console.error('      node agent.mjs --check-asr        只检查 ASR 配置');
  process.exit(1);
}

// 配置（均可缺失）
// 优先级：本地 config.json（临时覆盖） → crawler 的 config/llm.json 与 asr.json（唯一真源）
let llmCfg = loadLlmConfig();
if (!llmCfg.enabled && !has('--no-hub-config')) {
  const hubLlm = readHubLlm();
  if (hubLlm) {
    llmCfg = {
      enabled: true,
      baseUrl: hubLlm.baseUrl,
      apiKey: hubLlm.apiKey,
      model: hubLlm.model,
      timeoutMs: 180000,
      extraBody: {},
      raw: {},
      source: `crawler:${hubLlm.name || hubLlm.model}`,
    };
    console.log(`模型配置来自 crawler：${hubLlm.name || hubLlm.model} · ${hubLlm.baseUrl}`);
  }
}

let asrCfg = loadAsrConfig(llmCfg);
// crawler 里有独立的云端语音配置时优先用它的（否则会继承对话模型地址，DeepSeek 官方没有语音接口）
if (!has('--no-hub-config')) {
  const hubAsr = readHubAsr();
  if (hubAsr?.baseUrl && hubAsr?.apiKey) {
    asrCfg = {
      enabled: true,
      baseUrl: hubAsr.baseUrl,
      apiKey: hubAsr.apiKey,
      model: hubAsr.model,
      language: 'zh',
      timeoutMs: 180000,
      raw: {},
      source: 'crawler:asr.json',
    };
    console.log(`语音配置来自 crawler：${hubAsr.model} · ${hubAsr.baseUrl}`);
  }
}
const useLlm = !has('--no-llm') && llmCfg.enabled;
const useAsr = !has('--no-asr') && asrCfg.enabled && !transcriptPath;
const useVisual = !has('--no-visual');

// 防呆：ASR 继承了对话模型地址，但这家（如 DeepSeek 官方）没有语音识别接口
if (asrCfg.enabled && asrCfg.inheritedBase && /deepseek/i.test(asrCfg.baseUrl)) {
  console.log('⚠️  ASR 正在沿用对话模型的地址（DeepSeek 官方不提供语音识别）。');
  console.log('   请在 config.json 的 "asr" 里单独填 baseUrl 和 apiKey（例如硅基流动），或用 --transcript 直接给字幕。\n');
}

if (has('--list-models')) {
  if (!llmCfg.baseUrl || !llmCfg.apiKey) {
    console.log('需要先在 config.json 里填 baseUrl 和 apiKey');
    process.exit(1);
  }
  // 可选关键词：node agent.mjs --list-models deepseek
  const idx = argv.indexOf('--list-models');
  const kw = (argv[idx + 1] && !argv[idx + 1].startsWith('--') ? argv[idx + 1] : '').toLowerCase();

  console.log(`向 ${llmCfg.baseUrl}/models 查询…\n`);
  const r = await listModels(llmCfg);
  if (!r.ok) { console.log(`❌ 查询失败：${r.reason}${r.body ? ' · ' + r.body : ''}`); process.exit(1); }

  let chatLike = r.items.filter(m => !/embed|rerank|bge|audio|whisper|sensevoice|cosyvoice|tts|vl-|sd-|flux|image/i.test(m.id));
  if (kw) chatLike = chatLike.filter(m => m.id.toLowerCase().includes(kw));

  console.log(`共 ${r.items.length} 个模型${kw ? `，匹配「${kw}」的对话模型 ${chatLike.length} 个` : `，其中疑似对话模型 ${chatLike.length} 个`}：\n`);
  chatLike.forEach(m => console.log('  ' + m.id + (m.owned ? `   (${m.owned})` : '')));
  if (!chatLike.length) console.log('  （没有匹配的，去掉关键词再试）');
  console.log('\n把上面任意一个 id 复制到 config.json 的 "model" 字段。');
  process.exit(0);
}

if (has('--check-llm')) {
  console.log('LLM 配置：' + describeLlm(llmCfg));
  if (!llmCfg.enabled) { console.log('未配置。复制 config.example.json 为 config.json 并填写，或设置环境变量。'); process.exit(1); }
  const r = await checkLlm(llmCfg);
  console.log(r.ok ? `✅ 可用（${r.ms}ms，回复「${r.reply}」）` : `❌ 不可用：${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}

if (has('--check-asr')) {
  console.log('ASR 配置：' + describeAsr(asrCfg));
  if (!asrCfg.enabled) { console.log('未配置。在 config.json 里加 "asr": { baseUrl, apiKey, model }，或设置环境变量。'); process.exit(1); }
  const r = await checkAsr(asrCfg);
  console.log(r.ok ? `✅ 服务可达（${r.ms}ms）${r.note ? ' · ' + r.note : ''}` : `❌ 不可用：${r.reason}${r.body ? ' · ' + String(r.body).slice(0, 200) : ''}`);
  process.exit(r.ok ? 0 : 1);
}

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

// ---------- ffmpeg（沙箱禁止管道，一律重定向到文件）----------
function runToFile(cmd, args, tag) {
  const so = path.join(outDir, `_${tag}.out`);
  const se = path.join(outDir, `_${tag}.err`);
  const oFd = fs.openSync(so, 'w');
  const eFd = fs.openSync(se, 'w');
  try { execFileSync(cmd, args, { stdio: ['ignore', oFd, eFd] }); }
  catch { /* ffmpeg 常非 0 退出，忽略 */ }
  finally { fs.closeSync(oFd); fs.closeSync(eFd); }
  const txt = (fs.existsSync(so) ? fs.readFileSync(so, 'utf8') : '') +
    (fs.existsSync(se) ? fs.readFileSync(se, 'utf8') : '');
  try { fs.unlinkSync(so); fs.unlinkSync(se); } catch { }
  return txt;
}
const ff = (args, tag) => runToFile('ffmpeg', args, tag);
const probe = (args, tag) => runToFile('ffprobe', args, tag);

// ---------- 1. 客观量 ----------
function probeVideo(file) {
  const meta = probe(['-v', 'error', '-show_entries',
    'format=duration:stream=width,height,r_frame_rate,codec_type', '-of', 'json', file], 'probe');
  let j = {};
  try { j = JSON.parse(meta.slice(meta.indexOf('{'))); } catch { }
  const v = (j.streams || []).find(s => s.codec_type === 'video') || {};
  const a = (j.streams || []).find(s => s.codec_type === 'audio');
  const fps = v.r_frame_rate ? evalFps(v.r_frame_rate) : null;
  return {
    durationSec: Math.round(Number(j.format?.duration || 0) * 10) / 10,
    width: v.width || null, height: v.height || null,
    fps, hasAudio: Boolean(a),
  };
}
function evalFps(r) {
  const [n, d] = String(r).split('/').map(Number);
  return d ? Math.round((n / d) * 10) / 10 : null;
}

function scenes(file) {
  const t = ff(['-i', file, '-filter:v', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-'], 'scene');
  return [...t.matchAll(/pts_time:([\d.]+)/g)].map(m => Number(m[1])).filter(x => x > 0.1);
}

function audioStats(file, duration) {
  const t = ff(['-i', file, '-af', 'silencedetect=noise=-30dB:d=0.6', '-f', 'null', '-'], 'silence');
  const sil = [...t.matchAll(/silence_duration:\s*([\d.]+)/g)].reduce((s, m) => s + Number(m[1]), 0);
  return { silenceSec: Math.round(sil * 10) / 10, speechRatio: duration ? Math.round((1 - sil / duration) * 100) / 100 : null };
}

function extractFrames(file, duration, times) {
  const out = [];
  times.forEach((t, i) => {
    const p = path.join(outDir, 'frames', `f${String(i).padStart(2, '0')}_${t.toFixed(1)}s.jpg`);
    ff(['-y', '-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-vf', 'scale=540:-1', p], 'fr' + i);
    if (fs.existsSync(p)) out.push({ sec: Math.round(t * 10) / 10, path: p });
  });
  return out;
}

function contactSheet(file, duration) {
  const step = Math.max(1, duration / 12);
  const p = path.join(outDir, 'contact.jpg');
  ff(['-y', '-i', file, '-vf', `fps=1/${step.toFixed(2)},scale=320:-1,tile=4x3`, '-frames:v', '1', p], 'sheet');
  return fs.existsSync(p) ? p : null;
}

// ---------- 2. 字幕解析 ----------
function parseSubtitle(text) {
  const t = text.replace(/\r\n/g, '\n');
  const segs = [];
  const srtRe = /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*\n([\s\S]*?)(?=\n\s*\n|\n\d+\s*\n|$)/g;
  let m;
  while ((m = srtRe.exec(t))) {
    const body = m[3].split('\n').filter(l => l.trim() && !/^\d+$/.test(l.trim())).join(' ');
    segs.push({ start: toSec(m[1]), end: toSec(m[2]), text: body.trim() });
  }
  if (segs.length) return { source: 'subtitle-file', segments: segs };

  // 纯文本：按标点切句，按总时长均分（低置信）
  const plain = t.split(/\n+/).map(s => s.trim()).filter(Boolean).join(' ');
  if (!plain) return { source: 'missing', segments: [] };
  const sentences = plain.split(/(?<=[。！？!?；;])/).map(s => s.trim()).filter(Boolean);
  return { source: 'plain-text-evenly-split', segments: sentences.map(s => ({ text: s })), evenSplit: true };
}
function toSec(s) {
  const [h, mi, rest] = s.replace(',', '.').split(':');
  return Math.round((Number(h) * 3600 + Number(mi) * 60 + Number(rest)) * 100) / 100;
}

// 纯文本无时间码时：按字数比例分配时间
function assignEvenTimes(segments, duration) {
  const total = segments.reduce((n, s) => n + s.text.length, 0) || 1;
  let cur = 0;
  return segments.map(s => {
    const d = (s.text.length / total) * duration;
    const seg = { start: Math.round(cur * 100) / 100, end: Math.round((cur + d) * 100) / 100, text: s.text };
    cur += d;
    return seg;
  });
}

// ---------- 3. 结构草案 ----------
const ARC = [
  { role: '钩子', desc: '前 3 秒抓停留' },
  { role: '起', desc: '交代场景/愿望/问题' },
  { role: '承', desc: '展开过程或论证' },
  { role: '转', desc: '转折/边界/反例' },
  { role: '合', desc: '结论与行动号召' },
];

const TURN_RE = /(但是|不过|当然|其实|反而|可惜|缺点|问题是|不是万能|代价|唯一|唯一的问题|缺点是)/;
const CTA_RE = /(所以|因此|建议|你可以|你也可以|评论区|试试|记住|一句话|这就是)/;

// 无字幕：按时间权重切（只能算草案）
function timeSplit(duration) {
  const weights = [0.05, 0.2, 0.4, 0.2, 0.15];
  let cursor = 0;
  const blocks = ARC.map((a, i) => {
    const len = duration * weights[i];
    const b = {
      id: `B${i + 1}`, role: a.role, roleDesc: a.desc,
      startSec: Math.round(cursor * 10) / 10,
      endSec: Math.round(Math.min(duration, cursor + len) * 10) / 10,
      chars: 0, ratio: null, innerSteps: [], confidence: 'pending',
    };
    cursor += len;
    return b;
  });
  return { blocks, totalChars: 0, method: 'time-split' };
}

// 有字幕：按内容信号判定每句的角色，再合并成连续块
function heuristicSplit(segments, duration) {
  const hookEnd = Math.min(6, duration * 0.12);
  const tailStart = duration * 0.82;
  const turnAt = duration * 0.38;
  const last = segments.length - 1;

  const roles = segments.map((s, i) => {
    if (i === 0) return '钩子';                       // 第一句必为钩子
    if (i === last) return '合';                       // 最后一句必为收口
    if (s.start >= tailStart) return '合';
    if (TURN_RE.test(s.text) && s.start >= turnAt) return '转';
    return s.start < duration * 0.45 ? '起' : '承';
  });

  // 合并相邻同角色
  const blocks = [];
  let cur = null;
  segments.forEach((s, i) => {
    const r = roles[i];
    if (cur && cur.role === r) {
      cur.endSec = Math.round(s.end * 10) / 10;
      cur.chars += s.text.length;
      cur.lines.push(s.text);
    } else {
      cur = {
        id: '', role: r,
        roleDesc: (ARC.find(a => a.role === r) || {}).desc || '',
        startSec: Math.round(s.start * 10) / 10,
        endSec: Math.round(s.end * 10) / 10,
        chars: s.text.length, ratio: null, innerSteps: [],
        lines: [s.text], confidence: 'heuristic',
      };
      blocks.push(cur);
    }
  });

  const totalChars = blocks.reduce((n, b) => n + b.chars, 0);
  blocks.forEach((b, i) => {
    b.id = `B${i + 1}`;
    b.ratio = totalChars ? Math.round((b.chars / totalChars) * 1000) / 10 : null;
    b.excerpt = b.lines.slice(0, 2).join(' / ').slice(0, 80);
    delete b.lines;
  });
  return { blocks, totalChars, method: 'content-heuristic' };
}

// 钩子类型判定（规则）
function guessHookType(line) {
  if (!line) return null;
  if (/^\d|百分之|万|亿|个|条|倍/.test(line)) return '数字冲击';
  if (/[？?]$/.test(line) || /^(为什么|怎么|凭什么|你知道吗)/.test(line)) return '提问';
  if (/(不是|根本|居然|竟然|居然|别再|千万别)/.test(line)) return '反常识断言';
  if (/(我|你)(们)?(这种|这个|这些)/.test(line)) return '身份点名';
  if (/(先|给你看|这是)/.test(line)) return '结果前置';
  return '陈述';
}

// 方法卡：把结构压成下游生成器能吃的卡
const TAG_RULES = [
  { tag: '工具实测', re: /(实测|测试|试了|跑了一遍|实测下来|用它做)/ },
  { tag: '教程步骤', re: /(第一步|教你|步骤|这样操作|点击|打开)/ },
  { tag: '观点解读', re: /(我认为|意味着|本质|底层|其实)/ },
  { tag: '带货种草', re: /(链接|优惠|券|价格|入手|推荐给大家)/ },
  { tag: '效果对比', re: /(对比|前后|原来|现在|变成|差别)/ },
];

function buildMethodCards(bd) {
  const blocks = bd.layers.L2_structure.blocks;
  if (!blocks.length) return [];
  const text = (bd.transcript.segments || []).map(s => s.text).join(' ');
  const tags = TAG_RULES.filter(r => r.re.test(text)).map(r => r.tag);
  const totalChars = bd.transcript.totalChars || 0;

  return [{
    cardId: `${bd.video.id}-M1`,
    title: `${bd.hook.type || '未定'}开场 · ${blocks.map(b => b.role).join('→')}`,
    source: {
      videoId: bd.video.id, url: bd.video.url, author: bd.video.author,
      title: bd.video.title, durationSec: bd.video.durationSec,
      metrics: bd.video.metrics,
    },
    applicableTags: tags.length ? tags : ['待标注'],
    applicableCondition: '钩子与结构已可复用；具体写法需人工复核 L3 后补齐',
    framework: blocks.map(b => ({ role: b.role, desc: b.roleDesc, ratio: b.ratio })),
    blockWritings: blocks.map(b => ({
      blockId: b.id, role: b.role, startSec: b.startSec, endSec: b.endSec,
      chars: b.chars, ratio: b.ratio, excerpt: b.excerpt || null,
      writingAction: b.writingAction || null,
      condition: b.condition || null,
      shotNote: b.shotNote || null,
    })),
    lengthReference: {
      totalChars,
      perBlock: blocks.map(b => ({ role: b.role, chars: b.chars, ratio: b.ratio })),
      charsPerSec: bd.transcript.charsPerSec,
    },
    rhythmReference: {
      cutsPerMin: bd.rhythm.cutsPerMin, medianShotSec: bd.rhythm.medianShotSec, pacing: bd.rhythm.pacing,
    },
    validationStatus: 'heuristic（单样本、未经换题试写）',
    confidence: 'heuristic',
    createdAt: bd.generatedAt,
  }];
}

// ---------- 4. 校验 ----------
function validate(bd) {
  const errs = [];
  const warn = [];
  if (bd.schemaVersion !== '1.0') errs.push('schemaVersion 必须为 1.0');
  if (!bd.video?.durationSec) errs.push('video.durationSec 缺失');
  if (!bd.rhythm) errs.push('rhythm 缺失');

  const blocks = bd.layers?.L2_structure?.blocks || [];
  if (blocks.length < 3) errs.push('结构块少于 3 个');
  let prevEnd = -1;
  for (const b of blocks) {
    if (b.startSec >= b.endSec) errs.push(`${b.id} 时间码非法 (${b.startSec}>=${b.endSec})`);
    if (b.startSec < prevEnd) errs.push(`${b.id} 与上一块重叠`);
    prevEnd = b.endSec;
    if (b.endSec > bd.video.durationSec + 0.5) warn.push(`${b.id} 结束时间超出视频时长`);
  }
  const ratioSum = blocks.reduce((n, b) => n + (b.ratio || 0), 0);
  if (blocks.some(b => b.ratio !== null) && Math.abs(ratioSum - 100) > 1) warn.push(`字数占比合计 ${ratioSum.toFixed(1)}%，应为 100%`);

  if (bd.transcript.source === 'missing') warn.push('无字幕，结构为时间等分草案，需人工/AI 确认');
  if (bd.transcript.source === 'plain-text-evenly-split') warn.push('纯文本无时间码，按字数比例分配，时间轴为估算');

  const pending = blocks.filter(b => b.confidence === 'pending').length;
  if (pending) warn.push(`${pending} 个结构块仍为 pending，需确认后写入方法卡`);
  return { ok: errs.length === 0, errors: errs, warnings: warn };
}

// ---------- 5. 主流程 ----------
function fmtSec(s) { const m = Math.floor(s / 60), x = Math.round(s % 60); return `${m}:${String(x).padStart(2, '0')}`; }

async function main() {
  // 上游元数据（爬虫交付）
  let meta = {};
  if (metaPath && fs.existsSync(metaPath)) meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  if (fromScraper && fs.existsSync(fromScraper)) meta = { ...meta, ...JSON.parse(fs.readFileSync(fromScraper, 'utf8')) };

  const file = meta.mediaPath || meta.file || input;
  if (!file || !fs.existsSync(file)) {
    console.error(`视频文件不存在: ${file}`);
    process.exit(2);
  }

  console.log('① 读取视频…');
  const p = probeVideo(file);
  console.log(`   时长 ${p.durationSec}s · ${p.width}x${p.height} · ${p.fps}fps · 音轨 ${p.hasAudio ? '有' : '无'}`);

  // 本版范围：短视频（需求文档 03 的适用范围 + 12/9 会议「先做 3–5 分钟，长视频后续扩展」）。
  // 超长视频直接跳过并说明原因，避免跑 20 分钟才失败。
  const MAX_DURATION_SEC = Number(llmCfg.raw?.maxDurationSec ?? 600);
  if (p.durationSec > MAX_DURATION_SEC) {
    const minutes = (p.durationSec / 60).toFixed(1);
    console.log(`\n⏭  跳过：视频 ${minutes} 分钟，超过本版上限 ${MAX_DURATION_SEC / 60} 分钟`);
    console.log('   原因：长视频的 ASR 上传会超限、视觉提取耗时随长度线性增长，');
    console.log('   需求文档把 10 分钟以上列为后续扩展，本版不做。');
    const skipped = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      generator: 'teardown-agent/1.0',
      video: {
        id: meta.id || path.basename(file, path.extname(file)),
        url: meta.url || null, title: meta.title || null, author: meta.author || null,
        publishedAt: meta.publishedAt || null,
        durationSec: p.durationSec, width: p.width, height: p.height, fps: p.fps,
        metrics: meta.metrics || {},
      },
      media: { file, frames: [], contactSheet: null },
      rhythm: null, visual: null, faces: null,
      transcript: { source: 'skipped', segments: [], totalChars: 0 },
      layers: { L1_summary: { gist: null, confidence: 'skipped' }, L2_structure: { blocks: [], confidence: 'skipped' }, L3_craft: { items: [], confidence: 'skipped' } },
      hook: { type: null, line: null, confidence: 'skipped' },
      methodCards: [],
      quality: {
        level: 'skipped',
        degraded: ['video_too_long'],
        note: `超过本版上限 ${MAX_DURATION_SEC / 60} 分钟，未做拆解`,
        validated: false,
      },
    };
    fs.writeFileSync(path.join(outDir, 'breakdown.json'), JSON.stringify(skipped, null, 2), 'utf8');
    fs.writeFileSync(path.join(outDir, 'report.md'),
      `# 已跳过\n\n视频时长 ${minutes} 分钟，超过本版上限 ${MAX_DURATION_SEC / 60} 分钟。\n\n` +
      `需求文档把 10 分钟以上长视频列为后续扩展；本版聚焦 3–5 分钟短视频。\n`, 'utf8');
    console.log('   已写入跳过标记，批量任务会继续下一条');
    return;
  }

  console.log('② 检测切镜…');
  const cuts = scenes(file);
  const cutsPerMin = p.durationSec ? Math.round((cuts.length / (p.durationSec / 60)) * 10) / 10 : 0;
  const gaps = [0, ...cuts, p.durationSec].slice(1).map((t, i, arr) => t - (i ? arr[i - 1] : 0));
  const sorted = [...gaps].sort((a, b) => a - b);
  const medianShot = sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10 : p.durationSec;
  const pacing = medianShot < 2 ? '快' : medianShot <= 5 ? '中' : '慢';
  console.log(`   ${cuts.length} 次切镜 · ${cutsPerMin} 次/分 · 中位镜头 ${medianShot}s → ${pacing}`);

  console.log('③ 抽取关键帧…');
  const times = [0.3, 2, 5, ...Array.from({ length: 6 }, (_, i) => Math.round((p.durationSec * (i + 1)) / 7))];
  const frames = extractFrames(file, p.durationSec, [...new Set(times)].filter(t => t < p.durationSec));
  const contact = contactSheet(file, p.durationSec);
  console.log(`   ${frames.length} 帧 + 联系表`);

  console.log('④ 音频统计…');
  const audio = p.hasAudio ? audioStats(file, p.durationSec) : { silenceSec: null, speechRatio: null };

  // 视觉与声音特征（L1）：切镜带强度、画面文字、能量曲线、情绪标签
  let visual = null;
  let visualSummary = null;
  let visualDegraded = [];
  let faces = null;
  if (useVisual) {
    console.log('④b 视觉特征（切镜强度 / 画面文字 / 能量 / 情绪）…');
    const visualOpts = llmCfg.raw?.visual || {};
    const v = await extractVisual(file, outDir, (m) => console.log(m), {
      ocrInterval: visualOpts.ocrInterval,
      ocrMaxFrames: visualOpts.ocrMaxFrames,
    });
    if (v.ok) {
      visual = v.features;
      visualSummary = summarizeVisual(v.features, p.durationSec);
      visualDegraded = v.degraded;
    } else {
      console.log(`   跳过：${v.reason}`);
      visualDegraded = v.degraded;
    }

    // 人脸检测：确定性算法，用来替代"让模型看有没有人"
    if (visualOpts.faces !== false) {
      console.log('④c 人脸检测…');
      const f = await extractFaces(file, outDir, (m) => console.log(m), { samples: visualOpts.faceSamples || 12 });
      if (f.ok) faces = f.faces;
      else console.log(`   跳过：${f.reason}`);
    }
  }

  console.log('⑤ 解析字幕…');
  let transcript = { source: 'missing', segments: [], totalChars: 0 };
  if (transcriptPath && fs.existsSync(transcriptPath)) {
    const parsed = parseSubtitle(fs.readFileSync(transcriptPath, 'utf8'));
    const segs = parsed.evenSplit ? assignEvenTimes(parsed.segments, p.durationSec) : parsed.segments;
    transcript = {
      source: parsed.source, segments: segs,
      totalChars: segs.reduce((n, s) => n + s.text.length, 0),
    };
    console.log(`   ${segs.length} 句 · ${transcript.totalChars} 字（来源 ${parsed.source}）`);
  } else if (useAsr) {
    console.log('   无字幕文件 → 调用 ASR 转写');
    transcript = await transcribe(file, p.durationSec, outDir, asrCfg, (m) => console.log(m));
    if (transcript.segments.length) {
      console.log(`   ${transcript.segments.length} 句 · ${transcript.totalChars} 字（来源 asr）`);
    } else {
      console.log(`   ASR 未产出字幕${transcript.error ? `（${transcript.error}）` : ''} → 结构将输出时间等分草案`);
    }
  } else {
    console.log('   无字幕文件、ASR 未配置 → 结构将输出时间等分草案');
  }

  console.log('⑥ 生成结构草案…');
  const split = transcript.segments.length >= 3
    ? heuristicSplit(transcript.segments, p.durationSec)
    : timeSplit(p.durationSec);
  const { blocks, totalChars } = split;
  console.log(`   ${blocks.length} 块（${split.method}）`);

  const firstLine = transcript.segments.find(s => s.start < 6)?.text || null;

  const breakdown = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    generator: 'teardown-agent/1.0',
    video: {
      id: meta.id || path.basename(file, path.extname(file)),
      url: meta.url || null,
      title: meta.title || null,
      author: meta.author || null,
      publishedAt: meta.publishedAt || null,
      durationSec: p.durationSec,
      width: p.width, height: p.height, fps: p.fps,
      metrics: meta.metrics || { like: null, comment: null, collect: null, share: null },
    },
    media: { file, frames, contactSheet: contact },
    rhythm: { cuts: cuts.map(c => Math.round(c * 10) / 10), cutsPerMin, medianShotSec: medianShot, pacing, ...audio },
    faces: faces ? {
      hasFace: (faces.faceFrameRatio || 0) > 0,
      faceFrameRatio: faces.faceFrameRatio,
      maxFaceRatio: faces.maxFaceRatio,
      bigFaceFrameRatio: faces.bigFaceFrameRatio,
      frames: faces.frames,
    } : null,
    visual: visual ? {
      ...visual,
      summary: visualSummary,
      // 给 LLM 用的画面文字上下文（去重、限长），不落原始长文
      ocrText: ocrContext(visual),
    } : null,
    transcript: {
      source: transcript.source,
      totalChars: transcript.totalChars,
      charsPerSec: p.durationSec ? Math.round((transcript.totalChars / p.durationSec) * 100) / 100 : null,
      segments: transcript.segments,
      asr: transcript.asr || null,
    },
    layers: {
      L1_summary: { gist: null, confidence: 'pending', note: '需人工或 LLM 填写' },
      L2_structure: {
        arc: '钩子 → 起 → 承 → 转 → 合',
        method: split.method,
        blocks,
        confidence: split.method === 'content-heuristic' ? 'heuristic' : 'time-split-only',
      },
      L3_craft: { items: [], confidence: 'pending', note: '逐块写法需人工或 LLM 提炼' },
    },
    hook: {
      type: guessHookType(firstLine),
      line: firstLine,
      withinSec: 3,
      frame: frames[0]?.path || null,
      confidence: firstLine ? 'heuristic' : 'pending',
    },
    methodCards: [],
    quality: {
      level: visual ? 'L1+视觉' : (transcript.source === 'missing' ? 'L0' : 'L0+文本'),
      degraded: [
        ...(transcript.source === 'missing' ? ['no_transcript'] : []),
        ...visualDegraded,
      ],
      validated: false,
    },
  };

  if (useLlm) {
    console.log('⑦ LLM 增强（L1 梗概 / L3 逐块写法）…');
    const r = await enrich(breakdown, llmCfg, (m) => console.log(m));
    if (!r.applied) console.log(`   跳过：${r.reason}`);

    // 关思考（默认）快 2.9 倍，但约 9% 的情况模型输出不合规、分段没被采纳。
    // 这时用思考模式重试一次——实测思考版 23/23 都能通过校验。
    if (r.applied && breakdown.layers.L2_structure.method !== 'llm-segmented') {
      console.log('   分段未通过校验 → 开思考模式重试一次…');
      const retryCfg = { ...llmCfg, extraBody: {} };
      const r2 = await enrich(breakdown, retryCfg, (m) => console.log(m));
      console.log(`   重试结果：${r2.applied ? breakdown.layers.L2_structure.method : r2.reason}`);
    }
  } else {
    console.log('⑦ 未配置 LLM，跳过 L1/L3（当前只出结构与篇幅）');
  }

  const v = validate(breakdown);
  breakdown.quality.validated = v.ok;
  breakdown.quality.validation = v;
  breakdown.methodCards = buildMethodCards(breakdown);

  fs.writeFileSync(path.join(outDir, 'breakdown.json'), JSON.stringify(breakdown, null, 2), 'utf8');

  // 人读报告
  const md = [
    `# 拆解报告｜${breakdown.video.title || breakdown.video.id}`,
    '',
    `- 时长 ${p.durationSec}s（${fmtSec(p.durationSec)}）｜${p.width}×${p.height}｜${p.fps}fps`,
    `- 节奏：${cuts.length} 次切镜 · ${cutsPerMin} 次/分 · 中位镜头 ${medianShot}s → **${pacing}**`,
    `- 人声占比：${audio.speechRatio ?? '无音轨'}`,
    `- 字幕：${transcript.source}${transcript.totalChars ? `（${transcript.segments.length} 句 / ${transcript.totalChars} 字 / ${breakdown.transcript.charsPerSec} 字每秒）` : '（缺失）'}`,
    `- 钩子：**${breakdown.hook.type || '未判定'}**${breakdown.hook.line ? ` —— 「${breakdown.hook.line}」` : ''}`,
    '',
    breakdown.layers.L1_summary.gist ? `> ${breakdown.layers.L1_summary.gist}` : '',
    '',
    '## 结构',
    '',
    '| 块 | 作用 | 时间 | 字数 | 占比 | 状态 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...blocks.map(b => `| ${b.id} | ${b.role}（${b.roleDesc}） | ${fmtSec(b.startSec)}–${fmtSec(b.endSec)} | ${b.chars} | ${b.ratio ?? '-'}% | ${b.confidence} |`),
    '',
    ...(breakdown.layers.L3_craft.items.length ? [
      '## 逐块写法',
      '',
      ...breakdown.layers.L3_craft.items.map(i => [
        `**${i.blockId} · ${i.role}**`,
        i.quote ? `- 原句：${i.quote}` : '',
        i.writingAction ? `- 怎么写：${i.writingAction}` : '',
        i.condition ? `- 成立条件：${i.condition}` : '',
        i.shotNote ? `- 画面：${i.shotNote}` : '',
      ].filter(Boolean).join('\n')),
      '',
    ] : []),
    `校验：${v.ok ? '✅ 通过' : '❌ 失败'}${v.errors.length ? '｜错误：' + v.errors.join('；') : ''}`,
    v.warnings.length ? `提醒：${v.warnings.join('；')}` : '',
    breakdown.quality.llmRisks?.length ? `\n**待复核**：${breakdown.quality.llmRisks.join('；')}` : '',
    '',
    '## 待补齐',
    breakdown.layers.L1_summary.gist ? '' : '- L1 内容梗概（未配置 LLM）',
    breakdown.layers.L3_craft.items.length ? '' : '- L3 逐块写法（未配置 LLM）',
    '- 结构判定（启发式，建议人工复核）',
    '',
    `关键帧：frames/（${frames.length} 张）｜联系表：contact.jpg`,
  ].filter(x => x !== '').join('\n');
  fs.writeFileSync(path.join(outDir, 'report.md'), md, 'utf8');

  console.log('\n✅ 完成');
  console.log(`   ${path.join(outDir, 'breakdown.json')}`);
  console.log(`   ${path.join(outDir, 'report.md')}`);
  console.log(`   校验：${v.ok ? '通过' : '失败 → ' + v.errors.join('；')}`);
  if (v.warnings.length) console.log(`   提醒：${v.warnings.join('；')}`);
}

main().catch(e => { console.error('出错:', e.message); process.exit(9); });
