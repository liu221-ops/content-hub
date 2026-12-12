// 给已有报告补上 segments 字段（结构分段 + 字数 + 占比 + 原话）
//
// 背景：管道早就用 attachSegmentStats 算出了 segments，但类型里没有这个字段，
// 也没写进报告，导致界面的「结构分段与篇幅」一直是空的。
// 这里从已有的 timeline.rows 反推回来——label / start / end / note / text 都在，
// 字数按正文计数，占比按全片字数算，原话取该段开头。
//
// 用法：
//   node tools/backfill-segments.mjs --dry-run
//   node tools/backfill-segments.mjs --yes

import { DatabaseSync } from 'node:sqlite';
import { dbPath } from '../../server/datadir.mjs';

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

const db = new DatabaseSync(dbPath());
const rows = db.prepare(`
  select id, item_id, report_json
  from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all();

let need = 0;
let done = 0;
const samples = [];

for (const row of rows) {
  let rep;
  try { rep = JSON.parse(row.report_json); } catch { continue; }
  if (Array.isArray(rep.segments) && rep.segments.length) continue;

  const timelineRows = rep.timeline?.rows ?? [];
  if (!timelineRows.length) continue;
  need++;

  const withChars = timelineRows.map((r) => {
    const text = String(r.text ?? '');
    return { r, chars: text.replace(/\s/g, '').length };
  });
  const total = withChars.reduce((a, b) => a + b.chars, 0) || 1;

  const segments = withChars.map(({ r, chars }) => ({
    label: String(r.label ?? ''),
    start: Number(r.start ?? 0),
    end: Number(r.end ?? 0),
    note: String(r.note ?? ''),
    chars,
    ratio: Math.round((chars / total) * 1000) / 1000,
    quote: String(r.text ?? '').slice(0, 80),
  }));

  if (samples.length < 3) {
    samples.push({ itemId: row.item_id, count: segments.length, first: segments[0], total });
  }

  if (dryRun) continue;
  rep.segments = segments;
  db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
  done++;
}

console.log(`共 ${rows.length} 份，缺 segments 且可回填的 ${need} 份`);
for (const s of samples) {
  console.log(`  item ${s.itemId}: ${s.count} 段，总字数 ${s.total}`);
  console.log(`    首段: ${s.first.label} ${s.first.chars} 字 ${(s.first.ratio * 100).toFixed(1)}%  ${s.first.quote.slice(0, 30)}`);
}
if (dryRun) { console.log('\n[dry-run] 未写库'); db.close(); process.exit(0); }
if (!yes) { console.log('\n加 --yes 写库'); db.close(); process.exit(1); }
db.close();
console.log(`\n已回填 ${done} 份`);
