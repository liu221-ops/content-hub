// 彻底删除一个账号及其全部数据（账号行 / 作品 / 快照 / 报告 / 缓存文件 / 素材）
//
// 用法：
//   node tools/purge-account.mjs --name Ksr桑 --dry-run
//   node tools/purge-account.mjs --name Ksr桑 --yes
//
// 为什么要自己删：crawler 的 deleteAccount 只删 account 表那一行，
// content_item 会变成孤儿（account_id 指向不存在的账号），
// 前端仍会列出来，只是账号名变空。

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataRoot, dbPath as resolveDbPath } from '../server/datadir.mjs';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const name = flag('--name');
const dryRun = argv.includes('--dry-run');
const confirmed = argv.includes('--yes');

if (!name) { console.error('用法: node tools/purge-account.mjs --name <账号名> [--dry-run] [--yes]'); process.exit(1); }

const base = dataRoot();
const dbPath = resolveDbPath();
const db = new DatabaseSync(dbPath);

const acc = db.prepare('select id, name from account where name like ?').all(`%${name}%`);
if (!acc.length) { console.log('没找到账号:', name); db.close(); process.exit(0); }
if (acc.length > 1) {
  console.log('匹配到多个账号，请写更精确的名字：');
  acc.forEach(a => console.log(`  #${a.id} ${a.name}`));
  db.close();
  process.exit(1);
}
const account = acc[0];
const items = db.prepare('select id, platform, platform_id, title, media_path from content_item where account_id = ?').all(account.id);

console.log(`账号 #${account.id} ${account.name}`);
console.log(`作品 ${items.length} 条`);

const itemIds = items.map(i => i.id);
const inClause = itemIds.length ? `(${itemIds.join(',')})` : '(NULL)';

const counts = {
  reports: itemIds.length ? db.prepare(`select count(*) c from analysis_report where item_id in ${inClause}`).get().c : 0,
  snapshots: itemIds.length ? db.prepare(`select count(*) c from item_detail_snapshot where item_id in ${inClause}`).get().c : 0,
  artifacts: itemIds.length ? db.prepare(`select count(*) c from artifact where item_id in ${inClause}`).get().c : 0,
  collectRuns: db.prepare('select count(*) c from collect_run where account_id = ?').get(account.id).c,
  analysisRuns: itemIds.length ? db.prepare(`select count(*) c from analysis_run where item_id in ${inClause}`).get().c : 0,
};
console.log('关联数据:', JSON.stringify(counts));

// 要删的磁盘文件
const files = [];
let bytes = 0;
for (const it of items) {
  if (it.media_path && fs.existsSync(it.media_path)) {
    const sz = fs.statSync(it.media_path).size;
    files.push(it.media_path); bytes += sz;
  }
  const artDir = path.join(base, 'social-hub', 'artifacts', it.platform, it.platform_id);
  if (fs.existsSync(artDir)) {
    for (const f of fs.readdirSync(artDir)) {
      const p = path.join(artDir, f);
      if (fs.statSync(p).isFile()) { files.push(p); bytes += fs.statSync(p).size; }
    }
  }
}
console.log(`磁盘文件 ${files.length} 个，共 ${(bytes / 1073741824).toFixed(2)} GB`);

if (dryRun) {
  console.log('\n[dry-run] 没有做任何修改。确认后加 --yes 执行。');
  db.close();
  process.exit(0);
}
if (!confirmed) {
  console.log('\n请加 --yes 确认删除');
  db.close();
  process.exit(1);
}

db.exec('BEGIN');
try {
  if (itemIds.length) {
    db.prepare(`delete from analysis_report where item_id in ${inClause}`).run();
    db.prepare(`delete from analysis_run where item_id in ${inClause}`).run();
    db.prepare(`delete from item_detail_snapshot where item_id in ${inClause}`).run();
    db.prepare(`delete from artifact where item_id in ${inClause}`).run();
    db.prepare(`delete from content_item where id in ${inClause}`).run();
  }
  db.prepare('delete from collect_run where account_id = ?').run(account.id);
  db.prepare('delete from account where id = ?').run(account.id);
  db.exec('COMMIT');
  console.log('\n数据库已清理');
} catch (e) {
  db.exec('ROLLBACK');
  console.error('数据库清理失败，已回滚:', e.message);
  db.close();
  process.exit(1);
}

let removed = 0;
for (const f of files) {
  try { fs.unlinkSync(f); removed++; } catch { /* 占用或已删 */ }
}
console.log(`磁盘文件已删除 ${removed}/${files.length}`);

// 清空后顺手回收空目录
for (const it of items) {
  const artDir = path.join(base, 'social-hub', 'artifacts', it.platform, it.platform_id);
  try { if (fs.existsSync(artDir) && !fs.readdirSync(artDir).length) fs.rmdirSync(artDir); } catch { }
  const mediaDir = path.join(base, 'social-hub', 'cache', 'media', it.platform, it.platform_id);
  try { if (fs.existsSync(mediaDir) && !fs.readdirSync(mediaDir).length) fs.rmdirSync(mediaDir); } catch { }
}

db.close();
console.log('完成');
