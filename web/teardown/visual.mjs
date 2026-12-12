// 视觉与声音特征提取（L1）
//
// 调用 scripts/features_video.py，产出：
//   sceneCuts[]        切镜时间点 + 强度分数
//   ocr[]              画面文字（时间码 + 纵向位置）
//   energy[]           音频能量曲线
//   emotion[]          能量分段标签（峰值/上升/平稳）
//   cutsPerMinute      每分钟切镜数
//   medianShotSeconds  镜头中位时长
//
// 依赖：系统 Python 3 + ffmpeg。OCR 需要 rapidocr-onnxruntime，
// 缺依赖时脚本自动降级，只记录 degraded 原因，不影响切镜与能量。
//
// Python 路径优先级：环境变量 TEARDOWN_PYTHON → 常见安装位置 → PATH 里的 python。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'scripts', 'features_video.py');
const FACE_SCRIPT = path.join(HERE, 'scripts', 'detect_faces.py');
const FACE_MODEL = path.join(HERE, 'models', 'face_detection_yunet_2023mar.onnx');

const CANDIDATES = [
  process.env.TEARDOWN_PYTHON,
  'C:/Users/Lenovo/AppData/Local/Programs/Python/Python312/python.exe',
  'C:/Python312/python.exe',
  'python3',
  'python',
].filter(Boolean);

export function findPython() {
  for (const p of CANDIDATES) {
    try {
      execFileSync(p, ['-c', 'import sys; sys.exit(0)'], { stdio: 'ignore', timeout: 10000 });
      return p;
    } catch { /* 试下一个 */ }
  }
  return null;
}

export function findFfmpeg() {
  for (const c of [process.env.TEARDOWN_FFMPEG, 'ffmpeg']) {
    if (!c) continue;
    try {
      execFileSync(c, ['-version'], { stdio: 'ignore', timeout: 10000 });
      return c;
    } catch { }
  }
  return null;
}

export function describeVisual() {
  const py = findPython();
  const ff = findFfmpeg();
  return {
    python: py || null,
    ffmpeg: ff || null,
    ready: Boolean(py && ff && fs.existsSync(SCRIPT)),
  };
}

/**
 * @param {object} [opts] { ocrInterval?: number, ocrMaxFrames?: number }
 * @returns {{ok:boolean, features:object|null, degraded:string[], ms:number, reason?:string}}
 */
export async function extractVisual(videoFile, outDir, log = () => {}, opts = {}) {
  const py = findPython();
  const ff = findFfmpeg();
  if (!py) return { ok: false, features: null, degraded: ['python_not_found'], ms: 0, reason: 'python_not_found' };
  if (!ff) return { ok: false, features: null, degraded: ['ffmpeg_not_found'], ms: 0, reason: 'ffmpeg_not_found' };
  if (!fs.existsSync(SCRIPT)) return { ok: false, features: null, degraded: ['script_missing'], ms: 0, reason: 'script_missing' };

  const out = path.join(outDir, '_features.json');
  const t0 = Date.now();

  // Python 脚本把 ffmpeg 的输出读到内存里算能量，管道由 python 自己开；
  // 这里只重定向脚本自身的 stdout/stderr 到文件，避免管stdout被沙箱拦。
  const so = path.join(outDir, '_features.out');
  const se = path.join(outDir, '_features.err');
  const oFd = fs.openSync(so, 'w');
  const eFd = fs.openSync(se, 'w');
  const args = [SCRIPT, '--video', videoFile, '--out', out, '--ffmpeg', ff];
  if (opts.ocrInterval) args.push('--ocr-interval', String(opts.ocrInterval));
  if (opts.ocrMaxFrames) args.push('--ocr-max-frames', String(opts.ocrMaxFrames));

  let failed = null;
  try {
    execFileSync(py, args, {
      stdio: ['ignore', oFd, eFd],
      timeout: 15 * 60 * 1000,
    });
  } catch (e) {
    failed = e.message;
  } finally {
    fs.closeSync(oFd);
    fs.closeSync(eFd);
  }

  const ms = Date.now() - t0;
  if (!fs.existsSync(out)) {
    const err = fs.existsSync(se) ? fs.readFileSync(se, 'utf8').slice(-400) : '';
    try { fs.unlinkSync(so); fs.unlinkSync(se); } catch { }
    return { ok: false, features: null, degraded: ['features_failed'], ms, reason: (failed || 'no_output') + (err ? ' :: ' + err : '') };
  }

  let features = null;
  try { features = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {
    return { ok: false, features: null, degraded: ['features_bad_json'], ms, reason: e.message };
  }
  try { fs.unlinkSync(so); fs.unlinkSync(se); fs.unlinkSync(out); } catch { }

  const degraded = Array.isArray(features.degraded) ? features.degraded.map(d => d.layer || d.reason) : [];
  log(`   视觉特征 ${ms}ms · 切镜 ${features.sceneCuts?.length ?? 0} · OCR ${features.ocr?.length ?? 0} · 能量点 ${features.energy?.length ?? 0}`);
  if (degraded.length) log(`   降级: ${degraded.join(', ')}`);

  return { ok: true, features, degraded, ms };
}

/**
 * 从视觉特征里提炼几个下游要用的指标：
 *  - 画面文字密度（每 10 秒多少条）
 *  - 文字最多的一帧（封面或标题页候选）
 *  - 能量峰值位置（情绪高点）
 */
export function summarizeVisual(features, durationSec) {
  if (!features) return null;
  const ocr = features.ocr || [];
  const cuts = features.sceneCuts || [];
  const energy = features.energy || [];

  const ocrPer10s = durationSec > 0 ? Math.round((ocr.length / durationSec) * 10 * 100) / 100 : null;

  // 同一时间点（0.5 秒内）的文字合并，找最"重"的一屏
  const buckets = new Map();
  for (const o of ocr) {
    const key = Math.round(o.t * 2) / 2;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(o.text);
  }
  let densest = null;
  for (const [t, texts] of buckets) {
    if (!densest || texts.length > densest.count) densest = { t, count: texts.length, texts };
  }

  // 能量峰值
  let peak = null;
  if (energy.length) {
    const sorted = [...energy].sort((a, b) => b.rms - a.rms);
    peak = sorted[0] || null;
  }

  // 切镜强度分布
  const scores = cuts.map(c => c.score).filter(x => typeof x === 'number');
  const avgScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 1000) / 1000 : null;

  return {
    ocrPer10s,
    densestScreen: densest ? { t: densest.t, lines: densest.count, texts: densest.texts.slice(0, 4) } : null,
    energyPeak: peak,
    avgCutScore: avgScore,
    hasBurnedInText: ocr.length > 0,
  };
}

