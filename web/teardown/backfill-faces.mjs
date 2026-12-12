// 给人脸接入之前跑出来的 breakdown 补上人脸数据
//
// 用法：node backfill-faces.mjs --dir <批量输出目录>
//
// 只跑人脸检测（每条约 5 秒），不重跑 ASR / OCR / LLM。

import fs from 'node:fs';
import path from 'node:path';
import { extractFaces } from './visual.mjs';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const dir = flag('--dir');
if (!dir) { console.error('用法: node backfill-faces.mjs --dir <目录>'); process.exit(1); }

const mediaRoot = path.join(process.env.LOCALAPPDATA, 'social-hub', 'cache', 'media', 'douyin');
const folders = fs.readdirSync(dir).filter(d => fs.existsSync(path.join(dir, d, 'breakdown.json')));
console.log(`共 ${folders.length} 条\n`);

let done = 0, skipped = 0, failed = 0;
for (const [i, d] of folders.entries()) {
  const f = path.join(dir, d, 'breakdown.json');
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (b.faces) { skipped++; continue; }

  const videoId = d.replace(/^\d+-/, '');
  const videoPath = path.join(mediaRoot, videoId, 'video.mp4');
  if (!fs.existsSync(videoPath)) { console.log(`[${i + 1}] ${videoId} 视频不存在`); failed++; continue; }

  process.stdout.write(`[${i + 1}/${folders.length}] ${videoId} … `);
  const r = await extractFaces(videoPath, folderDir(dir, d), () => { }, { samples: 12 });
  if (!r.ok) { console.log(`❌ ${r.reason}`); failed++; continue; }

  b.faces = {
    hasFace: (r.faces.faceFrameRatio || 0) > 0,
    faceFrameRatio: r.faces.faceFrameRatio,
    maxFaceRatio: r.faces.maxFaceRatio,
    bigFaceFrameRatio: r.faces.bigFaceFrameRatio,
    frames: r.faces.frames,
  };
  fs.writeFileSync(f, JSON.stringify(b, null, 2), 'utf8');
  console.log(`✅ 有脸帧 ${Math.round((r.faces.faceFrameRatio || 0) * 100)}%`);
  done++;
}

function folderDir(root, name) { return path.join(root, name); }

console.log(`\n补录完成 ${done} 条，跳过 ${skipped} 条（已有），失败 ${failed} 条`);
