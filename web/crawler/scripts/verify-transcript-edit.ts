// 验证转写校订的落库逻辑（改一处 → 读回 → 改回原样）
import { DatabaseSync } from 'node:sqlite';
import { paths } from '../server/src/config/paths';
import { updateReportTranscript } from '../server/src/db/repo';

const db = new DatabaseSync(paths.db, { readOnly: true });
const row = db.prepare(`
  select id, item_id, transcript_json from analysis_report
  where item_id = 52 order by version desc limit 1
`).get() as { id: number; item_id: number; transcript_json: string } | undefined;
db.close();
if (!row) { console.log('没找到报告'); process.exit(1); }

const before = JSON.parse(row.transcript_json);
const original = before.segments[0].text;
console.log('报告', row.id, '| 首段原样:', original.slice(0, 40));

const marker = '（校订测试）' + original;
const r1 = updateReportTranscript(row.id, [{ index: 0, text: marker }]);
console.log('改一处 changed =', (r1 as any)?.changed, '| editedAt =', (r1 as any)?.transcript?.editedAt?.slice(0, 19));

const db2 = new DatabaseSync(paths.db, { readOnly: true });
const after = JSON.parse((db2.prepare('select transcript_json from analysis_report where id = ?').get(row.id) as any).transcript_json);
db2.close();
console.log('读回首段:', after.segments[0].text.slice(0, 44), '| 改对了:', after.segments[0].text === marker);
console.log('全文 text 已重建:', typeof after.text === 'string' && after.text.length > 0);

const r2 = updateReportTranscript(row.id, [{ index: 0, text: original }]);
console.log('改回原样 changed =', (r2 as any)?.changed);
const db3 = new DatabaseSync(paths.db, { readOnly: true });
const back = JSON.parse((db3.prepare('select transcript_json from analysis_report where id = ?').get(row.id) as any).transcript_json);
db3.close();
console.log('已还原:', back.segments[0].text === original);
