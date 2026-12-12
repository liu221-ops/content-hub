// 通过 HTTP 验证按方法生成（四步链）
// 用法：先启动服务，再 node tools/verify-generate.mjs（一次约 60 秒）
const BASE = process.env.VERIFY_BASE || 'http://127.0.0.1:8787';

const t0 = Date.now();
const r = await fetch(BASE + '/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    topic: '我用 AI 把一个月的选题在半小时内排完了',
    audience: '日更的科技测评博主',
    lengthWords: 500,
    candidates: 2,
  }),
});
const text = await r.text();
console.log('HTTP', r.status, '耗时', ((Date.now() - t0) / 1000).toFixed(1) + 's');
if (!r.ok) { console.log(text.slice(0, 300)); process.exit(1); }

const j = JSON.parse(text);
console.log('\n=== 内容设定 ===');
for (const [k, v] of Object.entries(j.setting ?? {})) {
  console.log(`  ${k}: ${Array.isArray(v) ? v.join('；') : v}`);
}
console.log('匹配兜底:', j.matchFallback, '| 模型:', j.model);

console.log('\n=== 候选 ===');
for (const [i, c] of j.candidates.entries()) {
  console.log(`\n[候选 ${String.fromCharCode(65 + i)}] ${c.cardTitle}`);
  console.log('  匹配理由:', String(c.matchReason || '').slice(0, 90));
  if (c.error) { console.log('  ❌', c.error); continue; }
  console.log('  框架:', (c.framework ?? []).join(' → '));
  console.log('  字数:', c.script.totalChars, '| 段数:', c.script.blocks.length);
  for (const b of c.script.blocks.slice(0, 3)) {
    console.log(`    ${b.label} ${b.chars}字: ${String(b.text).slice(0, 46)}`);
  }
  console.log('  核查:', c.review.verdict, '| 问题', c.review.issues.length, '条');
  for (const issue of c.review.issues.slice(0, 2)) {
    console.log(`    · [${issue.dimension}] ${String(issue.problem).slice(0, 60)}`);
  }
}

const ok = j.candidates.length === 2 && j.candidates.every((c) => c.script && c.review);
console.log('\n', ok ? '✅ 生成链路可用' : '❌ 生成链路有问题');
process.exit(ok ? 0 : 1);
