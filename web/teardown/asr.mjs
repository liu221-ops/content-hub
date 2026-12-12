// ASR 层 —— OpenAI 兼容的 /audio/transcriptions
//
// 配置来源（与 LLM 同一套优先级）：
//   1. 环境变量  TEARDOWN_ASR_BASE_URL / TEARDOWN_ASR_API_KEY / TEARDOWN_ASR_MODEL
//   2. config.json 里的 "asr": { baseUrl, apiKey, model, language }
//   3. 若 asr 段缺失，回落到顶层 baseUrl / apiKey，模型默认 whisper-1
//
// 安全约定：不打印完整密钥；不把配置写进产物。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { maskKey } from './llm.mjs';

export function loadAsrConfig(shared = {}) {
  const env = {
    baseUrl: process.env.TEARDOWN_ASR_BASE_URL,
    apiKey: process.env.TEARDOWN_ASR_API_KEY,
    model: process.env.TEARDOWN_ASR_MODEL,
    language: process.env.TEARDOWN_ASR_LANGUAGE,
  };
  const f = shared.raw?.asr || {};

  const cfg = {
    baseUrl: (env.baseUrl || f.baseUrl || shared.baseUrl || '').replace(/\/+$/, ''),
    apiKey: env.apiKey || f.apiKey || shared.apiKey || '',
    // 记录是否继承了对话模型的地址，用于在启动时给防呆提示
    inheritedBase: !(env.baseUrl || f.baseUrl),
    model: env.model || f.model || 'whisper-1',
    language: env.language || f.language || 'zh',
    // 只有配置里显式写了 responseFormat 才发送，避免部分平台因未知参数报 400
    responseFormat: f.responseFormat || null,
    // 单条音频最多等 2 分钟：实测云 ASR 正常 5-10 秒返回，
    // 超时说明请求悬住了，等下去只会阻塞整批（曾出现一条挂满 10 分钟）
    timeoutMs: Number(f.timeoutMs || 120000),
    retry: Number(f.retry ?? 1),
  };
  cfg.enabled = Boolean(cfg.baseUrl && cfg.apiKey && cfg.model);
  cfg.source = env.apiKey ? 'env' : (cfg.enabled ? 'config.json' : 'none');
  return cfg;
}

export function describeAsr(cfg) {
  if (!cfg.enabled) return '未配置（不会自动转写）';
  return `${cfg.model} @ ${cfg.baseUrl} · key ${maskKey(cfg.apiKey)} · 语言 ${cfg.language}`;
}

