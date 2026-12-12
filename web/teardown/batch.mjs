// 批量拆解：扫一个目录下的 mp4，逐个跑 agent.mjs
//
// 用法：
//   node batch.mjs --dir <视频根目录> --out <输出根目录> [--limit N] [--only 关键词1,关键词2]
//
// 例：
//   node batch.mjs --dir "D:/.../cards" --out "D:/.../_batch" --limit 6

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = path.join(HERE, 'agent.mjs');

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };

const root = flag('--dir');
const outRoot = flag('--out');
const limit = Number(flag('--limit') || 0);
const only = (flag('--only') || '').split(',').map(s => s.trim()).filter(Boolean);

if (!root || !outRoot) {
  console.error('用法: node batch.mjs --dir <视频根目录> --out <输出根目录> [--limit N] [--only 关键词]');
  process.exit(1);
}

function findVideos(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findVideos(p, acc);
    else if (/\.(mp4|mov|m4v)$/i.test(e.name)) acc.push(p);
  }
  return acc;
}

let videos = findVideos(root);
if (only.length) videos = videos.filter(v => only.some(k => v.includes(k)));
videos.sort();
if (limit > 0) videos = videos.slice(0, limit);

if (!videos.length) { console.error('没找到视频'); process.exit(2); }

fs.mkdirSync(outRoot, { recursive: true });
console.log(`共 ${videos.length} 条视频\n`);

const results = [];
for (let i = 0; i < videos.length; i++) {
  const v = videos[i];
  const name = path.basename(path.dirname(v));
  const outDir = path.join(outRoot, `${String(i + 1).padStart(2, '0')}-${name}`);
  fs.mkdirSync(outDir, { recursive: true });

  const log = path.join(outDir, 'run.log');
  const fd = fs.openSync(log, 'w');
  const t0 = Date.now();
  let ok = false, err = '';
  process.stdout.write(`[${i + 1}/${videos.length}] ${name} … `);
  try {
    execFileSync(process.execPath, [AGENT, v, '--out', outDir], { stdio: ['ignore', fd, fd] });
    ok = fs.existsSync(path.join(outDir, 'breakdown.json'));
  } catch (e) {
    err = e.message;
  } finally {
    fs.closeSync(fd);
  }
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(ok ? `✅ ${sec}s` : `❌ ${sec}s`);
  results.push({ name, file: v, outDir, ok, sec, err });
}

console.log('\n=== 汇总 ===');
for (const r of results) {
  let brief = '';
  try {
    const b = JSON.parse(fs.readFileSync(path.join(r.outDir, 'breakdown.json'), 'utf8'));
    brief = `${b.video.durationSec}s · ${b.transcript.segments.length}句 · ${b.layers.L2_structure.blocks.length}块 · ${b.layers.L2_structure.blocks.map(x => x.slot || x.role).join('→')}`;
  } catch { brief = '（无结果）'; }
  console.log(`${r.ok ? '✅' : '❌'} ${r.name.padEnd(12)} ${brief}`);
}

const fail = results.filter(r => !r.ok);
if (fail.length) {
  console.log('\n失败详情：');
  fail.forEach(f => console.log(`  ${f.name}: ${f.err.slice(0, 200)}`));
}
console.log(`\n输出目录: ${outRoot}`);
