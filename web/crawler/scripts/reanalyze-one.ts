// 用改动后的管线重跑一条真实分析，验证 商单/可迁移性/字数占比/时间轴 是否真的产出
import { analyzeItem } from '../server/src/analysis/pipeline';
import { getItem } from '../server/src/db/repo';
import { initDb } from '../server/src/db';

const itemId = Number(process.argv[2]);
if (!itemId) { console.error('用法: tsx scripts/reanalyze-one.ts <itemId>'); process.exit(1); }

initDb();
const item = getItem(itemId);
if (!item) { console.error('item 不存在:', itemId); process.exit(1); }
console.log(`重跑 item ${itemId}: ${(item.title || '').slice(0, 30)}`);
console.log('媒体:', item.media_path);

const report = await analyzeItem(itemId, (layer, msg) => console.log(`  [${layer}] ${msg}`));
const content = report.report as Record<string, any>;
const segs = report.segments as any[];

console.log('\n=== 结果 ===');
console.log('层级:', report.layers, '状态:', report.status);
console.log('分段数:', segs.length);
console.log('\n各段字数与占比:');
for (const s of segs) console.log(`  ${String(s.label).padEnd(4)} ${s.start.toFixed(1)}-${s.end.toFixed(1)}s  ${String(s.chars).padStart(4)} 字  ${(s.ratio * 100).toFixed(1)}%  ${(s.quote || '').slice(0, 26)}`);

const c = content.commercial;
console.log('\n商单:', c ? `${c.verdict} 置信 ${c.confidence} 证据 ${c.evidence.length} 条` : '无');
if (c) { console.log('  理由:', c.reason); c.evidence.slice(0, 3).forEach((e: string) => console.log('  证据:', e.slice(0, 60))); }

const t = content.transferability;
console.log('可迁移性:', t ? `${t.score} 分（${t.level}）条件 ${t.requirements.length} 条` : '无');
if (t) { t.reasons.slice(0, 3).forEach((r: string) => console.log('  理由:', r.slice(0, 60))); }

const tl = content.timeline;
console.log('时间轴:', tl ? `${tl.rows.length} 行 · 转写 ${tl.signals.transcript} / 切点 ${tl.signals.cuts} / OCR ${tl.signals.ocr} / 能量 ${tl.signals.energy}` : '无');
if (tl) { console.log('  首行:', JSON.stringify(tl.rows[0]).slice(0, 200)); }
process.exit(0);
