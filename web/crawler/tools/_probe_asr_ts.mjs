// 探测云 ASR 是否支持返回带时间戳的分段
import fs from 'node:fs';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { asrPath, dataRoot } from '../../server/datadir.mjs';

const cfg = JSON.parse(readFileSync(asrPath(), 'utf8'));
const cloud = cfg.cloud;
console.log('ASR 端点:', cloud.baseUrl, '| 模型:', cloud.model);

// 找一段已缓存的音频或视频，抽 15 秒音频用于探测
const mediaRoot = path.join(dataRoot(), 'cache', 'media', 'douyin');
const dirs = fs.existsSync(mediaRoot) ? fs.readdirSync(mediaRoot).slice(0, 40) : [];
let video = null;
for (const d of dirs) {
  const p = path.join(mediaRoot, d, 'video.mp4');
  if (fs.existsSync(p)) { video = p; break; }
}
if (!video) { console.error('没有可用的视频'); process.exit(1); }
console.log('样本视频:', video);

const { execFileSync } = await import('node:child_process');
const ffmpeg = 'ffmpeg';
const out = 'D:\\UserData\\DeepSeekHarness\\workspace\\_probe\\probe_asr.mp3';
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(ffmpeg, ['-y', '-hide_banner', '-i', video, '-t', '15', '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', out], { stdio: 'ignore' });
const buf = fs.readFileSync(out);
console.log('音频大小:', (buf.length / 1024).toFixed(0), 'KB');

async function tryFormat(format, extra = {}) {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/mpeg' }), 'probe.mp3');
  form.append('model', cloud.model);
  form.append('response_format', format);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);

  const r = await fetch(cloud.baseUrl.replace(/\/+$/, '') + '/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cloud.apiKey },
    body: form,
  });
  const text = await r.text();
  console.log(`\n--- response_format=${format} ${JSON.stringify(extra)} → ${r.status} ---`);
  console.log(text.slice(0, 600));
  return { status: r.status, text };
}

async function tryModel(model, format, extra = {}) {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/mpeg' }), 'probe.mp3');
  form.append('model', model);
  form.append('response_format', format);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);

  const r = await fetch(cloud.baseUrl.replace(/\/+$/, '') + '/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cloud.apiKey },
    body: form,
  });
  const text = await r.text();
  const hasSeg = /segments|words|timestamp/i.test(text);
  console.log(`\n--- ${model} / ${format} ${JSON.stringify(extra)} → ${r.status} ${hasSeg ? '★含分量' : ''} ---`);
  console.log(text.slice(0, 420));
  return hasSeg;
}

const models = [
  'Qwen/Qwen3-ASR-1.7B',
  'XingChenAGI/XingChenASR-V3.2-Ultra',
  'XingChenAGI/XingChenASR-Diarize-V3.0',
  'XingChenAGI/Xing-Audio4.0-ASR-Preview',
];

for (const m of models) {
  await tryModel(m, 'json');
  await tryModel(m, 'verbose_json', { 'timestamp_granularities[]': 'segment' });
}
