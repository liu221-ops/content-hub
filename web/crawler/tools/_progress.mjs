import { DatabaseSync } from 'node:sqlite';
import { dbPath } from '../../server/datadir.mjs';

const db = new DatabaseSync(dbPath(), { readOnly: true });
const total = db.prepare('select count(*) c from analysis_report').get().c;
const withC = db.prepare("select count(*) c from analysis_report where json_extract(report_json, '$.commercial') is not null").get().c;
const withT = db.prepare("select count(*) c from analysis_report where json_extract(report_json, '$.transferability') is not null").get().c;
const withTL = db.prepare("select count(*) c from analysis_report where json_extract(report_json, '$.timeline') is not null").get().c;
console.log(`总报告 ${total} | 有商单 ${withC} | 有迁移 ${withT} | 有时间轴 ${withTL}`);

const rows = db.prepare(`
  select item_id,
         json_extract(report_json, '$.commercial.verdict') v,
         json_extract(report_json, '$.transferability.score') s
  from analysis_report
  where json_extract(report_json, '$.commercial') is not null
  order by item_id desc limit 8
`).all();
rows.forEach((r) => console.log(`  item ${r.item_id}: 商单 ${r.v} · 迁移 ${r.s}`));
db.close();