/**
 * 人脸检测（确定性算法，替代让语言模型"看有没有人"）
 *
 * 为什么单独做：抽查发现语言模型判 on_camera 时，会把"满屏马斯克的照片"判成真人出镜，
 * 又会漏掉右下角圆形小窗里的博主。判断"画面里有没有脸"是算法问题，不该靠 prompt。
 *
 * 但它也测不出"这张脸是不是创作者本人" —— 那需要跨视频人脸比对。
 * 所以输出只给可测的量：有没有脸、脸占多大、出现在多少比例的帧里。
 */
export async function extractFaces(videoFile, outDir, log = () => {}, opts = {}) {
  const py = findPython();
  const ff = findFfmpeg();
  if (!py || !ff) return { ok: false, faces: null, reason: 'python_or_ffmpeg_missing' };
  if (!fs.existsSync(FACE_SCRIPT)) return { ok: false, faces: null, reason: 'script_missing' };
  if (!fs.existsSync(FACE_MODEL)) return { ok: false, faces: null, reason: 'model_missing' };

  const out = path.join(outDir, '_faces.json');
  const so = path.join(outDir, '_faces.out');
  const se = path.join(outDir, '_faces.err');
  const oFd = fs.openSync(so, 'w');
  const eFd = fs.openSync(se, 'w');
  const t0 = Date.now();
  let failed = null;
  try {
    execFileSync(py, [
      FACE_SCRIPT, '--video', videoFile, '--out', out,
      '--ffmpeg', ff, '--model', FACE_MODEL,
      '--samples', String(opts.samples || 12),
    ], { stdio: ['ignore', oFd, eFd], timeout: 5 * 60 * 1000 });
  } catch (e) { failed = e.message; }
  finally { fs.closeSync(oFd); fs.closeSync(eFd); }

  const ms = Date.now() - t0;
  if (!fs.existsSync(out)) {
    try { fs.unlinkSync(so); fs.unlinkSync(se); } catch { }
    return { ok: false, faces: null, reason: (failed || 'no_output').slice(0, 160), ms };
  }
  let faces = null;
  try { faces = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { }
  try { fs.unlinkSync(so); fs.unlinkSync(se); fs.unlinkSync(out); } catch { }

  if (!faces || faces.error) return { ok: false, faces: null, reason: faces?.error || 'bad_json', ms };
  log(`   人脸检测 ${ms}ms · 有脸帧 ${Math.round(faces.faceFrameRatio * 100)}% · 最大人脸 ${(faces.maxFaceRatio * 100).toFixed(1)}%`);
  return { ok: true, faces, ms };
}

/** 把画面文字压成一段给 LLM 看的上下文（去重 + 限长） */
export function ocrContext(features, maxChars = 800) {
  if (!features?.ocr?.length) return '';
  const seen = new Set();
  const lines = [];
  for (const o of features.ocr) {
    const t = String(o.text || '').trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    lines.push(`[${o.t}s] ${t}`);
    if (lines.join('\n').length > maxChars) break;
  }
  return lines.join('\n');
}
