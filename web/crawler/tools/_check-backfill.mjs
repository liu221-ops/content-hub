import { DatabaseSync } from 'node:sqlite';
import { dbPath } from '../../server/datadir.mjs';

const db = new DatabaseSync(dbPath(), { readOnly: true });
const rows = db.prepare(`
  select item_id, segments_json, report_json from analysis_report
  where item_id in (47, 48) order by item_id
`).all();

for (const r of rows) {
  const segs = JSON.parse(r.segments_json);
  const rep = JSON.parse(r.report_json);
  console.log(`\nitem ${r.item_id}：${segs.length} 段`);
  for (const s of segs.slice(0, 3)) {
    console.log(`   ${String(s.label).padEnd(4)} ${s.chars} 字 ${(s.ratio * 100).toFixed(1)}%  ${String(s.quote).slice(0, 20)}`);
  }
  console.log(`   商单: ${rep.commercial?.verdict} 置信 ${rep.commercial?.confidence} 证据 ${rep.commercial?.evidence?.length ?? 0} 条`);
  console.log(`   ${(rep.commercial?.reason ?? '').slice(0, 70)}`);
  console.log(`   迁移: ${rep.transferability?.score} 分（${rep.transferability?.level}）理由 ${rep.transferability?.reasons?.length} 条件 ${rep.transferability?.requirements?.length}`);
  console.log(`   时间轴: ${rep.timeline?.rows?.length} 行 · 转写 ${rep.timeline?.signals?.transcript} 切点 ${rep.timeline?.signals?.cuts} OCR ${rep.timeline?.signals?.ocr} 能量 ${rep.timeline?.signals?.energy}`);
}
db.close();
