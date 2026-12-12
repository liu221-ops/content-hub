// 结构银行：把多份 breakdown.json 汇总成模板
//
// 用法：node merge.mjs --dir _batch --out _library

import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const root = flag('--dir');
const outRoot = flag('--out') || '_library';

if (!root) { console.error('用法: node merge.mjs --dir <批量输出目录> --out <输出目录>'); process.exit(1); }

// 收集所有 breakdown.json
function findBreakdowns(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findBreakdowns(p, acc);
    else if (e.name === 'breakdown.json') acc.push(p);
  }
  return acc;
}

const files = findBreakdowns(root);
if (!files.length) { console.error('没找到 breakdown.json'); process.exit(2); }

const videos = files.map(f => {
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  const blocks = b.layers.L2_structure.blocks || [];
  const slots = blocks.map(x => x.slot || x.role);
  // 合并连续同槽位（模板关心的是"走了哪几个阶段"，不是切了几刀）
  const merged = [];
  for (const s of slots) {
    if (!merged.length || merged[merged.length - 1] !== s) merged.push(s);
  }
  // 账号名：优先元数据，其次目录名（去掉序号前缀），最后才用 id
  const folder = path.basename(path.dirname(f)).replace(/^\d+-/, '');
  return {
    name: b.video.author || folder || b.video.id,
    id: b.video.id,
    durationSec: b.video.durationSec,
    totalChars: b.transcript.totalChars,
    blocks,
    slots,
    merged,
    gist: b.layers.L1_summary.gist,
  };
});

const N = videos.length;
const ALL_SLOTS = ['钩子', '铺垫', '立标准', '演示', '转折', '收口'];

// ---- 统计每个槽位 ----
const stats = {};
for (const s of ALL_SLOTS) {
  const hit = [];
  for (const v of videos) {
    const bs = v.blocks.filter(b => (b.slot || b.role) === s);
    if (!bs.length) continue;
    const ratio = bs.reduce((n, b) => n + (b.ratio || 0), 0);
    const firstPos = bs[0].startSec / v.durationSec;   // 首次出现位置（0-1）
    hit.push({ name: v.name, ratio, firstPos, blocks: bs });
  }
  if (!hit.length) { stats[s] = { count: 0 }; continue; }
  const ratios = hit.map(h => h.ratio);
  const positions = hit.map(h => h.firstPos);
  stats[s] = {
    count: hit.length,
    coverage: Math.round((hit.length / N) * 100),
    avgRatio: round1(ratios.reduce((a, b) => a + b, 0) / ratios.length),
    minRatio: round1(Math.min(...ratios)),
    maxRatio: round1(Math.max(...ratios)),
    avgFirstPos: Math.round((positions.reduce((a, b) => a + b, 0) / positions.length) * 100) / 100,
    perVideo: hit.map(h => ({ name: h.name, ratio: round1(h.ratio) })),
  };
}

function round1(x) { return Math.round(x * 10) / 10; }

// ---- 序列签名频次 ----
const sigCount = {};
for (const v of videos) {
  const k = v.merged.join('→');
  sigCount[k] = (sigCount[k] || 0) + 1;
}
const topSig = Object.entries(sigCount).sort((a, b) => b[1] - a[1]);

// ---- 每槽位收集典型写法 ----
const craftSamples = {};
for (const v of videos) {
  const b = JSON.parse(fs.readFileSync(files[videos.indexOf(v)], 'utf8'));
  for (const it of (b.layers.L3_craft?.items || [])) {
    const key = it.role;
    if (!craftSamples[key]) craftSamples[key] = [];
    if (it.writingAction) craftSamples[key].push({ from: v.name, text: it.writingAction });
  }
}

// ---- 输出 ----
fs.mkdirSync(outRoot, { recursive: true });
const library = {
  schemaVersion: '1.0',
  generatedAt: new Date().toISOString(),
  sampleCount: N,
  videos: videos.map(v => ({
    name: v.name, id: v.id, durationSec: v.durationSec,
    mergedSlots: v.merged, blockCount: v.blocks.length, gist: v.gist,
  })),
  slotStats: stats,
  sequenceSignatures: topSig.map(([sig, count]) => ({ sig, count })),
};

