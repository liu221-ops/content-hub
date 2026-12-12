// 账号画像：风格 8 字段 + 方向 5 字段
//
// 与 teardown/classify.mjs 的区别：那个读本地 breakdown.json 目录，
// 这个直接读 crawler 的数据库，服务端调用。
//
// 三类来源：
//   1. 规则计算   时长带、节奏（由报告里的分段反推）
//   2. 报告统计   表达形态（按分段标签构成推断）
//   3. 文本模型   人设、情绪基调、母题、赛道、受众、层级、时效

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dbPath, llmPath } from './datadir.mjs';

const ENUMS = {
  expression: ['口播独白', '对话访谈', '剧情演绎', '混剪解说', '录屏实操', '图文轮播', '纪录片式'],
  persona: ['专家', '体验者', '裁判', '陪伴者', '段子手', '创业者', '机构媒体'],
  pacing: ['快', '中', '慢'],
  production: ['手机直拍', '半专业', '专业棚拍', '动画合成'],
  tone: ['冷静理性', '兴奋煽动', '克制幽默', '焦虑施压', '温和科普'],
  duration_band: ['<30s', '30-60s', '1-3min', '3-10min', '>10min'],
  motif: ['工具实测', '产品与模型发布', '行业事件与商业', '教程与方法', '观点与争论', '人物与团队', '翻车与复盘', '横向对比'],
  track: ['AI编程', 'AI视频', 'AI图像', 'AI Agent', '大模型', '硬件设备', '科研教育', '电商营销', '通用科技'],
  audience: ['开发者', '产品经理', '设计师', '创作者', '学生', '企业主', '泛科技爱好者'],
  layer: ['资讯', '解读', '方法', '观点', '预测'],
  shelf_life: ['热点', '半常青', '常青'],
};

function bandOf(sec) {
  if (sec == null) return null;
  if (sec < 30) return '<30s';
  if (sec <= 60) return '30-60s';
  if (sec <= 180) return '1-3min';
  if (sec <= 600) return '3-10min';
  return '>10min';
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mode(list) {
  const c = {};
  for (const x of list) { if (x == null) continue; c[x] = (c[x] || 0) + 1; }
  const e = Object.entries(c).sort((a, b) => b[1] - a[1]);
  if (!e.length) return { value: null, count: 0, dist: {} };
  return { value: e[0][0], count: e[0][1], dist: c };
}

function loadLlm() {
  try {
    const j = JSON.parse(fs.readFileSync(llmPath(), 'utf8').replace(/^\uFEFF/, ''));
    const eps = Array.isArray(j.endpoints) ? j.endpoints : [];
    if (!eps.length) return null;
    const roles = j.roles || {};
    const pick = (id) => (id ? eps.find((e) => e.id === id) : null);
    const ep = pick(roles.deep) || pick(roles.light) || pick(roles.fallback) || eps[0];
    if (!ep?.baseUrl || !ep?.model) return null;
    return { baseUrl: ep.baseUrl, apiKey: ep.apiKey, model: ep.model, name: ep.name };
  } catch { return null; }
}

/**
 * 从模型输出里抽出 JSON 对象。
 * 先直接解析整段；不行再带字符串状态扫描（避免 reason 里的花括号把配平带偏）。
 */
function extractJson(text) {
  if (!text) return null;
  const raw = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

  const tryParse = (s) => {
    try { return JSON.parse(s); } catch { /* 继续 */ }
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch { /* 继续 */ }
    return null;
  };

  const direct = tryParse(raw);
  if (direct) return direct;

  // 带字符串状态扫描：只在字符串外计算花括号深度
  const starts = [];
  for (let i = 0; i < raw.length; i++) if (raw[i] === '{') starts.push(i);
  for (const start of starts) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = start; j < raw.length; j++) {
      const ch = raw[j];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const parsed = tryParse(raw.slice(start, j + 1));
          if (parsed) return parsed;
          break;
        }
      }
    }
  }
  return null;
}

async function askText(cfg, sample) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: '你是短视频账号分析助手。只依据材料判断，材料不足填 null，不要猜。只输出一个 JSON 对象，不要任何其他文字。' },
            {
              role: 'user',
              content: `判断这个账号的人设与内容方向，每个字段只能从给定选项里选一个。

人设 persona: ${ENUMS.persona.join(' / ')}
情绪基调 tone: ${ENUMS.tone.join(' / ')}
母题 motif: ${ENUMS.motif.join(' / ')}
赛道 track: ${ENUMS.track.join(' / ')}
受众 audience: ${ENUMS.audience.join(' / ')}
层级 layer: ${ENUMS.layer.join(' / ')}
时效 shelf_life: ${ENUMS.shelf_life.join(' / ')}

材料：
${sample}

只输出这个 JSON：
{"persona":"","tone":"","motif":"","track":"","audience":"","layer":"","shelf_life":"","reason":"每个字段一句依据"}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(120000),
      });
      const text = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 80)}`);
      const jr = JSON.parse(text);
      const choice = jr.choices?.[0];
      const body = choice?.message?.content ?? '';
      const parsed = extractJson(body);
      if (!parsed) {
        throw new Error(`无可解析 JSON（finish=${choice?.finish_reason} content长度=${body.length} 首段=${JSON.stringify(body.slice(0, 60))}）`);
      }
      return parsed;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastErr;
}

