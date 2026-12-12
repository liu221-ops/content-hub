// 回填画面类型归类：抽 3 帧交给视觉模型分类
//
// 用法（需先打包）：
//   node _bundle/backfill-screentypes.mjs --limit 3
//   node _bundle/backfill-screentypes.mjs --yes --limit 20

import { DatabaseSync } from 'node:sqlite';
import { paths } from '../server/src/config/paths';
import { classifyScreenTypes } from '../server/src/analysis/screentypes';

const argv = process.argv.slice(2);
const limitArg = argv.indexOf('--limit');
const limit = limitArg >= 0 ? Number(argv[limitArg + 1]) || 3 : 3;
const yes = argv.includes('--yes');

const db = new DatabaseSync(paths.db);
const rows = db.prepare(`
  select id, item_id, report_json from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all() as { id: number; item_id: number; report_json: string }[];

const todos = rows.filter((r) => {
  try { return !JSON.parse(r.report_json).screenTypes; } catch { return false; }
}).slice(0, limit);

console.log(`待回填 ${todos.length} 份`);

let done = 0;
for (const row of todos) {
  let result = null;
  try {
    result = await classifyScreenTypes(row.item_id);
  } catch (e) {
    console.log(`  item ${row.item_id} 失败：${e instanceof Error ? e.message : String(e)}`);
    continue;
  }
  if (!result) { console.log(`  item ${row.item_id} 没拿到结果（抽帧或模型失败）`); continue; }

  console.log(`  item ${String(row.item_id).padStart(3)}  主导 ${result.dominant}  ${result.distribution.map((d) => `${d.type}${Math.round(d.share * 100)}%`).join(' / ')}`);
  for (const s of result.samples) console.log(`      ${s.timeSec}s ${s.type}：${s.note}`);

  if (yes) {
    const rep = JSON.parse(row.report_json);
    rep.screenTypes = result;
    db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
    done++;
  }
}

db.close();
console.log(yes ? `\n已写回 ${done} 份` : '\n未写库（加 --yes 写回）');
