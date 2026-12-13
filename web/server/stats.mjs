// 结构银行与打分的计算层
//
// 数据源：crawler 的 SQLite（只读）。不写库，不改他的表结构。
// 提供三件事：
//   1. 结构银行：跨视频统计每一类结构段出现的频率、时长占比、出现位置
//   2. 开场/收尾分布：用什么开、用什么收
//   3. 单条打分：相对账号基线的热度 + 结构密度 + 可复用度

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dbPath as resolveDbPath } from './datadir.mjs';

export function dbAvailable() {
  return fs.existsSync(resolveDbPath());
}

function openDb() {
  return new DatabaseSync(resolveDbPath(), { readOnly: true });
}

/** 中位数 */
function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/**
 * 结构银行
 * @param {number} [accountId] 只统计某个账号；不传则全部
 */
export function structureBank(accountId) {
  const db = openDb();
  try {
    const rows = db.prepare(`
      select r.item_id, r.segments_json, i.account_id, a.name as account_name, i.title
      from analysis_report r
      join content_item i on i.id = r.item_id
      left join account a on a.id = i.account_id
      where r.segments_json is not null
        ${accountId ? 'and i.account_id = ?' : ''}
    `).all(...(accountId ? [accountId] : []));

    const videos = [];
    for (const r of rows) {
      let segs = [];
      try { segs = JSON.parse(r.segments_json) ?? []; } catch { continue; }
      segs = segs.filter(s => Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end)) && s.end > s.start);
      if (!segs.length) continue;

      const total = segs.reduce((a, s) => a + (Number(s.end) - Number(s.start)), 0);
      videos.push({
        itemId: r.item_id,
        title: r.title,
        accountId: r.account_id,
        segs: segs.map((s, idx) => ({
          label: String(s.label || '未命名'),
          start: Number(s.start),
          end: Number(s.end),
          dur: Number(s.end) - Number(s.start),
          ratio: total ? (Number(s.end) - Number(s.start)) / total : 0,
          pos: segs.length > 1 ? idx / (segs.length - 1) : 0,
        })),
      });
    }

    if (!videos.length) {
      return { videos: 0, avgSegments: null, slots: [], openers: [], closers: [], sequences: [] };
    }

    // 按标签聚合
    const byLabel = new Map();
    for (const v of videos) {
      const seen = new Set();
      for (const s of v.segs) {
        if (!byLabel.has(s.label)) byLabel.set(s.label, { label: s.label, count: 0, videosWith: 0, ratios: [], positions: [] });
        const agg = byLabel.get(s.label);
        agg.count++;
        agg.ratios.push(s.ratio);
        agg.positions.push(s.pos);
        if (!seen.has(s.label)) { agg.videosWith++; seen.add(s.label); }
      }
    }

    const slots = [...byLabel.values()]
      .map(a => ({
        label: a.label,
        totalCount: a.count,
        videosWith: a.videosWith,
        videoCoverage: round(a.videosWith / videos.length, 3),   // 多少条视频里出现
        perVideo: round(a.count / videos.length, 2),             // 每条平均出现几次
        medianRatio: round(median(a.ratios), 3),                 // 时长占比中位数
        medianPosition: round(median(a.positions), 3),           // 平均出现位置（0 起 1 收）
      }))
      .sort((a, b) => b.videoCoverage - a.videoCoverage || b.perVideo - a.perVideo);

    const countOf = (key) => {
      const m = new Map();
      for (const v of videos) {
        const label = key === 'open' ? v.segs[0]?.label : v.segs[v.segs.length - 1]?.label;
        if (!label) continue;
        m.set(label, (m.get(label) || 0) + 1);
      }
      return [...m.entries()]
        .map(([label, n]) => ({ label, count: n, share: round(n / videos.length, 3) }))
        .sort((a, b) => b.count - a.count);
    };

    // 最常见的整体序列（只保留标签串）
    const seqCount = new Map();
    for (const v of videos) {
      const sig = v.segs.map(s => s.label).join('→');
      seqCount.set(sig, (seqCount.get(sig) || 0) + 1);
    }
    const sequences = [...seqCount.entries()]
      .map(([sig, n]) => ({ sequence: sig, count: n }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      generatedAt: new Date().toISOString(),
      videos: videos.length,
      avgSegments: round(videos.reduce((a, v) => a + v.segs.length, 0) / videos.length, 1),
      slots,
      openers: countOf('open'),
      closers: countOf('close'),
      sequences,
    };
  } finally {
    db.close();
  }
}

/** 可复用套路库：把各报告里的 reusablePatterns 汇总 */
export function patternBank(accountId) {
  const db = openDb();
  try {
    const rows = db.prepare(`
      select r.item_id, r.report_json, a.name as account_name
      from analysis_report r
      join content_item i on i.id = r.item_id
      left join account a on a.id = i.account_id
      where r.report_json is not null ${accountId ? 'and i.account_id = ?' : ''}
    `).all(...(accountId ? [accountId] : []));

    const items = [];
    for (const r of rows) {
      let rep = null;
      try { rep = JSON.parse(r.report_json); } catch { continue; }
      for (const p of rep?.reusablePatterns ?? []) items.push({ text: String(p), account: r.account_name, itemId: r.item_id });
      for (const p of rep?.adaptationSuggestions ?? []) items.push({ text: String(p), account: r.account_name, itemId: r.item_id, kind: 'adapt' });
    }
    return { total: items.length, items };
  } finally {
    db.close();
  }
}