/**
 * 由分段标签构成推断表达形态（纯规则，精度有限）。
 * 只比较「演示」和「论证」两类段落的相对多少：
 *   演示远多于论证 → 录屏实操（一直在演示操作）
 *   论证远多于演示 → 口播独白（一直在讲道理）
 *   两者接近       → 混剪解说
 * 注意：这是粗判，页面会把 confidence 标成 heuristic。
 */
function guessExpression(labels) {
  const count = (x) => labels.filter((l) => l === x).length;
  const demo = count('演示');
  const arg = count('论证');
  if (!demo && !arg) return null;
  if (!arg) return '录屏实操';
  if (!demo) return '口播独白';
  const ratio = demo / arg;
  if (ratio >= 1.8) return '录屏实操';
  if (ratio <= 0.55) return '口播独白';
  return '混剪解说';
}

/** 给一个账号生成画像 */
export async function profileForAccount(accountId) {
  const db = new DatabaseSync(dbPath(), { readOnly: true });
  let account;
  let rows;
  try {
    account = db.prepare('select id, name, baseline_likes from account where id = ?').get(accountId);
    if (!account) return null;
    rows = db.prepare(`
      select i.id, i.title, i.published_at,
             r.segments_json, r.report_json
      from content_item i
      left join analysis_report r on r.id = (
        select id from analysis_report where item_id = i.id order by version desc limit 1
      )
      where i.account_id = ?
      order by i.published_at desc
    `).all(accountId);
  } finally {
    db.close();
  }

  const perItem = [];
  for (const r of rows) {
    let segs = [];
    let rep = null;
    try { segs = r.segments_json ? JSON.parse(r.segments_json) ?? [] : []; } catch { }
    try { rep = r.report_json ? JSON.parse(r.report_json) : null; } catch { }

    const valid = segs.filter((s) => Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end)) && s.end > s.start);
    const dur = valid.length ? Number(valid[valid.length - 1].end) - Number(valid[0].start) : null;
    const gaps = valid.slice(1).map((s, i) => Number(s.start) - Number(valid[i].start));
    const medShot = gaps.length ? median(gaps) : null;
    const labels = valid.map((s) => String(s.label || ''));

    perItem.push({
      itemId: r.id,
      title: r.title,
      publishedAt: r.published_at,
      analyzed: Boolean(rep),
      durationSec: dur ? Math.round(dur) : null,
      duration_band: bandOf(dur),
      pacing: medShot == null ? null : medShot < 2 ? '快' : medShot <= 5 ? '中' : '慢',
      medianSegmentSec: medShot == null ? null : Math.round(medShot * 10) / 10,
      segments: valid.length,
      expression: guessExpression(labels),
      summary: rep?.summary ?? null,
    });
  }

  const analyzed = perItem.filter((x) => x.analyzed);
  const cfg = loadLlm();
  let text = null;
  let textError = null;
  if (cfg && analyzed.length) {
    const sample = analyzed.slice(0, 12)
      .map((x, i) => `${i + 1}. ${x.title || '(无标题)'} —— ${(x.summary || '').slice(0, 120)}`)
      .join('\n');
    try { text = await askText(cfg, sample); }
    catch (e) { textError = e.message; }
  }

  // 发布频率
  const dates = perItem.map((x) => x.publishedAt).filter(Boolean).map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime()));
  let cadence = null;
  if (dates.length >= 2) {
    const days = (Math.max(...dates) - Math.min(...dates)) / 86400000;
    if (days > 0) {
      const perWeek = (dates.length / days) * 7;
      cadence = perWeek >= 6 ? '日更' : perWeek >= 3 ? '周3-5' : perWeek >= 1 ? '周1-2' : '不定期';
    }
  }

  const style = {
    expression: mode(perItem.map((x) => x.expression)),
    persona: text?.persona ?? null,
    pacing: mode(perItem.map((x) => x.pacing)),
    production: null,          // 需要看图判断，服务端暂不做
    on_camera: null,           // 需人工标注或跨视频人脸聚类
    tone: text?.tone ?? null,
    duration_band: mode(perItem.map((x) => x.duration_band)),
    cadence,
  };
  const direction = {
    motif: text?.motif ?? null,
    track: text?.track ?? null,
    audience: text?.audience ?? null,
    layer: text?.layer ?? null,
    shelf_life: text?.shelf_life ?? null,
  };

  // 稳定性：最高占比 ≥70% 才能贴账号级标签
  const stability = {};
  for (const [k, v] of Object.entries(style)) {
    if (v && typeof v === 'object' && 'dist' in v) {
      const top = Math.max(...Object.values(v.dist));
      stability[k] = {
        topShare: Math.round((top / Math.max(perItem.length, 1)) * 100) / 100,
        stable: top / Math.max(perItem.length, 1) >= 0.7,
      };
    }
  }

  return {
    account: { id: account.id, name: account.name, baselineLikes: account.baseline_likes },
    sampleCount: perItem.length,
    analyzedCount: analyzed.length,
    style,
    direction,
    stability,
    reasoning: { text: text?.reason ?? null, textError, model: cfg ? `${cfg.name || cfg.model}` : null },
    perItem,
    // 证明是现场算的，不是读旧文件
    generatedAt: new Date().toISOString(),
    dataSource: { kind: 'sqlite-live', db: dbPath(), readAt: new Date().toISOString() },
  };
}
