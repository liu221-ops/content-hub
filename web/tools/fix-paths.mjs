// 数据目录搬迁后，修正数据库里存的绝对路径
//
// 用法：
//   node tools/fix-paths.mjs --from "C:\Users\Lenovo\AppData\Local\social-hub" --dry-run
//   node tools/fix-paths.mjs --from "C:\..." --yes
//
// 为什么需要：content_item.media_path 和 artifact.path 存的是绝对路径。
// 目录搬到别的盘之后，文件在新位置，路径还指向老的，于是
// 播放 / 封面 / 前10秒 全部 404（数据库本身是好的）。
//
// 只改以 --from 开头的路径，别的一律不动；改之前会统计条数。
// 默认目标目录取当前解析到的 dataRoot()。

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataRoot, dbPath as resolveDbPath } from '../server/datadir.mjs';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const from = flag('--from');
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

if (!from) {
  console.error('用法: node tools/fix-paths.mjs --from <旧数据目录> [--dry-run] [--yes]');
  process.exit(1);
}

const oldRoot = path.resolve(from);
const newRoot = dataRoot();
const dbFile = resolveDbPath();

if (oldRoot === newRoot) {
  console.log('旧目录和新目录相同，不需要修');
  process.exit(0);
}
if (!fs.existsSync(dbFile)) {
  console.error('找不到数据库:', dbFile);
  process.exit(1);
}

console.log('旧目录:', oldRoot);
console.log('新目录:', newRoot);
console.log('数据库:', dbFile);

const db = new DatabaseSync(dbFile);

// 收集所有含绝对路径的列
const targets = [
  { table: 'content_item', column: 'media_path' },
  { table: 'artifact', column: 'path' },
];

function normalize(p) {
  if (!p) return null;
  if (!p.toLowerCase().startsWith(oldRoot.toLowerCase())) return null;
  const rest = p.slice(oldRoot.length).replace(/^[\\/]+/, '');
  return path.join(newRoot, rest);
}

let total = 0;
const plans = [];
for (const t of targets) {
  let rows = [];
  try {
    rows = db.prepare(`select rowid as rid, ${t.column} as p from ${t.table} where ${t.column} is not null`).all();
  } catch (e) {
    console.log(`跳过 ${t.table}.${t.column}（${e.message}）`);
    continue;
  }
  const hits = rows.map((r) => ({ ...r, next: normalize(r.p) })).filter((r) => r.next);
  const exists = hits.filter((r) => fs.existsSync(r.next)).length;
  console.log(`${t.table}.${t.column}: ${hits.length}/${rows.length} 条指向旧目录，其中 ${exists} 条在新目录能找到文件`);
  hits.forEach((h) => plans.push({ ...t, rid: h.rid, from: h.p, to: h.next }));
  total += hits.length;
}

if (!total) { console.log('没有需要修的路径'); db.close(); process.exit(0); }
if (dryRun) {
  console.log('\n[dry-run] 示例：');
  plans.slice(0, 3).forEach((p) => console.log(`  ${p.table}.${p.rid}\n    ${p.from}\n -> ${p.to}`));
  console.log('没有做任何修改。');
  db.close();
  process.exit(0);
}
if (!yes) { console.log('\n加 --yes 执行'); db.close(); process.exit(1); }

db.exec('BEGIN');
try {
  for (const p of plans) {
    db.prepare(`update ${p.table} set ${p.column} = ? where rowid = ?`).run(p.to, p.rid);
  }
  db.exec('COMMIT');
  console.log(`\n已更新 ${plans.length} 条路径`);
} catch (e) {
  db.exec('ROLLBACK');
  console.error('更新失败，已回滚:', e.message);
  db.close();
  process.exit(1);
}
db.close();
