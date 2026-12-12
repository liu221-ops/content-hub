// 给方法卡补两项讨论稿明确要求的字段：
//   适用标签与条件（话题类型、表达任务、需要什么素材）
//   画面配合（每个板块配什么画面）
//
// 这两项拆解时并没有直接产出，需要从成员报告二次归纳：
//   · 画面侧能确定的部分先算出来（各板块切点密度、屏上文字高频词）
//   · 再用一次模型调用写「这段该配什么画面」与适用条件
//
// 结果写回 method-cards.json（按卡 id 合并），重建方法卡不会丢。

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loadLlm } from './generate.mjs';
import { dbPath } from './datadir.mjs';
import { readMethodCards, CARDS_FILE } from './method-cards.mjs';

function extractJson(text) {
  if (!text) return null;
  const raw = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const tryParse = (s) => {
    try { return JSON.parse(s); } catch { /* next */ }
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch { /* next */ }
    return null;
  };
  const direct = tryParse(raw);
  if (direct) return direct;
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
      else if (c === '}') { d--; if (d === 0) { const p = tryParse(raw.slice(i, k + 1)); if (p) return p; break; } }
    }
  }
  return null;
}

async function chat(cfg, system, user, timeoutMs = 180000) {
  const r = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 120)}`);
  const j = JSON.parse(text);
  if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 120));
  return j.choices?.[0]?.message?.content ?? '';
}

/** 取每个成员样本自己的分段，用于比较差异 */
function sampleSegments(card) {
  const db = new DatabaseSync(dbPath(), { readOnly: true });
  const out = [];
  try {
    const ids = card.sources.map((s) => s.itemId);
    if (!ids.length) return out;
    const rows = db.prepare(`
      select item_id, report_json from analysis_report
      where item_id in (${ids.map(() => '?').join(',')})
        and id in (select max(id) from analysis_report group by item_id)
    `).all(...ids);
    for (const r of rows) {
      try {
        const rep = JSON.parse(r.report_json);
        const src = card.sources.find((s) => s.itemId === r.item_id);
        out.push({
          itemId: r.item_id,
          title: src?.title ?? '',
          account: src?.account ?? '',
          segments: (rep.segments ?? []).map((s) => ({
            label: s.label,
            chars: s.chars,
            note: String(s.note ?? '').slice(0, 50),
          })),
        });
      } catch { /* 跳过坏数据 */ }
    }
  } finally {
    db.close();
  }
  return out;
}

/** 从成员报告的 timeline 里算画面侧的确定性指标（直接读库，卡片里不存原始行） */
function screenStats(card) {
  const perBlock = new Map();
  const ocrFreq = new Map();
  let totalMin = 0;
  let totalCuts = 0;

  const db = new DatabaseSync(dbPath(), { readOnly: true });
  let rowsByItem = new Map();
  try {
    const ids = card.sources.map((s) => s.itemId);
    if (ids.length) {
      const rows = db.prepare(`
        select item_id, report_json from analysis_report
        where item_id in (${ids.map(() => '?').join(',')})
          and id in (select max(id) from analysis_report group by item_id)
      `).all(...ids);
      for (const r of rows) {
        try {
          const rep = JSON.parse(r.report_json);
          rowsByItem.set(r.item_id, rep.timeline?.rows ?? []);
        } catch { /* 跳过坏数据 */ }
      }
    }
  } finally {
    db.close();
  }

  for (const src of card.sources) {
    const rows = rowsByItem.get(src.itemId);
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const dur = Math.max(0, Number(row.end) - Number(row.start));
      totalMin += dur / 60;
      totalCuts += Number(row.cuts ?? 0);
      const cur = perBlock.get(row.label) ?? { cuts: 0, seconds: 0, ocr: new Set() };
      cur.cuts += Number(row.cuts ?? 0);
      cur.seconds += dur;
      for (const t of (row.ocr ?? [])) {
        const s = String(t).trim();
        if (s.length >= 2 && s.length <= 12 && !/^[a-zA-Z]{1,3}$/.test(s)) {
          cur.ocr.add(s);
          ocrFreq.set(s, (ocrFreq.get(s) ?? 0) + 1);
        }
      }
      perBlock.set(row.label, cur);
    }
  }

  const blocks = [...perBlock.entries()].map(([label, v]) => ({
    label,
    cutsPerMin: v.seconds ? Math.round((v.cuts / (v.seconds / 60)) * 10) / 10 : 0,
    ocr: [...v.ocr].slice(0, 6),
  }));

  const topOcr = [...ocrFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w, n]) => `${w}(${n})`);

  return {
    cutsPerMin: totalMin ? Math.round((totalCuts / totalMin) * 10) / 10 : 0,
    blocks,
    topOcr,
  };
}

/** 给一张卡补标签与画面 */
async function enrichOne(cfg, card) {
  const stats = screenStats(card);
  const samples = sampleSegments(card);
  const sampleLines = samples
    .map((s, i) => `  样本${i + 1}《${s.title.slice(0, 24)}》（${s.account}）：${s.segments.map((x) => `${x.label}${x.chars ?? 0}字(${x.note})`).join('；')}`)
    .join('\n');
  const blockLines = card.blockWritings
    .map((b) => `- ${b.label}：占 ${Math.round(b.medianRatio * 100)}%（示例：${b.representative[0] ?? ''}）`)
    .join('\n');

  const system = `你在整理短视频方法卡。根据给出的一张卡的结构与来源，补两项信息。

