// 用新模型对整段真实视频做 ASR，验证能否返回真实分段时间戳
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { asrPath, dataRoot } from '../../server/datadir.mjs';

const cfg = JSON.parse(readFileSync(asrPath(), 'utf8')).cloud;
const work = 'D:\\UserData\\DeepSeekHarness\\workspace\\_probe';
fs.mkdirSync(work, { recursive: true });

const mediaRoot = path.join(dataRoot(), 'cache', 'media', 'douyin');
const videoId = '7566380547316927790';
const video = path.join(mediaRoot, videoId, 'video.mp4');
if (!fs.existsSync(video)) { console.error('视频不存在:', video); process.exit(1); }

const mp3 = path.join(work, 'full.mp3');
const ffmpeg = 'ffmpeg';
execFileSync(ffmpeg, ['-y', '-hide_banner', '-i', video, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', mp3], { stdio: 'ignore' });
const buf = fs.readFileSync(mp3);
const dur = 0; // 时长以 ASR 返回的 duration 为准，避免依赖 ffprobe
console.log(`视频 ${videoId} · 音频 ${(buf.length / 1024 / 1024).toFixed(2)} MB`);
console.log('模型:', cfg.model);

const form = new FormData();
form.append('file', new Blob([buf], { type: 'audio/mpeg' }), 'full.mp3');
form.append('model', cfg.model);
form.append('response_format', 'verbose_json');
form.append('language', 'zh');

const t0 = Date.now();
const r = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/audio/transcriptions', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + cfg.apiKey },
  body: form,
});
const text = await r.text();
console.log('HTTP', r.status, '耗时', ((Date.now() - t0) / 1000).toFixed(1) + 's');
if (!r.ok) { console.log(text.slice(0, 300)); process.exit(1); }

const j = JSON.parse(text);
const segs = j.segments ?? [];
console.log('返回段数:', segs.length, '| 时长字段:', j.duration ?? '无');
if (!segs.length) { console.log('❌ 没有分段，仍是纯文本'); process.exit(1); }

console.log('\n前 6 段：');
for (const s of segs.slice(0, 6)) {
  console.log(`  ${Number(s.start).toFixed(2)}–${Number(s.end).toFixed(2)}s  ${String(s.text).slice(0, 40)}`);
}

// 判断时间码真假：真实 ASR 会有停顿间隔，估算的时间码首尾严格相接
const gaps = segs.slice(1).map((s, i) => Number(s.start) - Number(segs[i].end)).filter((g) => g > 0.2);
const touching = segs.slice(1).filter((s, i) => Math.abs(Number(s.start) - Number(segs[i].end)) < 0.05).length;
console.log('\n间隔 >0.2s 的停顿:', gaps.length, '处', gaps.slice(0, 5).map((g) => g.toFixed(2)));
console.log('首尾严格相接的段:', touching, '/', segs.length - 1);
console.log('最后一段结束:', Number(segs.at(-1).end).toFixed(2), 's（ASR 报告时长', (j.duration ?? 0).toFixed(1), 's）');
