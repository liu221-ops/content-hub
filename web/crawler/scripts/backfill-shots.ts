// 回填段落级画面：给已有报告的每个板块补「这段该配什么画面」
//
// 用法（需先打包）：
//   node _bundle/backfill-shots.mjs --limit 5
//   node _bundle/backfill-shots.mjs --yes --limit 20

import { DatabaseSync } from 'node:sqlite';
import { paths } from '../server/src/config/paths';
import { writeSegmentShots, attachShots } from '../server/src/analysis/shots';
import type { AnalysisSegment, TimelineRow } from '@shared/types';

const argv = process.argv.slice(2);
const limitArg = argv.indexOf('--limit');
const limit = limitArg >= 0 ? Number(argv[limitArg + 1]) || 5 : 5;
const yes = argv.includes('--yes');

const db = new DatabaseSync(paths.db);
const rows = db.prepare(`
  select id, item_id, report_json from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all() as { id: number; item_id: number; report_json: string }[];

const todos = rows.filter((r) => {
  try {
    const rep = JSON.parse(r.report_json);
    const segs = rep.segments ?? [];
    return segs.length > 0 && segs.some((s: any) => !s.shot);
  } catch { return false; }
}).slice(0, limit);

console.log(`待回填 ${todos.length} 份`);

let done = 0;
for (const row of todos) {
  const rep = JSON.parse(row.report_json);
  const segments = rep.segments as AnalysisSegment[];
  const timelineRows = (rep.timeline?.rows ?? []) as TimelineRow[];

  let shots: { label: string; shot: string }[] = [];
  try {
    shots = await writeSegmentShots(row.item_id, segments, timelineRows);
  } catch (e) {
    console.log(`  item ${row.item_id} 失败：${e instanceof Error ? e.message : String(e)}`);
    continue;
  }
  if (!shots.length) { console.log(`  item ${row.item_id} 没拿到画面`); continue; }

  rep.segments = attachShots(segments, shots);
  const filled = rep.segments.filter((s: any) => s.shot).length;
  console.log(`  item ${String(row.item_id).padStart(3)}  ${filled}/${segments.length} 段有画面`);
  for (const s of rep.segments.slice(0, 2)) {
    console.log(`      ${s.label}：${String(s.shot ?? '').slice(0, 60)}`);
  }

  if (yes) {
    db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
    done++;
  }
}

db.close();
console.log(yes ? `\n已写回 ${done} 份` : '\n未写库（加 --yes 写回）');