/**
 * 单条打分
 * 三个可解释的分量，不编造综合分：
 *   heat   相对账号基线中位赞的倍数（自己跟自己比）
 *   density 结构密度：每秒多少段、篇幅是否均匀
 *   reuse  可复用度：报告里抽出的套路条数
 */
export function scoreItem(itemId) {
  const db = openDb();
  try {
    const item = db.prepare(`
      select i.id, i.title, i.account_id, a.name as account_name, i.published_at,
             (select like_count from item_detail_snapshot s where s.item_id = i.id order by s.fetched_at desc limit 1) likes
      from content_item i left join account a on a.id = i.account_id
      where i.id = ?
    `).get(itemId);
    if (!item) return null;

    const acc = db.prepare('select baseline_likes, followers from account where id = ?').get(item.account_id) || {};
    const rep = db.prepare(`
      select segments_json, report_json from analysis_report
      where item_id = ? order by version desc limit 1
    `).get(itemId);

    let segs = [];
    let patterns = 0;
    let risks = 0;
    if (rep) {
      try { segs = JSON.parse(rep.segments_json) ?? []; } catch { }
      try {
        const r = JSON.parse(rep.report_json);
        patterns = (r?.reusablePatterns ?? []).length;
        risks = (r?.risks ?? []).length;
      } catch { }
    }

    const dur = segs.length ? Number(segs[segs.length - 1].end) - Number(segs[0].start) : null;
    const segPerMin = dur ? round((segs.length / dur) * 60, 1) : null;
    const ratios = segs.map(s => (Number(s.end) - Number(s.start)) / dur);
    const imbalance = ratios.length > 1
      ? round(Math.max(...ratios) - Math.min(...ratios), 3)
      : null;

    const baseline = acc.baseline_likes || null;
    const heat = baseline && item.likes ? round(item.likes / baseline, 2) : null;

    return {
      itemId,
      title: item.title,
      account: item.account_name,
      likes: item.likes ?? null,
      baselineLikes: baseline,
      heat,
      heatNote: heat == null ? '缺基线或缺点赞数' : heat >= 3 ? '异常爆款（≥3× 基线）' : heat >= 1.5 ? '高于基线' : heat >= 0.8 ? '接近基线' : '低于基线',
      segments: segs.length,
      segPerMin,
      imbalance,
      patterns,
      risks,
      scoredAt: new Date().toISOString(),
    };
  } finally {
    db.close();
  }
}

/** 全局概览，给页面顶部用 */
export function overview() {
  const db = openDb();
  try {
    const c = (sql, ...args) => db.prepare(sql).get(...args)?.c ?? 0;
    return {
      accounts: c('select count(*) c from account'),
      items: c('select count(*) c from content_item'),
      downloaded: c("select count(*) c from content_item where cache_state = 'cached'"),
      analyzed: c('select count(distinct item_id) c from analysis_report'),
      reports: c('select count(*) c from analysis_report'),
    };
  } finally {
    db.close();
  }
}

/** 样本热词：从已拆解视频的屏上文字里统计高频词，不是编的榜单 */

/**
 * 样本热词：从已拆解视频的屏上文字里统计高频词。
 * 不是编的榜单——这就是这批样本里反复出现的东西。
 */
export function hotWords(limit = 24) {
  const db = openDb();
  try {
    const rows = db.prepare(`
      select report_json from analysis_report
      where id in (select max(id) from analysis_report group by item_id)
    `).all();
    const freq = new Map();
    for (const r of rows) {
      let rep;
      try { rep = JSON.parse(r.report_json); } catch { continue; }
      for (const row of rep.timeline?.rows ?? []) {
        for (const token of row.ocr ?? []) {
          const s = String(token).trim();
          // 只保留「纯中文、2–6 字」的词：
          // 屏上文字里混着界面按钮、账号水印、英文碎片（first-cc、Q搜索、回赛文乔伊），
          // 这些不是内容热词，留着只会让人以为系统在瞎标。
          if (!/^[\u4e00-\u9fa5]{2,6}$/.test(s)) continue;
          if (/^(回|关注|点赞|收藏|分享|评论|转发)/.test(s)) continue;
          if (/(乔伊|小一|秋芝|老麦)/.test(s)) continue;
          freq.set(s, (freq.get(s) ?? 0) + 1);
        }
      }
    }
    const words = [...freq.entries()]
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([word, count]) => ({ word, count }));
    return { words, source: rows.length + ' 份已拆解报告的屏上文字' };
  } finally {
    db.close();
  }
}
