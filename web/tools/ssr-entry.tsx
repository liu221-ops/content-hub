// 冒烟测试：把页面在 Node 里渲染成静态 HTML，确认导入与首次渲染不崩。
// 这不等于浏览器里能用，但能挡住「组件一挂载就抛异常」这类问题。
import { renderToStaticMarkup } from 'react-dom/server';
import { MethodLibrary } from '../src/pages/MethodLibrary';
import { Generator } from '../src/pages/Generator';
import { ScriptLibrary } from '../src/pages/ScriptLibrary';
import { Home } from '../src/pages/Home';

const noop = () => {};

// 页面在 useEffect 里取数，SSR 不跑 effect，所以只会渲染初始/空状态
const cases: [string, () => JSX.Element][] = [
  ['方法库', () => <MethodLibrary />],
  ['按方法生成', () => <Generator />],
  ['脚本库', () => <ScriptLibrary />],
  [
    '创作首页',
    () => (
      <Home
        onGoAnalysis={noop}
        onGoMethods={noop}
        onGoGenerate={noop}
        onGoScripts={noop}
        onGoCollection={noop}
        onOpenItem={noop}
      />
    ),
  ],
];

let failed = 0;
for (const [name, render] of cases) {
  try {
    const html = renderToStaticMarkup(render());
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const ok = html.length > 200;
    console.log(`${ok ? '✅' : '❌'} ${name}  渲染 ${html.length} 字符`);
    console.log(`   文本片段: ${text.slice(0, 100)}`);
    if (!ok) failed++;
  } catch (e) {
    failed++;
    console.log(`❌ ${name}  渲染抛错: ${e instanceof Error ? e.message : String(e)}`);
  }
}

console.log(failed ? `\n${failed} 个页面有问题` : '\n全部页面可渲染');
process.exit(failed ? 1 : 0);
