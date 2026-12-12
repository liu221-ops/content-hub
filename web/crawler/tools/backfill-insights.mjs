// 回填历史报告：补上 字数占比 / 原文引用 / 时间轴对齐 / 商单判定 / 可迁移性
//
// 用法：
//   node tools/backfill-insights.mjs --limit 3 --dry-run
//   node tools/backfill-insights.mjs --limit 3 --yes
//   node tools/backfill-insights.mjs --yes            # 全部
//
// 为什么需要：这几项是后加的，之前生成的 44 份报告里没有。
// 本脚本对已有报告重新计算（字数是确定性计算，不调模型），
// 并在缺少商单/可迁移性时调用一次模型补齐，然后写回数据库。
// 已有的其它字段一律不动。

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dbPath, llmPath } from '../../server/datadir.mjs';
import { attachSegmentStats, buildTimeline } from '../_tsout/timeline.js';
import { normalizeReport } from '../_tsout/normalize.js';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const limit = Number(flag('--limit') || 0);
const dryRun = argv.includes('--dry-run');
const yes = argv.includes('--yes');

const SYSTEM = `你是短视频拆解顾问。输入是一条视频的字幕、功能分段和客观数据。
请输出可复用的创作洞察，遵守：
1. 只依据给定材料，材料没有的信息不得编造；
2. 结论要具体到可执行的手法；
3. 拿不准的地方写进 risks。
另外要做两项判断：
A. 商单判定 commercial：他是否在给某个品牌/产品做付费推广。
   - 「无」= 正常的测评、资讯、科普、使用体验。提到品牌、参加发布会、夸产品都属于这一类，不是商单；
   - 「疑似」= 出现明确的推广信号，至少满足一条：口播直接推销并引导购买、给出优惠码/折扣码、
     出现"赞助/合作/广告/官方邀请"等表述、通篇只讲一个品牌且没有负面或对比、明显以带货为目的；
   - 「待确认」= 材料不足以判断（例如只有字幕没有画面，或字幕里听不出推广意图）；
   - 注意：科技测评博主经常深度讲某个品牌，这本身不是商单，不要因为品牌曝光多就判「疑似」；
   - evidence 必须引用材料里的具体内容，没有证据就留空数组；
   - confidence 是 0–1 的自评。
B. 可迁移性 transferability：这条视频的结构与手法换到别的选题还能不能用。
   - score 用这四档参照：
     · 20 以下：完全依赖特定人物或特定事件，离开就没法用；
     · 20–49：结构松散或高度依赖一手素材，迁移价值低；
     · 50–74：结构清晰但要满足比较苛刻的素材条件；
     · 75 以上：结构明确、条件宽松，换选题照样能套。
   - 不要一律给高分，拿不准就给中间档；
   - reasons 说明为什么；requirements 列复用前必须满足的条件。
只输出 JSON：
{"summary":"","structure":"","hooks":[],"reversals":[],"cta":null,"reusablePatterns":[],"adaptationSuggestions":[],"risks":[],
 "commercial":{"verdict":"无","confidence":0.8,"evidence":[],"reason":""},
 "transferability":{"score":60,"reasons":[],"requirements":[]}}`;

function extractJson(text) {
  if (!text) return null;
  const raw = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(raw); } catch { /* 继续 */ }
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '{') continue;
    let d = 0, inStr = false, esc = false;
    for (let k = i; k < raw.length; k++) {
      const c = raw[k];
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '{') d++;
      else if (c === '}') { d--; if (d === 0) { try { return JSON.parse(raw.slice(i, k + 1)); } catch { break; } } }
    }
  }
  return null;
}

const cfg = JSON.parse(fs.readFileSync(llmPath(), 'utf8'));
const ep = cfg.endpoints[0];
if (!ep?.baseUrl) { console.error('没有模型配置'); process.exit(1); }

