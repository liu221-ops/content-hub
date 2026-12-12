// 验证我们自己的后端接口（不依赖 crawler 代理）
// 用法：先启动服务（默认 8787），再 node tools/verify-api.mjs
// 其它端口：设 VERIFY_BASE=http://127.0.0.1:8899
const BASE = process.env.VERIFY_BASE || 'http://127.0.0.1:8787';

async function call(path, init) {
  const t0 = Date.now();
  try {
    const r = await fetch(BASE + path, init);
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text.slice(0, 120); }
    return { status: r.status, ms: Date.now() - t0, body };
  } catch (e) {
    return { status: 'ERR', ms: Date.now() - t0, body: e.message };
  }
}

const checks = [];

// 1. 健康
let r = await call('/api/health');
checks.push(['健康检查', r.status === 200, r]);

// 2. 方法库读取
r = await call('/api/method-cards');
const cards = r.body?.cards ?? [];
checks.push([
  '方法库 GET',
  r.status === 200 && cards.length > 0,
  { status: r.status, ms: r.ms, cardCount: r.body?.cardCount, sample: cards[0]?.title?.slice(0, 40) },
]);

// 3. 方法库重建
r = await call('/api/method-cards/build', { method: 'POST' });
checks.push(['方法库重建', r.status === 200 && (r.body?.cardCount ?? 0) > 0, { status: r.status, ms: r.ms, cardCount: r.body?.cardCount }]);

// 4. 反馈写入
r = await call('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ targetType: 'script', cardId: 'verify-card', blockLabel: 'Hook', verdict: '不好', comment: '验证用：开头太抽象' }),
});
const feedbackId = r.body?.id;
checks.push(['反馈写入', r.status === 200 && Boolean(feedbackId), { status: r.status, id: feedbackId }]);

// 5. 反馈读取
r = await call('/api/feedback?cardId=verify-card');
checks.push(['反馈读取', r.status === 200 && (r.body?.items?.length ?? 0) === 1, { status: r.status, count: r.body?.items?.length }]);

// 6. 报告标注（targetType=report，挂在条目上）
r = await call('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ targetType: 'report', targetId: '52', cardId: null, blockLabel: 'Hook', verdict: '待改', comment: '验证用：这段拆解把演示当成了论证' }),
});
const reportFbId = r.body?.id;
r = await call('/api/feedback?targetId=52');
const reportFb = (r.body?.items ?? []).filter((x) => x.targetType === 'report');
checks.push(['报告标注', Boolean(reportFbId) && reportFb.length === 1, { id: reportFbId, count: reportFb.length }]);
if (reportFbId) await call(`/api/feedback/${encodeURIComponent(reportFbId)}`, { method: 'DELETE' });

// 7. 历史生成记录
r = await call('/api/generations');
checks.push(['历史生成列表', r.status === 200 && Array.isArray(r.body?.items), { status: r.status, count: r.body?.items?.length }]);

// 8. 反馈删除
if (feedbackId) {
  r = await call(`/api/feedback/${encodeURIComponent(feedbackId)}`, { method: 'DELETE' });
  checks.push(['反馈删除', r.status === 200, { status: r.status }]);
}

/* ---------- 错误路径 ---------- */
// 空意见的标注应被拒绝
r = await call('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ targetType: 'script', verdict: '不好', comment: '   ' }),
});
checks.push(['空标注被拒', r.status === 400 && r.body?.error === 'comment_required', { status: r.status, error: r.body?.error }]);

// 不存在的标注
r = await call('/api/feedback/fb-not-exist', { method: 'DELETE' });
checks.push(['删不存在标注', r.status === 404, { status: r.status }]);

// 不存在的生成记录
r = await call('/api/generations/gen-not-exist');
checks.push(['查不存在生成', r.status === 404, { status: r.status }]);

// 空话题
r = await call('/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: '   ' }),
});
checks.push(['空话题被拒', r.status === 400 && r.body?.error === 'topic_required', { status: r.status, error: r.body?.error }]);

// 非法 JSON
r = await call('/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{不是 JSON',
});
checks.push(['非法请求体被拒', r.status === 400, { status: r.status }]);

// GET 打生成接口应 405
r = await call('/api/generate');
checks.push(['方法不对被拒', r.status === 405, { status: r.status }]);

// 7. 账号画像（调模型，慢）
r = await call('/api/stats/profile/3');
checks.push([
  '账号画像',
  r.status === 200 && Boolean(r.body?.style),
  {
    status: r.status, ms: r.ms,
    expression: r.body?.style?.expression?.value,
    tone: r.body?.style?.tone,
    dataSource: r.body?.dataSource?.db,
    speech: r.body?.speechStats ?? null,
  },
]);

// 8. 结构银行
r = await call('/api/stats/structure-bank');
checks.push(['结构银行', r.status === 200 && (r.body?.videos ?? 0) > 0, { status: r.status, videos: r.body?.videos, slots: r.body?.slots?.length }]);

// 9. 打分
r = await call('/api/stats/score/52');
checks.push(['单条打分', r.status === 200, { status: r.status, heat: r.body?.heat, segments: r.body?.segments }]);

console.log('=== 接口验证 ===');
for (const [name, ok, detail] of checks) {
  console.log(`${ok ? '✅' : '❌'} ${name.padEnd(14)} ${JSON.stringify(detail)}`);
}
const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\n${checks.length - failed}/${checks.length} 通过`);