fs.writeFileSync(path.join(outRoot, 'library.json'), JSON.stringify(library, null, 2), 'utf8');

// 人读报告
const md = [
  `# 结构银行 v1`,
  '',
  `样本 ${N} 条 ｜ 生成于 ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
  '',
  '## 一、哪些槽位是通用的',
  '',
  '| 槽位 | 出现率 | 平均占比 | 占比区间 | 平均首次出现位置 |',
  '| --- | --- | --- | --- | --- |',
  ...ALL_SLOTS.map(s => {
    const t = stats[s];
    if (!t.count) return `| ${s} | 0% | — | — | — |`;
    return `| **${s}** | ${t.coverage}%（${t.count}/${N}） | ${t.avgRatio}% | ${t.minRatio}%–${t.maxRatio}% | 全片 ${Math.round(t.avgFirstPos * 100)}% 处 |`;
  }),
  '',
  '## 二、模板形状（按出现率分层）',
  '',
  ...(() => {
    const THRESHOLD = 0.85;   // 85% 以上算"必备"，比"100%"更贴合真实数据
    const must = ALL_SLOTS.filter(s => stats[s].count && stats[s].count / N >= THRESHOLD)
      .sort((a, b) => stats[a].avgFirstPos - stats[b].avgFirstPos);
    const optional = ALL_SLOTS.filter(s => stats[s].count > 0 && stats[s].count / N < THRESHOLD)
      .sort((a, b) => stats[a].avgFirstPos - stats[b].avgFirstPos);
    const lines = [];
    lines.push(`**骨架（出现率 ≥85%）**：${must.map(s => s).join(' → ')}`);
    lines.push('');
    lines.push(`**篇幅分配**：${must.map(s => `${s} 约 ${stats[s].avgRatio}%`).join('，')}`);
    if (optional.length) {
      lines.push('');
      lines.push('**按需插入的环节**（按出现位置排序）：');
      lines.push('');
      lines.push('| 环节 | 出现率 | 通常放在 | 占篇幅 |');
      lines.push('| --- | --- | --- | --- |');
      optional.forEach(s => {
        const t = stats[s];
        lines.push(`| ${s} | ${t.count}/${N} | 全片 ${Math.round(t.avgFirstPos * 100)}% 处 | ${t.avgRatio}%（${t.minRatio}–${t.maxRatio}%） |`);
      });
    }
    return lines;
  })(),
  '',
  '## 三、出现的序列组合',
  '',
  '| 次数 | 序列 |',
  '| --- | --- |',
  ...topSig.map(([sig, c]) => `| ${c} | ${sig} |`),
  '',
  '## 四、每条视频的实际结构',
  '',
  '| 账号 | 时长 | 结构 |',
  '| --- | --- | --- |',
  ...videos.map(v => `| ${v.name} | ${v.durationSec}s | ${v.blocks.map(b => `${b.slot || b.role}(${b.ratio}%)`).join(' → ')} |`),
  '',
  '## 五、各槽位的典型写法（从 L3 摘）',
  '',
  ...ALL_SLOTS.flatMap(s => {
    const samples = Object.entries(craftSamples)
      .filter(([role]) => {
        // 找到该槽位对应的自由段名
        return videos.some(v => v.blocks.some(b => (b.slot || b.role) === s && b.role === role));
      })
      .flatMap(([role, arr]) => arr.slice(0, 1).map(x => ({ ...x, role })));
    if (!samples.length) return [];
    return [
      `**${s}**`,
      '',
      ...samples.map(x => `- 「${x.role}」（${x.from}）：${x.text.slice(0, 90)}`),
      '',
    ];
  }),
].join('\n');

fs.writeFileSync(path.join(outRoot, 'report.md'), md, 'utf8');

console.log(`✅ 汇总 ${N} 条视频`);
console.log(`   ${path.join(outRoot, 'library.json')}`);
console.log(`   ${path.join(outRoot, 'report.md')}`);
console.log('');
for (const s of ALL_SLOTS) {
  const t = stats[s];
  console.log(`  ${s.padEnd(4)} ${t.count ? `${t.coverage}% 出现 · 平均 ${t.avgRatio}% · 区间 ${t.minRatio}–${t.maxRatio}%` : '未出现'}`);
}
