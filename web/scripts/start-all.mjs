// 一条命令同时启动：采集后端（crawler，4780）+ 我们的服务（8787）
//
// 用法：node scripts/start-all.mjs
// 为什么要两个进程：crawler 是他那套 Fastify（负责采集、下载、分析、媒体），
// 我们的服务负责前端托管 + /api/hub 转发 + 结构银行统计。
// 两个都在本仓库里，不依赖任何外部目录。

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const crawlerRoot = path.join(webRoot, 'crawler');

function check() {
  const problems = [];
  // npm workspaces 会把依赖提升到 crawler/node_modules，不是 server/node_modules
  const depsOk = fs.existsSync(path.join(crawlerRoot, 'node_modules', 'fastify'))
    || fs.existsSync(path.join(crawlerRoot, 'server', 'node_modules', 'fastify'));
  if (!depsOk) {
    problems.push('crawler 依赖未安装：先在该目录执行  npm install');
  }
  if (!fs.existsSync(path.join(webRoot, 'dist', 'index.html'))) {
    problems.push('前端未构建：先执行  npm run build');
  }
  return problems;
}

const problems = check();
if (problems.length) {
  console.error('\n启动前需要先处理：');
  problems.forEach((p) => console.error('  · ' + p));
  console.error('');
  process.exit(1);
}

// 数据目录：读 hub-data-dir.txt（如果有），通过环境变量传给两个子进程。
// crawler 原生支持 SOCIAL_HUB_DATA_DIR，我们的服务也读同一个变量，
// 这样把数据搬到别的盘只需要改这一个文件。
const pointerFile = path.join(webRoot, 'hub-data-dir.txt');
let dataDir = process.env.SOCIAL_HUB_DATA_DIR || '';
if (!dataDir && fs.existsSync(pointerFile)) {
  const raw = fs.readFileSync(pointerFile, 'utf8').replace(/^\uFEFF/, '').trim();
  if (raw && !raw.startsWith('#')) dataDir = raw;
}
if (dataDir) {
  process.env.SOCIAL_HUB_DATA_DIR = path.resolve(dataDir);
  console.log(`数据目录: ${process.env.SOCIAL_HUB_DATA_DIR}`);
} else {
  console.log('数据目录: 平台默认位置（可用 tools/move-data.mjs 搬到别的盘）');
}

const childEnv = { ...process.env };

const children = [];
function run(name, cmd, args, cwd) {
  // web 由本脚本负责拉起 crawler，避免它自己也启一个造成 4780 冲突
  const env = name === 'web' ? { ...childEnv, SKIP_CRAWLER: '1' } : childEnv;
  const child = spawn(cmd, args, { cwd, stdio: 'inherit', env });
  child.on('exit', (code) => {
    console.log(`\n[${name}] 退出 (code ${code})`);
    const alive = children.filter((c) => c.child.exitCode === null && !c.child.killed);
    if (!alive.length) {
      console.log('两个服务都退出了');
      process.exit(0);
    }
    // 一个挂了不连累另一个：采集后端挂了，页面仍能看已有数据
    if (code !== 0) {
      console.log(`[${name}] 异常退出，另一个服务继续运行（按 Ctrl+C 全部停止）`);
    }
  });
  child.on('error', (e) => console.error(`[${name}] 启动失败: ${e.message}`));
  children.push({ name, child });
  console.log(`[${name}] 已启动`);
}

function shutdown() {
  for (const { child } of children) {
    if (!child.killed) { try { child.kill(); } catch { /* ignore */ } }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// 采集后端：直接用 node 跑 tsx 的入口，不走 npm（路径带空格时 shell 会拆错）
const tsxCli = path.join(crawlerRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
if (!fs.existsSync(tsxCli)) {
  console.error('找不到 tsx，先在 crawler 目录跑 npm install');
  process.exit(1);
}
run('crawler', process.execPath, [tsxCli, 'server/src/index.ts'], crawlerRoot);

// 我们的服务（前端 + 转发 + 统计）
run('web', process.execPath, ['server/index.mjs'], webRoot);
