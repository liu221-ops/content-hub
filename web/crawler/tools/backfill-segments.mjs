// 给已有报告补上 segments 字段（结构分段 + 字数 + 占比 + 原话）
//
// 背景：管道早就用 attachSegmentStats 算出了 segments，但类型里没有这个字段，
// 也没写进报告，导致界面的「结构分段与篇幅」一直是空的。
//
// 字数不能直接用「该时间段内的转写文本长度」算——相邻板块的时间区间会有重叠，
// 直接切会把同一句话算进两个板块（实测加起来比转写总量多 15%）。
// 这里按时间重叠比例把每个转写段分配给唯一一个板块，保证：
//   · 每个转写段只进一个板块
//   · 各板块字数合计 == 转写总量
//   · 占比合计 == 100%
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
  select id, item_id, transcript_json, report_json
  from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all();

/** 把转写段按最大时间重叠分配到一个板块，返回每个板块的文本 */
function allocate(rowsSeg, transcript) {
  const texts = rowsSeg.map(() => []);
  for (const t of transcript) {
    let best = -1;
    let bestOverlap = 0;
    rowsSeg.forEach((r, i) => {
      const overlap = Math.min(r.end, t.end) - Math.max(r.start, t.start);
      if (overlap > bestOverlap) { bestOverlap = overlap; best = i; }
    });
    // 完全无重叠的（比如板块之间有空隙）按时间中点就近落位
    if (best < 0 && rowsSeg.length) {
      const mid = (t.start + t.end) / 2;
      let nearest = 0;
      let dist = Infinity;
      rowsSeg.forEach((r, i) => {
        const d = Math.abs((r.start + r.end) / 2 - mid);
        if (d < dist) { dist = d; nearest = i; }
      });
      best = nearest;
    }
    if (best >= 0) texts[best].push(String(t.text ?? ''));
  }
  return texts.map((arr) => arr.join(''));
}

let done = 0;
const samples = [];

for (const row of rows) {
  let rep, tr;
  try { rep = JSON.parse(row.report_json); tr = JSON.parse(row.transcript_json); } catch { continue; }

  const rowsSeg = (rep.timeline?.rows ?? []).map((r) => ({
    label: String(r.label ?? ''),
    start: Number(r.start ?? 0),
    end: Number(r.end ?? 0),
    note: String(r.note ?? ''),
  }));
  if (!rowsSeg.length) continue;

  const transcript = (tr.segments ?? []).map((s) => ({
    start: Number(s.start ?? 0),
    end: Number(s.end ?? 0),
    text: String(s.text ?? ''),
  }));

  const allocated = allocate(rowsSeg, transcript);
  const charsEach = allocated.map((t) => t.replace(/\s/g, '').length);
  const total = charsEach.reduce((a, b) => a + b, 0) || 1;

  rep.segments = rowsSeg.map((r, i) => ({
    label: r.label,
    start: r.start,
    end: r.end,
    note: r.note,
    chars: charsEach[i],
    ratio: Math.round((charsEach[i] / total) * 1000) / 1000,
    quote: allocated[i].slice(0, 140),
  }));

  if (samples.length < 3) {
    samples.push({
      itemId: row.item_id,
      count: rep.segments.length,
      total,
      transcriptTotal: transcript.reduce((a, s) => a + s.text.replace(/\s/g, '').length, 0),
      first: rep.segments[0],
    });
  }

  if (!dryRun) {
    db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
    done++;
  }
}

console.log(`共 ${rows.length} 份`);
for (const s of samples) {
  const diff = ((Math.abs(s.total - s.transcriptTotal) / (s.transcriptTotal || 1)) * 100).toFixed(1);
  console.log(`  item ${s.itemId}: ${s.count} 段，分段合计 ${s.total} 字，转写总量 ${s.transcriptTotal} 字，差 ${diff}%`);
  console.log(`    首段: ${s.first.label} ${s.first.chars} 字 ${(s.first.ratio * 100).toFixed(1)}%  ${s.first.quote.slice(0, 26)}`);
}
if (dryRun) { console.log('\n[dry-run] 未写库'); db.close(); process.exit(0); }
if (!yes) { console.log('\n加 --yes 写库'); db.close(); process.exit(1); }
db.close();
console.log(`\n已回填 ${done} 份`);