1. 适用标签与条件
   · topicTags：3–5 个话题类型标签，用短词（如「AI 使用场景」「工具测评」「行业解读」）
   · expressionTask：这个结构最适合的表达任务，只能是「教会做法」「展示经历」「解释原理」之一
   · conditions：2–4 条使用条件，写清楚需要什么素材或前提，没有就写不出来

2. 画面配合
   为每个板块写一句「该配什么画面」，具体到拍什么、屏幕上有什么，不要写「配合画面」。

3. 成员差异
   同一套结构，不同样本在具体做法上有什么不同？写 2–4 条，每条说清
   「哪个板块 / 样本 A 怎么做 / 样本 B 怎么做」，只写真实差异，不要写总结。
   samples 只给了一条就写 1 条并说明「仅一条样本，差异待补」。

只依据给出的信息，不要编。只输出 JSON：
{"topicTags":["…"],"expressionTask":"…","conditions":["…"],
 "blockShots":[{"label":"Hook","shot":"…"}],"differences":["…"]}`;

  const user = [
    `卡名：${card.title}`,
    `整篇框架：${card.framework.join(' → ')}`,
    `样本数：${card.sampleCount}（${card.checkStatus}）`,
    `各条样本的分段做法：\n${sampleLines || '  （没有单条样本的分段数据）'}`,
    `汇总篇幅：\n${blockLines}`,
    `画面实测：全片平均每分钟 ${stats.cutsPerMin} 个切点；各板块切点密度 ${stats.blocks.map((b) => `${b.label} ${b.cutsPerMin}`).join('、')}`,
    `屏上文字高频词：${stats.topOcr.slice(0, 8).join('、') || '（无 OCR 数据）'}`,
  ].join('\n');

  const parsed = extractJson(await chat(cfg, system, user));
  if (!parsed) throw new Error('解析失败');

  const expressionTask = ['教会做法', '展示经历', '解释原理'].includes(parsed.expressionTask) ? parsed.expressionTask : '展示经历';
  const topicTags = Array.isArray(parsed.topicTags) ? parsed.topicTags.map(String).filter(Boolean).slice(0, 6) : [];
  const blockShots = (Array.isArray(parsed.blockShots) ? parsed.blockShots : [])
    .map((x) => ({ label: String(x.label ?? ''), shot: String(x.shot ?? '') }))
    .filter((x) => x.label && x.shot);

  // 空字段不能当成成功：模型偶尔会返回结构对了但内容是空的
  if (!topicTags.length) throw new Error('标签为空');
  if (!blockShots.length) throw new Error('画面字段为空');

  return {
    topicTags,
    expressionTask,
    conditions: Array.isArray(parsed.conditions) ? parsed.conditions.map(String).filter(Boolean).slice(0, 5) : [],
    blockShots,
    differences: Array.isArray(parsed.differences) ? parsed.differences.map(String).filter(Boolean).slice(0, 5) : [],
    screenStats: stats,
    enrichedAt: new Date().toISOString(),
  };
}

/** 对全部（或指定）方法卡做增强，写回 method-cards.json */
export async function enrichMethodCards(options = {}) {
  const cfg = loadLlm();
  if (!cfg) throw new Error('no_llm_config');

  const stored = readMethodCards();
  if (!stored?.cards?.length) throw new Error('method_library_empty');

  const only = Array.isArray(options.cardIds) && options.cardIds.length ? new Set(options.cardIds) : null;
  const force = Boolean(options.force);
  const limit = Number(options.limit) > 0 ? Number(options.limit) : Infinity;

  const results = [];
  let done = 0;
  for (const card of stored.cards) {
    if (only && !only.has(card.id)) continue;
    if (!force && card.expressionTask) continue;
    if (done >= limit) break;
    try {
      const enriched = await enrichOne(cfg, card);
      Object.assign(card, enriched);
      results.push({ cardId: card.id, title: card.title, ok: true, topicTags: enriched.topicTags, expressionTask: enriched.expressionTask, conditions: enriched.conditions.length, shots: enriched.blockShots.length });
      done++;
    } catch (e) {
      results.push({ cardId: card.id, title: card.title, ok: false, error: String(e.message).slice(0, 120) });
    }
  }

  if (done > 0) {
    fs.writeFileSync(CARDS_FILE, JSON.stringify(stored, null, 2), 'utf8');
  }
  return { enriched: done, total: stored.cards.length, results };
}
