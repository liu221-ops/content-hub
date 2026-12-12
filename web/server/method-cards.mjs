// 方法卡：把多条拆解单归纳成可复用的方法
//
// 归纳维度（都是能从报告里确定性算出来的，不调模型）：
//   · 开头段 / 主导段 / 结尾段 / 有没有反转 / 有没有痛点  → 决定卡片分组
//   · 主导段占比区间（四档）→ 进一步区分"以演示为主"还是"以论证为主"
//   · 各段的篇幅中位数、代表性写法（取样本里的 note）、画面提示
//
// 检验状态按样本数推导，不靠模型自评：
//   1 条 = 单样本观察 / 2 条 = 双样本 / ≥3 条 = 跨样本归纳
//
// 存储：web/server/method-cards.json（我们自己的创作侧数据，不写 crawler 的库）

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dbPath } from './datadir.mjs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CARDS_FILE = path.join(HERE, 'method-cards.json');

const SHARE_BUCKETS = [
  { max: 0.5, label: '分散' },
  { max: 0.65, label: '偏重' },
  { max: 0.8, label: '集中' },
  { max: 1.01, label: '高度集中' },
];

function shareBucket(share) {
  return SHARE_BUCKETS.find((b) => share < b.max)?.label ?? '高度集中';
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 框架序列：按首次出现顺序去重，读起来就是"先什么、后什么" */
function compactSequence(labels) {
  const out = [];
  for (const l of labels) if (!out.includes(l)) out.push(l);
  return out;
}

function readReports() {
  const db = new DatabaseSync(dbPath(), { readOnly: true });
  try {
    return db.prepare(`
      select r.item_id, r.segments_json, r.report_json,
             i.title, i.account_id, a.name as account_name
      from analysis_report r
      join content_item i on i.id = r.item_id
      left join account a on a.id = i.account_id
      where r.segments_json is not null
        and r.id in (select max(id) from analysis_report group by item_id)
    `).all();
  } finally {
    db.close();
  }
}

/** 从报告里读出归纳需要的信号 */
function extractSignals(row) {
  let segs = [];
  let rep = {};
  try { segs = JSON.parse(row.segments_json) ?? []; } catch { return null; }
  try { rep = row.report_json ? JSON.parse(row.report_json) : {}; } catch { }
  if (!segs.length) return null;

  const charsOf = (s) => s.chars ?? (s.quote ? s.quote.length : 0);
  const total = segs.reduce((a, s) => a + charsOf(s), 0) || 1;
  const byLabel = {};
  for (const s of segs) {
    const c = charsOf(s);
    byLabel[s.label] = (byLabel[s.label] || 0) + c;
  }
  const dominantEntry = Object.entries(byLabel).sort((a, b) => b[1] - a[1])[0];

  return {
    itemId: row.item_id,
    title: row.title,
    account: row.account_name,
    segs,
    report: rep,
    opener: segs[0].label,
    closer: segs[segs.length - 1].label,
    dominant: dominantEntry[0],
    dominantShare: dominantEntry[1] / total,
    hasReversal: Boolean(byLabel['反转']),
    hasPain: Boolean(byLabel['痛点']),
    byLabel,
    total,
  };
}

function signature(sig) {
  return [
    sig.opener,
    `主导:${sig.dominant}`,
    shareBucket(sig.dominantShare),
    sig.closer,
    sig.hasReversal ? '有反转' : '无反转',
    sig.hasPain ? '有痛点' : '无痛点',
  ].join('|');
}

function describeSignature(parts) {
  const [opener, dom, share, closer, rev, pain] = parts;
  const domLabel = dom.replace('主导:', '');
  return `${opener} 开头 · 以${domLabel}为主（${share}） · ${closer} 收尾 · ${rev} · ${pain}`;
}

/** 归纳成方法卡 */
export function buildMethodCards() {
  const rows = readReports();
  const signals = rows.map(extractSignals).filter(Boolean);

  const groups = new Map();
  for (const s of signals) {
    const key = signature(s);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const cards = [];
  for (const [key, members] of groups) {
    const parts = key.split('|');
    const sample = members[0];

    // 每个标签的篇幅占比：先按成员把同类段字数加总，再取成员间中位数
    const labels = [...new Set(members.flatMap((m) => m.segs.map((x) => x.label)))];
    const blockWritings = labels.map((label) => {
      const shares = members.map((m) => (m.byLabel[label] ?? 0) / m.total);
      const notes = members
        .flatMap((m) => m.segs.filter((x) => x.label === label && x.note))
        .map((x) => String(x.note).trim())
        .filter(Boolean);
      const representative = [...new Set(notes)].sort((a, b) => a.length - b.length).slice(0, 2);
      return {
        label,
        medianRatio: Math.round(median(shares) * 1000) / 1000,
        representative,
      };
    }).sort((a, b) => b.medianRatio - a.medianRatio);

    const patterns = [...new Set(members.flatMap((m) => m.report.reusablePatterns ?? []))].slice(0, 6);
    const hookSamples = [...new Set(members.flatMap((m) => m.report.hooks ?? []))].slice(0, 3);

    const sources = members.map((m) => ({
      itemId: m.itemId,
      title: m.title,
      account: m.account,
      transferability: m.report.transferability?.score ?? null,
      commercial: m.report.commercial?.verdict ?? null,
    }));

    const checkStatus = members.length >= 3 ? '跨样本归纳' : members.length === 2 ? '双样本' : '单样本观察';

    cards.push({
      id: `card-${key.replace(/[^\w\u4e00-\u9fa5]+/g, '-').slice(0, 60)}`,
      title: describeSignature(parts),
      signature: key,
      sampleCount: members.length,
      checkStatus,
      framework: compactSequence(sample.segs.map((s) => s.label)),
      dominantLabel: parts[1].replace('主导:', ''),
      shareBucket: parts[2],
      hasReversal: parts[4] === '有反转',
      hasPain: parts[5] === '有痛点',
      blockWritings,
      hookSamples,
      reusablePatterns: patterns,
      sources,
      avgTransferability: Math.round(
        members.reduce((a, m) => a + (m.report.transferability?.score ?? 0), 0) / members.length,
      ) || null,
      builtAt: new Date().toISOString(),
    });
  }

  cards.sort((a, b) => b.sampleCount - a.sampleCount || (b.avgTransferability ?? 0) - (a.avgTransferability ?? 0));

  // 重建不该丢掉补过的字段（适用标签、使用条件、画面配合）。
  // 卡 id 由结构签名决定，同一种写法重建后 id 不变，按 id 合并即可。
  const previous = readMethodCards();
  const enrichedById = new Map(
    (previous?.cards ?? []).filter((c) => c.expressionTask || c.topicTags?.length).map((c) => [c.id, c]),
  );
  for (const card of cards) {
    const old = enrichedById.get(card.id);
    if (!old) continue;
    for (const key of ['topicTags', 'expressionTask', 'conditions', 'blockShots', 'differences', 'screenStats', 'enrichedAt']) {
      if (old[key] !== undefined) card[key] = old[key];
    }
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    sourceReports: signals.length,
    cardCount: cards.length,
    cards,
  };
  fs.writeFileSync(CARDS_FILE, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

export function readMethodCards() {
  try {
    return JSON.parse(fs.readFileSync(CARDS_FILE, 'utf8'));
  } catch {
    return null;
  }
}