export async function checkAsr(cfg) {
  if (!cfg.enabled) return { ok: false, reason: '未配置 baseUrl / apiKey / model' };
  try {
    // 用一个极小的静音 wav 探活；多数服务会在参数校验阶段就返回，足以判断鉴权
    const wav = makeSilenceWav(0.3);
    const r = await upload(cfg, wav, 'probe.wav');
    if (r.ok) return { ok: true, ms: r.ms };
    // 401/403 才算配置错；其他错误说明服务可达
    if (r.status === 401 || r.status === 403) return { ok: false, reason: `鉴权失败 HTTP ${r.status}`, body: r.body };
    return { ok: true, ms: r.ms, note: `服务可达（HTTP ${r.status}，可能不支持探活音频）` };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

// 生成一个 16k 单声道静音 wav（无需 ffmpeg）
function makeSilenceWav(seconds) {
  const rate = 16000, ch = 1, bits = 16;
  const n = Math.floor(rate * seconds);
  const dataSize = n * ch * (bits / 8);
  const b = Buffer.alloc(44 + dataSize);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dataSize, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * ch * bits / 8, 28); b.writeUInt16LE(ch * bits / 8, 32);
  b.writeUInt16LE(bits, 34); b.write('data', 36); b.writeUInt32LE(dataSize, 40);
  return b;
}

async function upload(cfg, buf, filename) {
  const t0 = Date.now();
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/wav' }), filename);
  form.append('model', cfg.model);
  if (cfg.language) form.append('language', cfg.language);
  if (cfg.responseFormat) form.append('response_format', cfg.responseFormat);

  const r = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
  const body = await r.text();
  return { ok: r.ok, status: r.status, body, ms: Date.now() - t0 };
}

// 从视频里抽 16k 单声道音频
function extractAudio(file, outDir) {
  const out = path.join(outDir, '_audio.mp3');
  const so = path.join(outDir, '_ffmpeg_audio.out');
  const se = path.join(outDir, '_ffmpeg_audio.err');
  const oFd = fs.openSync(so, 'w'), eFd = fs.openSync(se, 'w');
  try {
    execFileSync('ffmpeg', ['-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', out],
      { stdio: ['ignore', oFd, eFd] });
  } catch { /* 忽略 */ }
  finally { fs.closeSync(oFd); fs.closeSync(eFd); }
  try { fs.unlinkSync(so); fs.unlinkSync(se); } catch { }
  return fs.existsSync(out) ? out : null;
}

// 清掉 ASR 带出的非语音符号（音符、emoji、[音乐] 之类），避免污染钩子判定
function cleanText(s) {
  return String(s)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\[(音乐|掌声|笑声|音效|背景音|BGM)\]/gi, '')
    .replace(/（(音乐|掌声|笑声|音效|背景音|BGM)）/gi, '')
    .replace(/[♪♫♬🎵🎼]/g, '')
    .replace(/^[\s,，。、.]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// 把纯文本按标点切句，再按字数比例分配时间（服务只返 text 时用）
function textToSegments(text, duration) {
  const sentences = String(text).split(/(?<=[。！？!?；;，,])/).map(s => s.trim()).filter(Boolean);
  const total = sentences.reduce((n, s) => n + s.length, 0) || 1;
  let cur = 0;
  return sentences.map(s => {
    const d = duration ? (s.length / total) * duration : 0;
    const seg = { start: Math.round(cur * 100) / 100, end: Math.round((cur + d) * 100) / 100, text: s };
    cur += d;
    return seg;
  });
}

export async function transcribe(file, duration, outDir, cfg, log = () => {}) {
  if (!cfg.enabled) return { source: 'missing', segments: [], totalChars: 0 };

  log('   抽取音频…');
  const audio = extractAudio(file, outDir);
  if (!audio) return { source: 'missing', segments: [], totalChars: 0, error: 'audio_extract_failed' };

  log('   调用 ASR…');
  const buf = fs.readFileSync(audio);
  const name = path.basename(audio);
  let r = null;
  let lastErr = '';
  for (let attempt = 0; attempt <= (cfg.retry ?? 1); attempt++) {
    if (attempt > 0) log(`   重试 ${attempt}/${cfg.retry}…`);
    try {
      r = await upload(cfg, buf, name);
      break;
    } catch (e) {
      lastErr = e.name === 'TimeoutError' || /abort/i.test(e.name) ? `超时(${Math.round(cfg.timeoutMs / 1000)}s)` : e.message;
      log(`   ASR 异常：${lastErr}`);
      r = null;
    }
  }
  try { fs.unlinkSync(audio); } catch { }

  if (!r) {
    return { source: 'missing', segments: [], totalChars: 0, error: `request_failed:${lastErr}` };
  }
  if (!r.ok) {
    log(`   ASR 失败 HTTP ${r.status}：${r.body.slice(0, 160)}`);
    return { source: 'missing', segments: [], totalChars: 0, error: `http_${r.status}` };
  }

  let j;
  try { j = JSON.parse(r.body); } catch { return { source: 'missing', segments: [], totalChars: 0, error: 'bad_json' }; }

  let segments = [];
  if (Array.isArray(j.segments) && j.segments.length) {
    segments = j.segments.map(s => ({
      start: Math.round(Number(s.start ?? s.startTime ?? 0) * 100) / 100,
      end: Math.round(Number(s.end ?? s.endTime ?? 0) * 100) / 100,
      text: cleanText(s.text || ''),
    })).filter(s => s.text);
  } else if (j.text) {
    segments = textToSegments(cleanText(j.text), duration);
  }

  log(`   ASR 返回 ${r.ms}ms · ${segments.length} 句`);
  return {
    source: 'asr',
    segments,
    totalChars: segments.reduce((n, s) => n + s.text.length, 0),
    asr: { model: cfg.model, ms: r.ms, hasTimestamps: Array.isArray(j.segments) },
  };
}
