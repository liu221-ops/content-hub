// 验证历史生成记录：生成一次 → 列表可见 → 打开一致 → 删除
const BASE = process.env.VERIFY_BASE || 'http://127.0.0.1:8787';

async function json(path, init) {
  const r = await fetch(BASE + path, init);
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 150); }
  return { status: r.status, body };
}

const results = [];

// 1. 初始列表
let r = await json('/api/generations');
results.push(['初始列表', r.status === 200 && Array.isArray(r.body?.items), { count: r.body?.items?.length }]);

// 2. 生成一次（约 60 秒）
const t0 = Date.now();
r = await json('/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: '一个人怎么把一周的短视频选题排完', lengthWords: 400, candidates: 2 }),
});
const gen = r.body;
results.push(['生成并落库', r.status === 200 && Boolean(gen?.id) && (gen?.candidates?.length ?? 0) >= 1, {
  ms: Date.now() - t0, id: gen?.id, candidates: gen?.candidates?.length,
}]);
if (!gen?.id) { print(); process.exit(1); }

// 3. 列表里能看到
r = await json('/api/generations');
const list = r.body?.items ?? [];
const hit = list.find((x) => x.id === gen.id);
results.push(['列表可见', Boolean(hit), { count: list.length, topic: hit?.topic, candidates: hit?.candidateCount }]);

// 4. 打开一致
r = await json(`/api/generations/${encodeURIComponent(gen.id)}`);
results.push(['打开一致', r.status === 200 && r.body?.input?.topic === gen.input?.topic, { topic: r.body?.input?.topic }]);

// 5. 反馈挂在这条记录上
r = await json('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    targetType: 'script',
    targetId: gen.id,
    cardId: gen.candidates[0]?.cardId ?? null,
    blockLabel: gen.candidates[0]?.script?.blocks?.[0]?.label ?? 'Hook',
    verdict: '不好',
    comment: '验证用：开头缺少具体场景',
  }),
});
const fbId = r.body?.id;
results.push(['标注挂到记录', r.status === 200 && Boolean(fbId), { id: fbId }]);

// 6. 按卡片查得到，且反哺约束里出现
r = await json(`/api/feedback?targetId=${encodeURIComponent(gen.id)}`);
results.push(['按记录查标注', r.status === 200 && (r.body?.items?.length ?? 0) >= 1, { count: r.body?.items?.length }]);

// 7. 删除标注与记录
if (fbId) await json(`/api/feedback/${encodeURIComponent(fbId)}`, { method: 'DELETE' });
r = await json(`/api/generations/${encodeURIComponent(gen.id)}`, { method: 'DELETE' });
results.push(['删除记录', r.status === 200, r.body]);
r = await json('/api/generations');
results.push(['删后不在列表', !(r.body?.items ?? []).some((x) => x.id === gen.id), { count: r.body?.items?.length }]);

function print() {
  console.log('=== 历史生成记录验证 ===');
  for (const [name, ok, detail] of results) console.log(`${ok ? '✅' : '❌'} ${name.padEnd(14)} ${JSON.stringify(detail)}`);
  console.log(`\n${results.filter(([, ok]) => ok).length}/${results.length} 通过`);
}
print();
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
