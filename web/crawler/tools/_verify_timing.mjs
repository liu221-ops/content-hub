// 触发一次真实分析，然后检查时间码是真实的还是估算的
const itemId = Number(process.argv[2] || 52);

const trigger = await fetch(`http://127.0.0.1:8787/api/hub/api/items/${itemId}/analyze`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{}',
});
console.log('触发分析:', trigger.status, (await trigger.text()).slice(0, 120));

// 等分析完成（轮询报告版本）
const before = await (await fetch(`http://127.0.0.1:8787/api/hub/api/items/${itemId}/reports`)).json();
const startVersion = before?.latest?.version ?? 0;
console.log('当前最新版本:', startVersion);

for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const now = await (await fetch(`http://127.0.0.1:8787/api/hub/api/items/${itemId}/reports`)).json();
  const v = now?.latest?.version ?? 0;
  process.stdout.write(`\r等待中… ${i * 5}s (v${v})   `);
  if (v > startVersion) {
    console.log('\n新版本已生成:', v);
    const latest = now.latest;
    const segs = latest.transcript?.segments ?? [];
    console.log('转写段数:', segs.length);
    console.log('前 3 段:', JSON.stringify(segs.slice(0, 3), null, 1).slice(0, 500));

    const timing = latest.report?.speech?.timing;
    console.log('时间码精度 speech.timing:', timing);
    console.log('speech 详情:', JSON.stringify(latest.report?.speech ?? null).slice(0, 400));

    // 验证时间码不是"字数比例编出来的"：真实时间码应有间隔（停顿）
    const gaps = segs.slice(1).map((s, k) => s.start - segs[k].end).filter((g) => g > 0.3);
    console.log('段间明显停顿次数（>0.3s）:', gaps.length, gaps.slice(0, 6).map((g) => g.toFixed(2)));
    process.exit(0);
  }
}
console.log('\n超时未生成新版本');
process.exit(1);
