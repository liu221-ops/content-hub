import { DatabaseSync } from 'node:sqlite';
import { dbPath } from '../server/datadir.mjs';

const db = new DatabaseSync(dbPath(), { readOnly: true });
const tables = db.prepare("select name from sqlite_master where type='table' order by name").all().map(r => r.name);

for (const t of ['llm_usage', 'analysis_run', 'analysis_report', 'artifact', 'setting']) {
  if (!tables.includes(t)) { console.log(`${t}: 不存在`); continue; }
  const cols = db.prepare(`pragma table_info(${t})`).all().map(c => c.name);
  const n = db.prepare(`select count(*) c from ${t}`).get().c;
  console.log(`${t}: ${n} 行`);
  console.log(`  列: ${cols.join(', ')}`);
}

// 报告里有没有"候选/待复核"这类状态
if (tables.includes('analysis_report')) {
  const st = db.prepare('select status, count(*) c from analysis_report group by status').all();
  console.log('报告状态分布:', st.map(r => `${r.status}=${r.c}`).join(', '));
  const lay = db.prepare('select layers, count(*) c from analysis_report group by layers').all();
  console.log('层级分布:', lay.map(r => `${r.layers}=${r.c}`).join(', '));
}
if (tables.includes('analysis_run')) {
  const st = db.prepare('select status, count(*) c from analysis_run group by status').all();
  console.log('分析运行状态:', st.map(r => `${r.status}=${r.c}`).join(', '));
}
db.close();
