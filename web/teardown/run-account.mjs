// 并发版按账号批量拆解
//
// 用法：
//   node run-account.mjs --account 老麦 --out D:/.../_batch_laomai --concurrency 4
//   node run-account.mjs --list-accounts
//
// 会跳过已存在 breakdown.json 的条目，中断后可直接重跑续跑。

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = path.join(HERE, 'agent.mjs');

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const has = (n) => argv.includes(n);

const dbPath = path.join(process.env.LOCALAPPDATA, 'social-hub', 'data', 'social-hub.db');
const mediaRoot = path.join(process.env.LOCALAPPDATA, 'social-hub', 'cache', 'media', 'douyin');

if (!fs.existsSync(dbPath)) { console.error('找不到数据库:', dbPath); process.exit(1); }
const db = new DatabaseSync(dbPath, { readOnly: true });

if (has('--list-accounts')) {
  const rows = db.prepare(`
    select a.name, count(ci.id) total,
           sum(case when ci.cache_state='cached' then 1 else 0 end) downloaded
    from account a left join content_item ci on ci.account_id = a.id
    group by a.id order by a.id
  `).all();
  console.log('账号                  作品  已下载');
  rows.forEach(r => console.log(`  ${String(r.name).padEnd(16)} ${String(r.total).padStart(4)} ${String(r.downloaded).padStart(6)}`));
  db.close();
  process.exit(0);
}

const accountName = flag('--account');
const outRoot = flag('--out');
const limit = Number(flag('--limit') || 0);
const concurrency = Math.max(1, Number(flag('--concurrency') || 3));
if (!accountName || !outRoot) {
  console.error('用法: node run-account.mjs --account <账号名> --out <输出目录> [--limit N] [--concurrency 3]');
  process.exit(1);
}

const rows = db.prepare(`
  select ci.id, ci.platform_id, ci.title, ci.media_path
  from content_item ci join account a on a.id = ci.account_id
  where a.name like ? and ci.cache_state = 'cached'
  order by ci.id
`).all(`%${accountName}%`);
db.close();

if (!rows.length) { console.error(`账号「${accountName}」没有已下载的作品`); process.exit(2); }
const targets = limit > 0 ? rows.slice(0, limit) : rows;

fs.mkdirSync(outRoot, { recursive: true });

// 跳过已完成
const todo = [];
let skipped = 0;
for (const [i, row] of targets.entries()) {
  const outDir = path.join(outRoot, `${String(i + 1).padStart(2, '0')}-${row.platform_id}`);
  if (fs.existsSync(path.join(outDir, 'breakdown.json'))) { skipped++; continue; }
  const file = row.media_path && fs.existsSync(row.media_path)
    ? row.media_path
    : path.join(mediaRoot, row.platform_id, 'video.mp4');
  if (!fs.existsSync(file)) { console.log(`跳过 #${row.id}：视频文件不存在`); continue; }
  todo.push({ index: i + 1, row, file, outDir });
}

console.log(`账号「${accountName}」共 ${targets.length} 条`);
console.log(`已完成 ${skipped} 条，本次待跑 ${todo.length} 条，并发 ${concurrency}\n`);
if (!todo.length) { console.log('没有要跑的了'); process.exit(0); }

function runOne(task) {
  return new Promise((resolve) => {
    fs.mkdirSync(task.outDir, { recursive: true });
    const log = path.join(task.outDir, 'run.log');
    const fd = fs.openSync(log, 'w');
    const t0 = Date.now();
    const child = spawn(process.execPath, [AGENT, task.file, '--out', task.outDir], {
      stdio: ['ignore', fd, fd],
    });
    child.on('close', (code) => {
      fs.closeSync(fd);
      const ok = fs.existsSync(path.join(task.outDir, 'breakdown.json'));
      const sec = ((Date.now() - t0) / 1000).toFixed(0);
      console.log(`[${task.index}/${targets.length}] ${String(task.row.title || '').slice(0, 20)} … ${ok ? '✅' : '❌'} ${sec}s`);
      resolve({ ok });
    });
    child.on('error', (e) => {
      fs.closeSync(fd);
      console.log(`[${task.index}] 启动失败 ${e.message.slice(0, 50)}`);
      resolve({ ok: false });
    });
  });
}

// 简单并发池
let cursor = 0;
let okCount = 0;
const worker = async () => {
  while (cursor < todo.length) {
    const task = todo[cursor++];
    const r = await runOne(task);
    if (r.ok) okCount++;
  }
};
await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));

console.log(`\n完成 ${okCount}/${todo.length}`);
console.log(`输出: ${outRoot}`);
console.log(`下一步: node classify.mjs --dir "${outRoot}" --out <画像.json> --account "${accountName}"`);
