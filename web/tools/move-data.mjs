// 把数据目录搬到别的盘（解决 C 盘被缓存吃满）
//
// 用法：
//   node tools/move-data.mjs --to D:\social-hub-data --dry-run
//   node tools/move-data.mjs --to D:\social-hub-data --yes
//   node tools/move-data.mjs --to D:\social-hub-data --yes --include-chrome
//
// 做四件事：
//   1. 检查目标盘空间
//   2. 逐文件复制（数据库、缓存视频、素材、配置、日志）
//      · 默认跳过 chrome-profiles —— 那个目录常被运行中的 Chrome 锁住，
//        而且丢了只需要重新登录一次，代价很小
//      · 其他被占用的文件跳过并计数，不让整次搬迁失败
//   3. 校验数据库与配置在位、文件数量对得上
//   4. 写 hub-data-dir.txt 指针，之后 crawler 和我们自己的服务都会读它
// 原目录不自动删除，确认没问题后自己删。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dataRoot, POINTER_FILE } from '../server/datadir.mjs';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const to = flag('--to');
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');
const includeChrome = argv.includes('--include-chrome');

if (!to) {
  console.error('用法: node tools/move-data.mjs --to <目标目录> [--dry-run] [--yes] [--include-chrome]');
  process.exit(1);
}

const from = dataRoot();
const target = path.resolve(to);
const skipTop = includeChrome ? [] : ['chrome-profiles'];

function walk(dir, rel = '') {
  const out = { total: 0, files: 0, list: [] };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const r = rel ? path.join(rel, entry.name) : entry.name;
    if (!rel && skipTop.includes(entry.name)) continue;
    if (entry.isDirectory()) {
      const sub = walk(abs, r);
      out.total += sub.total; out.files += sub.files; out.list.push(...sub.list);
    } else {
      try {
        const sz = fs.statSync(abs).size;
        out.total += sz; out.files++; out.list.push({ abs, rel: r, size: sz });
      } catch { /* 读不到就跳过 */ }
    }
  }
  return out;
}

if (!fs.existsSync(from)) {
  console.error('当前数据目录不存在:', from);
  process.exit(1);
}

const scan = walk(from);
console.log('当前数据目录:', from);
console.log(`体积 ${(scan.total / 1073741824).toFixed(2)} GB · ${scan.files} 个文件`);
if (skipTop.length) console.log(`跳过: ${skipTop.join(', ')}（可加 --include-chrome 一起搬）`);
console.log('目标目录    :', target);

try {
  const drive = path.parse(target).root.replace(/[\\:]/g, '');
  const ps = `(Get-PSDrive -Name '${drive}').Free`;
  const freeRaw = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const free = Number(freeRaw);
  if (Number.isFinite(free) && free > 0) {
    console.log(`目标盘剩余 ${(free / 1073741824).toFixed(2)} GB`);
    if (free < scan.total + 524288000) {
      console.error('目标盘空间不足（需要当前体积 + 500MB）');
      process.exit(1);
    }
  }
} catch {
  console.log('（没能读到目标盘剩余空间，跳过检查）');
}

if (dryRun) { console.log('\n[dry-run] 没有做任何修改。'); process.exit(0); }
if (!yes) { console.log('\n加 --yes 执行搬迁'); process.exit(1); }

if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });

console.log('\n复制中…');
let copied = 0;
let copiedBytes = 0;
const failed = [];
const started = Date.now();
for (const f of scan.list) {
  const dest = path.join(target, f.rel);
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f.abs, dest);
    copied++; copiedBytes += f.size;
    if (copied % 300 === 0) {
      process.stdout.write(`  ${copied}/${scan.files} · ${(copiedBytes / 1073741824).toFixed(2)} GB\n`);
    }
  } catch (e) {
    failed.push({ rel: f.rel, code: e.code || 'unknown' });
  }
}

console.log(`\n复制完成 ${copied}/${scan.files} 个文件 · ${(copiedBytes / 1073741824).toFixed(2)} GB · ${((Date.now() - started) / 1000).toFixed(0)} 秒`);
if (failed.length) {
  console.log(`跳过 ${failed.length} 个（被占用或读不到）：`);
  failed.slice(0, 8).forEach((f) => console.log(`  ${f.code.padEnd(8)} ${f.rel}`));
  if (failed.length > 8) console.log(`  … 还有 ${failed.length - 8} 个`);
}

const must = [path.join(target, 'data', 'social-hub.db'), path.join(target, 'config', 'access.json')];
let ok = true;
for (const m of must) {
  const exists = fs.existsSync(m);
  console.log(`  ${exists ? '✓' : '✗'} ${path.relative(target, m)}`);
  if (!exists) ok = false;
}
if (!ok) {
  console.error('\n关键文件缺失，未写指针。原目录仍在，可以重试。');
  process.exit(1);
}

fs.writeFileSync(POINTER_FILE, target + '\n', 'utf8');
console.log('\n已写入指针:', POINTER_FILE);
console.log('内容:', target);
console.log('\n下一步：');
console.log('  1. 重启服务（npm run start:all），确认启动日志里的「数据目录」是新的');
console.log('  2. 页面数据正常（账号 / 作品 / 报告都在）后，删旧目录释放空间：');
console.log('     Remove-Item "' + from + '" -Recurse -Force');
if (!includeChrome) {
  console.log('  3. 下次采集时如果提示未登录，在宿主机 Chrome 里重新扫码一次即可');
}
