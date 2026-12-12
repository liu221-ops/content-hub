// 回填逐层校验记录
//
// 规则项（素材/归位/合并）确定性计算，很快；
// 判断项（删改/换题/原文对应/改写比较）每份报告一次模型调用，42 份要跑一会儿。
//
// 用法（需先打包，见 tools/build-scripts.mjs 或 README）：
//   node _bundle/backfill-validation.mjs --limit 3
//   node _bundle/backfill-validation.mjs --yes
//   node _bundle/backfill-validation.mjs --item 52 --yes

import { DatabaseSync } from 'node:sqlite';
import { paths } from '../server/src/config/paths';
import { ruleChecks, modelChecks, summarize } from '../server/src/analysis/validation';
import type { AnalysisSegment, TranscriptSegment } from '@shared/types';

const argv = process.argv.slice(2);
const limitArg = argv.indexOf('--limit');
const limit = limitArg >= 0 ? Number(argv[limitArg + 1]) || 5 : Infinity;
const itemArg = argv.indexOf('--item');
const onlyItem = itemArg >= 0 ? Number(argv[itemArg + 1]) : null;
const yes = argv.includes('--yes');

const db = new DatabaseSync(paths.db);
const rows = db.prepare(`
  select id, item_id, transcript_json, report_json
  from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all() as { id: number; item_id: number; transcript_json: string; report_json: string }[];

const todos = rows
  .filter((r) => (onlyItem ? r.item_id === onlyItem : true))
  .filter((r) => {
    try {
      const rep = JSON.parse(r.report_json);
      return !rep.validation; // 已经有校验记录的跳过
    } catch { return false; }
  })
  .slice(0, limit === Infinity ? undefined : limit);

console.log(`候选 ${todos.length} 份${onlyItem ? `（只做 item ${onlyItem}）` : ''}`);

let done = 0;
for (const row of todos) {
  let rep: Record<string, any>;
  let tr: { segments?: TranscriptSegment[] };
  try {
    rep = JSON.parse(row.report_json);
    tr = JSON.parse(row.transcript_json);
  } catch { continue; }

  const segments = (rep.segments ?? []) as AnalysisSegment[];
  if (!segments.length) { console.log(`  item ${row.item_id} 没有 segments，跳过`); continue; }

  const durationSec = Number(rep.timeline?.durationSec ?? 0);
  const rules = ruleChecks(tr.segments ?? [], segments, durationSec);

  let model: any[] = [];
  try {
    model = await modelChecks(row.item_id, String(rep.structure ?? ''), String(rep.summary ?? ''), segments);
  } catch (e) {
    model = [{ id: 'model.failed', group: '删改检查', status: 'skip', detail: `调用失败：${e instanceof Error ? e.message : String(e)}`, evidence: [] }];
  }

  const items = [...rules, ...model];
  const validation = {
    checkedAt: new Date().toISOString(),
    items,
    summary: summarize(items as any),
    method: {
      rules: rules.map((x) => x.id),
      model: model.filter((x: any) => x.id !== 'model.failed').map((x: any) => x.id),
    },
  };

  const s = validation.summary;
  console.log(`  item ${String(row.item_id).padStart(3)}  通过 ${s.pass} / 提醒 ${s.warn} / 不成立 ${s.fail} / 跳过 ${s.skip}`);
  for (const it of items.filter((x: any) => x.status !== 'pass').slice(0, 3)) {
    console.log(`      [${it.status}] ${it.group}：${String(it.detail).slice(0, 70)}`);
  }

  if (yes) {
    rep.validation = validation;
    db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(rep), row.id);
    done++;
  }
}

db.close();
console.log(yes ? `\n已写回 ${done} 份` : '\n未写库（加 --yes 写回）');
