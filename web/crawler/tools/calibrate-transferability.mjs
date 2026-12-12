// 可迁移性校准：把绝对打分改成相对排序
//
// 问题：模型对每条单独打 0–100 分时，几乎都给 70–90 —— 41/42 落在 70–90。
// 绝对分数没有参照系，模型会保守地给中高分。
//
// 办法：一次把所有条目摆出来，让模型做相对排序并分四档。
// 人也是这么校准的：不问"这条几分"，而问"这条比那条更容易复用吗"。
//
// 用法：
//   node tools/calibrate-transferability.mjs --dry-run
//   node tools/calibrate-transferability.mjs --yes

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dbPath, llmPath } from '../../server/datadir.mjs';

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

const cfgJson = JSON.parse(fs.readFileSync(llmPath(), 'utf8'));
const ep = cfgJson.endpoints?.[0];
if (!ep?.baseUrl) { console.error('没有模型配置'); process.exit(1); }

const db = new DatabaseSync(dbPath());
const rows = db.prepare(`
  select id, item_id, report_json
  from analysis_report
  where id in (select max(id) from analysis_report group by item_id)
  order by item_id
`).all();

const items = [];
for (const row of rows) {
  let rep = {};
  try { rep = row.report_json ? JSON.parse(row.report_json) : {}; } catch { continue; }
  if (!rep.structure && !rep.summary) continue;
  items.push({
    rowId: row.id,
    itemId: row.item_id,
    summary: String(rep.summary ?? '').slice(0, 90),
    structure: String(rep.structure ?? '').slice(0, 90),
    current: rep.transferability?.score ?? null,
  });
}

console.log(`参与排序 ${items.length} 条`);

const system = `你是短视频结构分析师。下面是一批已拆解视频的结构摘要。
请判断每条的"结构可迁移性"：把它的组织方式换到别的选题，还能不能直接套用。
不要单独打绝对分，而是把全部条目做相对排序，分成四档：
  A = 最容易迁移（结构通用、条件宽松）
  B = 较易迁移
  C = 条件较苛刻
  D = 很难迁移（强依赖特定人物/事件/一手素材）
四档数量尽量均衡。只输出 JSON：
{"ranks":[{"id":1,"tier":"A","reason":"一句话依据"}]}`;

const user = items.map((x, i) => `${i + 1}. [${x.itemId}] ${x.summary} ｜ 结构：${x.structure}`).join('\n');

const r = await fetch(ep.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ep.apiKey },
  body: JSON.stringify({
    model: ep.model,
    temperature: 0.2,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  }),
  signal: AbortSignal.timeout(240000),
});
const text = await r.text();
if (!r.ok) { console.error('HTTP', r.status, text.slice(0, 200)); process.exit(1); }
const body = JSON.parse(text).choices?.[0]?.message?.content ?? '';

function extractJson(t) {
  const raw = String(t).trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(raw); } catch { /* next */ }
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '{') continue;
    let d = 0, s = false, e = false;
    for (let k = i; k < raw.length; k++) {
      const c = raw[k];
      if (e) { e = false; continue; }
      if (c === '\\') { e = true; continue; }
      if (c === '"') { s = !s; continue; }
      if (s) continue;
      if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { try { return JSON.parse(raw.slice(i, k + 1)); } catch { break; } } }
    }
  }
  return null;
}

const parsed = extractJson(body);
if (!parsed?.ranks) { console.error('解析失败:', body.slice(0, 300)); process.exit(1); }
console.log('模型返回条目数:', parsed.ranks.length);
console.log('前 3 条原始:', JSON.stringify(parsed.ranks.slice(0, 3)));

const TIER_SCORE = { A: 88, B: 72, C: 55, D: 35 };
const byIndex = new Map();
parsed.ranks.forEach((r2) => {
  const idx = Number(r2.id);
  if (idx >= 1 && idx <= items.length) byIndex.set(idx, r2);
});

const dist = {};
const plans = [];
for (let i = 0; i < items.length; i++) {
  const rank = byIndex.get(i + 1);
  if (!rank) continue;
  const tier = ['A', 'B', 'C', 'D'].includes(rank.tier) ? rank.tier : 'C';
  dist[tier] = (dist[tier] || 0) + 1;
  plans.push({
    rowId: items[i].rowId,
    itemId: items[i].itemId,
    from: items[i].current,
    tier,
    to: TIER_SCORE[tier],
    reason: String(rank.reason ?? '').slice(0, 120),
  });
}

console.log('分档结果:', JSON.stringify(dist));
console.log('\n示例（前 8 条）：');
plans.slice(0, 8).forEach((p) => console.log(`  item ${String(p.itemId).padStart(3)}  ${p.from} → ${p.to} (${p.tier})  ${p.reason}`));

if (dryRun) { console.log('\n[dry-run] 未写库'); db.close(); process.exit(0); }
if (!yes) { console.log('\n加 --yes 写库'); db.close(); process.exit(1); }

let n = 0;
for (const p of plans) {
  const row = rows.find((x) => x.id === p.rowId);
  let rep;
  try { rep = JSON.parse(row.report_json); } catch { continue; }
  const next = {
    ...rep,
    transferability: {
      ...(rep.transferability ?? {}),
      score: p.to,
      level: p.tier === 'A' ? '高' : p.tier === 'B' ? '中' : p.tier === 'C' ? '中' : '低',
      calibrated: true,
      tier: p.tier,
      calibrationNote: `相对排序校准：${p.tier} 档。${p.reason}`,
    },
  };
  db.prepare('update analysis_report set report_json = ? where id = ?').run(JSON.stringify(next), row.report_json ? row.id : row.id);
  n++;
}
db.close();
console.log(`\n已更新 ${n} 份`);