async function askInsights(item, transcript, segments) {
  const segText = segments.map((s) => `${s.label} ${s.start}-${s.end}：${s.note}`).join('\n');
  const trText = transcript.segments.map((s) => `[${s.start.toFixed(1)}-${s.end.toFixed(1)}] ${s.text.trim()}`).join('\n');
  const user = [
    `标题：${item.title || '无'}`,
    `文案：${item.text || '无'}`,
    `发布时间：${item.published_at ?? '未知'}`,
    `功能分段：\n${segText}`,
    `字幕：\n${trText}`,
  ].join('\n\n');

  const call = async (extra) => {
    const r = await fetch(ep.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ep.apiKey}` },
      body: JSON.stringify({
        model: ep.model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: extra ? `${user}\n\n上一次输出缺少 ${extra}，这次必须包含。` : user },
        ],
      }),
      signal: AbortSignal.timeout(180000),
    });
    const j = await r.json();
    if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 120));
    return normalizeReport(extractJson(j.choices?.[0]?.message?.content ?? '') ?? {});
  };

  let out = await call();
  const missing = [!out.commercial ? 'commercial' : null, !out.transferability ? 'transferability' : null].filter(Boolean);
  if (missing.length) {
    const second = await call(missing.join(' 和 '));
    out = { ...out, commercial: out.commercial ?? second.commercial, transferability: out.transferability ?? second.transferability };
  }
  return out;
}

const db = new DatabaseSync(dbPath());
const rows = db.prepare(`
  select r.id, r.item_id, r.transcript_json, r.segments_json, r.features_json, r.report_json, r.degraded_json,
         i.title, i.text, i.published_at
  from analysis_report r join content_item i on i.id = r.item_id
  where r.id in (select max(id) from analysis_report group by item_id)
  order by r.item_id
`).all();

const targets = limit > 0 ? rows.slice(0, limit) : rows;
console.log(`待回填 ${targets.length} 份报告（共 ${rows.length}）`);
if (dryRun) console.log('[dry-run] 不写库、不调模型以外的动作照常');

let ok = 0, failed = 0;
for (const [i, row] of targets.entries()) {
  const label = `[${i + 1}/${targets.length}] item ${row.item_id}`;
  try {
    const transcript = JSON.parse(row.transcript_json);
    const segments = JSON.parse(row.segments_json);
    const features = row.features_json ? JSON.parse(row.features_json) : null;
    const degraded = row.degraded_json ? JSON.parse(row.degraded_json) : [];
    const report = row.report_json ? JSON.parse(row.report_json) : {};

    const enriched = attachSegmentStats(segments, transcript.segments);
    const timeline = buildTimeline(enriched, transcript.segments, features, degraded);

    let commercial = report.commercial ?? null;
    let transferability = report.transferability ?? null;
    if (!commercial || !transferability) {
      const insights = await askInsights(row, transcript, segments);
      commercial = commercial ?? insights.commercial ?? null;
      transferability = transferability ?? insights.transferability ?? null;
    }

    const nextReport = { ...report, commercial, transferability, timeline };
    const nextSegments = enriched;

    process.stdout.write(`${label} 段 ${enriched.length} 字数 ${enriched.reduce((a, s) => a + s.chars, 0)} 商单 ${commercial?.verdict ?? '—'} 迁移 ${transferability?.score ?? '—'}`);
    if (!dryRun) {
      db.prepare('update analysis_report set segments_json = ?, report_json = ? where id = ?')
        .run(JSON.stringify(nextSegments), JSON.stringify(nextReport), row.id);
    }
    console.log(dryRun ? '  (dry-run)' : '  ✅');
    ok++;
  } catch (e) {
    console.log(`${label} ❌ ${e.message.slice(0, 80)}`);
    failed++;
  }
  if (i < targets.length - 1) await new Promise((r) => setTimeout(r, 400));
}

db.close();
console.log(`\n完成 ${ok} 份，失败 ${failed} 份${dryRun ? '（dry-run，未写库）' : ''}`);
if (!yes && !dryRun) console.log('提示：加 --yes 表示确认写库');
