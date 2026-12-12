import fs from 'node:fs';
import path from 'node:path';

const base = 'D:\\social-hub-data\\artifacts\\douyin\\7716496176656256294';
console.log('目录存在:', fs.existsSync(base));
if (fs.existsSync(base)) {
  const st = fs.statSync(base);
  console.log('权限:', (st.mode & 0o777).toString(8));
  try {
    const files = fs.readdirSync(base);
    console.log('内容:', files.slice(0, 8).join(', ') || '(空)');
  } catch (e) { console.log('读目录失败:', e.message); }
  const target = path.join(base, 'audio_probe.wav');
  try {
    fs.writeFileSync(target, 'x');
    console.log('✅ 可写');
    fs.unlinkSync(target);
  } catch (e) { console.log('❌ 写失败:', e.code, e.message); }
}

// 看上一级
const up = 'D:\\social-hub-data\\artifacts\\douyin';
try {
  fs.writeFileSync(path.join(up, '_probe.tmp'), 'x');
  console.log('✅ 上级目录可写');
  fs.unlinkSync(path.join(up, '_probe.tmp'));
} catch (e) { console.log('❌ 上级不可写:', e.code); }
