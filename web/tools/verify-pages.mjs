// 页面冒烟测试：把新增页面在 Node 里渲染成静态 HTML，确认导入与首次渲染不崩。
//
// 这不等于浏览器里能用（数据是空的、交互没跑），但能挡住
// 「组件一挂载就抛异常」「import 路径写错」这类问题。
//
// 用法：npm run verify:pages
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 输出到项目内的临时目录：系统临时目录在部分环境（含沙箱）不可写
const outDir = mkdtempSync(path.join('.cache-ssr-'));
const outFile = path.join(outDir, 'ssr.mjs');

await build({
  entryPoints: ['tools/ssr-entry.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  loader: { '.tsx': 'tsx' },
  jsx: 'automatic',
  outfile: outFile,
  logLevel: 'warning',
});

try {
  await import(pathToFileURL(outFile).href);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
