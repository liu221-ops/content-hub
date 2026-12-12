// 回填「执行自检」：对已有报告，用篇幅最大的一块做换题试写 + 独立复查
//
// 用法（需先打包）：
//   node _bundle/backfill-selftest.mjs --limit 5
//   node _bundle/backfill-selftest.mjs --yes --limit 10

import { DatabaseSync } from 'node:sqlite';
import { paths } from '../server/src/config/paths';
import { selfTestCheck } from '../server/src/analysis/validation';
import type { AnalysisSegment } from '@shared/types';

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
    const items = rep.validation?.items ?? [];
    return (rep.segments ?? []).length > 0 && !items.some((x: any) => String(x.id).startsWith('selftest'));
  } catch { return false; }
}).slice(0, limit);

console.log(`待回填 ${todos.length} 份`);

let done = 0;
for (const row of todos) {
  const rep = JSON.parse(row.report_json);
  const segments = rep.segments as AnalysisSegment[];
  const biggest = [...segments].sort((a, b) => (b.chars ?? 0) - (a.chars ?? 0))[0];
  if (!biggest) continue;

  let entry;
  try {
    entry = await selfTestCheck(row.item_id, biggest);
  } catch (e) {
    entry = { id: 'selftest.failed', group: '执行自检', status: 'skip', detail: `调用失败：${e instanceof Error ? e.message : String(e)}`, evidence: [] };
  }

  rep.validation = rep.validation ?? { checkedAt: new Date().toISOString(), items: [], summary: { pass: 0, warn: 0, fail: 0, skip: 0 }, method: { rules: [], model: [] } };
  rep.validation.items = [...rep.validation.items.filter((x: any) => !String(x.id).startsWith('selftest')), entry];
  const items = rep.validation.items;
  rep.validation.summary = {
    pass: items.filter((x: any) => x.status === 'pass').length,
    warn: items.filter((x: any) => x.status === 'warn').length,
    fail: items.filter((x: any) => x.status === 'fail').length,
    skip: items.filter((x: any) => x.status === 'skip').length,
  };

  console.log(`  item ${String(row.item_id).padStart(3)}  [${entry.status}] ${biggest.label}：${String(entry.detail).slice(0, 80)}`);
  if (entry.evidence?.length) console.log(`      试写：${String(entry.evidence[1] ?? '').slice(0, 70)}`);

  if (yes) {
    db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
    done++;
  }
}

db.close();
console.log(yes ? `\n已写回 ${done} 份` : '\n未写库（加 --yes 写回）');
