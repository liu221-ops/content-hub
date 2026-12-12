// 验证同条件重复生成对比
const BASE = process.env.VERIFY_BASE || 'http://127.0.0.1:8787';

async function json(path, init) {
  const r = await fetch(BASE + path, init);
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 200); }
  return { status: r.status, body };
}

// 先找一条已有生成记录，没有就新生成一条
let r = await json('/api/generations');
let list = r.body?.items ?? [];
console.log('现有生成记录:', list.length);

let genId = list[0]?.id;
if (!genId) {
  console.log('没有记录，先生成一条（约 60 秒）…');
  const g = await json('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: '我用 AI 把一个月的选题一次排完', lengthWords: 450, candidates: 2 }),
  });
  genId = g.body?.id;
  console.log('  生成:', g.status, genId);
}
if (!genId) { console.log('拿不到生成记录，退出'); process.exit(1); }

console.log('\n对', genId, '做同条件重复生成 2 次…');
const t0 = Date.now();
const rep = await json('/api/generate/repeat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ generationId: genId, times: 2 }),
});
console.log('HTTP', rep.status, '耗时', ((Date.now() - t0) / 1000).toFixed(1) + 's');
if (rep.status !== 200) { console.log(JSON.stringify(rep.body).slice(0, 300)); process.exit(1); }

const b = rep.body;
console.log('\n方法卡:', b.cardTitle.slice(0, 40));
console.log('轮次:');
for (const run of b.runs) {
  console.log(`  第 ${run.run} 轮：${run.totalChars} 字 / ${run.blocks} 段 / 核查 ${run.verdict} / 问题 ${run.issueCount} 条`);
}
console.log(`\n累计问题 ${b.totalIssues} 条，其中反复出现 ${b.recurring.length} 组：`);
for (const g of b.recurring) {
  console.log(`  ×${g.count} [${g.dimension}] ${g.problem}`);
  console.log(`      出现在第 ${g.runs.join('、')} 轮`);
}

// 对比是否挂到记录上
const back = await json(`/api/generations/${encodeURIComponent(genId)}`);
console.log('\n记录里能读回对比:', Boolean(back.body?.comparison));

const ok = b.runs.length >= 2 && Array.isArray(b.recurring) && Boolean(back.body?.comparison);
console.log(ok ? '\n✅ 重复生成对比可用' : '\n❌ 有问题');
process.exit(ok ? 0 : 1);
