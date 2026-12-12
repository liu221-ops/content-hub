// 用词法规则重算已有报告的商单结论（不调模型）
//
// 用法：
//   node tools/recalibrate-commercial.mjs --dry-run
//   node tools/recalibrate-commercial.mjs --yes
//
// 只改 report_json.commercial，其它字段一律不动。
// 规则改写的理由会写进 reason，可以逐条核对。

import { DatabaseSync } from 'node:sqlite';
import { dbPath } from '../../server/datadir.mjs';
import { applyCommercialRules, promoSignals } from '../_tsout/commercial-rules.js';

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

const db = new DatabaseSync(dbPath());
const rows = db.prepare(`
  select id, item_id, transcript_json, report_json
  from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all();

console.log(`共 ${rows.length} 份报告`);

const before = {};
const after = {};
let changed = 0;
const plans = [];

for (const row of rows) {
  let tr, rep;
  try { tr = JSON.parse(row.transcript_json); } catch { continue; }
  try { rep = row.report_json ? JSON.parse(row.report_json) : {}; } catch { continue; }

  const oldVerdict = rep.commercial?.verdict ?? '未产出';
  before[oldVerdict] = (before[oldVerdict] || 0) + 1;

  const signals = promoSignals(tr.segments ?? []);
  const next = applyCommercialRules(rep.commercial ?? null, signals);
  const nextVerdict = next?.verdict ?? '未产出';
  after[nextVerdict] = (after[nextVerdict] || 0) + 1;

  if (next && next.verdict !== rep.commercial?.verdict) {
    changed++;
    plans.push({ id: row.id, itemId: row.item_id, from: oldVerdict, to: next.verdict, promo: signals.total, words: signals.words.slice(0, 4), reason: next.reason });
  }
}

console.log('改前分布:', JSON.stringify(before));
console.log('改后分布:', JSON.stringify(after));
console.log(`\n会被改写 ${changed} 份：`);
for (const p of plans.slice(0, 10)) {
  console.log(`  item ${String(p.itemId).padStart(3)}  ${p.from} → ${p.to}   推广词 ${p.promo} ${JSON.stringify(p.words)}`);
}
if (plans.length > 10) console.log(`  … 还有 ${plans.length - 10} 份`);

if (dryRun) { console.log('\n[dry-run] 未写库'); db.close(); process.exit(0); }
if (!yes) { console.log('\n加 --yes 写库'); db.close(); process.exit(1); }

let n = 0;
for (const row of rows) {
  let tr, rep;
  try { tr = JSON.parse(row.transcript_json); } catch { continue; }
  try { rep = row.report_json ? JSON.parse(row.report_json) : {}; } catch { continue; }
  const signals = promoSignals(tr.segments ?? []);
  const next = applyCommercialRules(rep.commercial ?? null, signals);
  if (!next) continue;
  if (next.verdict === rep.commercial?.verdict) continue;
  const nextReport = { ...rep, commercial: next };
  db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(nextReport), row.id);
  n++;
}
db.close();
console.log(`\n已更新 ${n} 份`);
