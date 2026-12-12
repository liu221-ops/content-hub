// 把数据目录搬到别的盘（解决 C 盘被缓存吃满）
//
// 用法：
//   node tools/move-data.mjs --to D:\social-hub-data --dry-run
//   node tools/move-data.mjs --to D:\social-hub-data --yes
//
// 做四件事：
//   1. 检查目标盘空间（至少要有当前体积 + 500MB 余量）
//   2. 复制整个数据目录（数据库、缓存视频、素材、配置、日志）
//   3. 校验关键文件都在
//   4. 写 hub-data-dir.txt 指针，之后 crawler 和我们自己的服务都会读它
// 原目录不自动删除，确认没问题后自己删。

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { dataRoot, POINTER_FILE } from '../server/datadir.mjs';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const to = flag('--to');
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

if (!to) {
  console.error('用法: node tools/move-data.mjs --to <目标目录> [--dry-run] [--yes]');
  process.exit(1);
}

const from = dataRoot();
const target = path.resolve(to);

function dirSize(dir) {
  let total = 0;
  let files = 0;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else { try { total += fs.statSync(p).size; files++; } catch { } }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { total, files };
}

if (!fs.existsSync(from)) {
  console.error('当前数据目录不存在:', from);
  process.exit(1);
}

const { total, files } = dirSize(from);
console.log('当前数据目录:', from);
console.log(`体积 ${(total / 1073741824).toFixed(2)} GB · ${files} 个文件`);
console.log('目标目录    :', target);

// 目标盘剩余空间
try {
  const drive = path.parse(target).root;
  const ps = `(Get-PSDrive -Name '${drive.replace('\\', '').replace(':', '')}').Free`;
  const freeRaw = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const free = Number(freeRaw);
  if (Number.isFinite(free) && free > 0) {
    console.log(`目标盘剩余 ${(free / 1073741824).toFixed(2)} GB`);
    if (free < total + 524288000) {
      console.error('目标盘空间不足（需要当前体积 + 500MB）');
      process.exit(1);
    }
  }
} catch {
  console.log('（没能读到目标盘剩余空间，跳过检查）');
}

if (dryRun) {
  console.log('\n[dry-run] 没有做任何修改。');
  process.exit(0);
}
if (!yes) {
  console.log('\n加 --yes 执行搬迁');
  process.exit(1);
}

if (fs.existsSync(target) && fs.readdirSync(target).length) {
  console.error('目标目录已存在且非空，先清空或换一个路径:', target);
  process.exit(1);
}

console.log('\n复制中…');
// 只在父目录不存在时才创建：直接对盘符根（D:\）做 mkdir 会 EPERM
const parent = path.dirname(target);
if (parent && parent !== target && !fs.existsSync(parent)) {
  fs.mkdirSync(parent, { recursive: true });
}
fs.cpSync(from, target, { recursive: true });

// 校验：数据库与配置文件必须在
const must = [
  path.join(target, 'data', 'social-hub.db'),
  path.join(target, 'config', 'access.json'),
];
let ok = true;
for (const m of must) {
  const exists = fs.existsSync(m);
  console.log(`  ${exists ? '✓' : '✗'} ${path.relative(target, m)}`);
  if (!exists) ok = false;
}
const after = dirSize(target);
console.log(`复制后 ${(after.total / 1073741824).toFixed(2)} GB · ${after.files} 个文件`);
if (!ok || after.files < files) {
  console.error('复制校验失败，未写指针。原目录仍在，可以重试。');
  process.exit(1);
}

fs.writeFileSync(POINTER_FILE, target + '\n', 'utf8');
console.log('\n已写入指针:', POINTER_FILE);
console.log('内容:', target);
console.log('\n下一步：');
console.log('  1. 重启服务（npm run start:all）');
console.log('  2. 确认页面数据正常后，手动删除旧目录：', from);
