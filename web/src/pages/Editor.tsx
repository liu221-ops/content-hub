import { useEffect, useState } from 'react';
import type { Profile } from '../data/entities';
import type { Draft, Template, Topic } from '../types';
import { generateDraft } from '../lib/generate';
import { draftToMarkdown } from '../lib/export';

export function Editor({ topic, template, profile, onBack }: { topic: Topic; template: Template; profile: Profile; onBack: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  function generate() {
    setLoading(true);
    setToast('');
    window.setTimeout(() => { setDraft(generateDraft(topic, template)); setLoading(false); }, 1500);
  }
  useEffect(() => {
    const timer = window.setTimeout(() => { setDraft(generateDraft(topic, template)); setLoading(false); }, 1500);
    return () => window.clearTimeout(timer);
  }, [topic, template]);

  const hasError = !draft || Array.from(draft.titles[draft.selectedTitle]).length > 30 || template.fields.some((field) => {
    const value = draft.blocks[field.key] ?? '';
    return (field.required && !value.trim()) || (field.max !== undefined && Array.from(value).length > field.max);
  });
  const draftText = draft ? [draft.titles[draft.selectedTitle], ...Object.values(draft.blocks)].join('\n') : '';
  const bannedHits = profile.banned.filter((word) => word && draftText.includes(word));
  function updateBlock(key: string, value: string) { setDraft((current) => current && ({ ...current, blocks: { ...current.blocks, [key]: value } })); }
  async function exportDraft() {
    if (!draft || hasError) return;
    const markdown = draftToMarkdown(draft, template);
    try {
      await navigator.clipboard.writeText(markdown);
      setToast('已复制 Markdown，可粘贴到文档或剪映脚本');
    } catch {
      const file = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${topic.id}-draft.md`;
      link.click();
      URL.revokeObjectURL(url);
      setToast('浏览器未允许复制，已下载 Markdown 文件');
    }
  }

  return <section>
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><div className="mb-1 text-[12px] text-muted">今日清单 / 编辑器</div><h1 className="text-[20px] font-semibold">{topic.title}</h1><p className="mt-1 text-[12px] text-muted">{template.name} · {template.desc}</p></div>
      <button className="btn-secondary" onClick={onBack}>返回清单</button>
    </div>
    <div className="grid gap-5 lg:grid-cols-9">
      <div className="min-w-0 space-y-4 lg:col-span-5">
        <div className="section-panel">
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3"><h2 className="section-heading">按模板填空</h2><span className="text-[12px] text-muted">{template.fields.length} 个字段</span></div>
          {loading ? <div className="py-16 text-center text-[13px] text-muted" role="status">正在按模板填入…</div> : template.fields.map((field) => {
            const value = draft?.blocks[field.key] ?? '';
            const count = Array.from(value).length;
            const over = field.max !== undefined && count > field.max;
            const under = field.min !== undefined && count > 0 && count < field.min;
            return <div key={field.key} className="mb-4 last:mb-0">
              <div className="mb-1 flex items-center justify-between gap-3"><label htmlFor={`field-${field.key}`} className="font-medium">{field.label} {field.required && <span className="text-brand">*</span>}</label><span className={`num text-[12px] ${over ? 'text-red-600' : 'text-muted'}`}>{count}{field.max ? ` / ${field.max}` : ' 字'}</span></div>
              <textarea id={`field-${field.key}`} className={`input min-h-[72px] w-full resize-y py-2 ${over ? 'border-red-500 focus:border-red-500' : ''}`} rows={field.type === 'list' ? 4 : 3} value={value} onChange={(event) => updateBlock(field.key, event.target.value)} placeholder={field.hint || '在这里填写'} aria-invalid={over || (field.required && !value.trim())} />
              <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px]"><span className="text-muted">{field.hint}</span>{field.required && !value.trim() && <span className="text-red-600">必填</span>}{over && <span className="text-red-600">超出上限 {count - field.max!} 字</span>}{under && <span className="text-amber-700">建议至少 {field.min} 字</span>}</div>
            </div>;
          })}
        </div>
        {bannedHits.length > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] text-amber-800"><span className="font-medium">命中账号禁忌词：</span>{bannedHits.join('、')}。可在「账号设置」里调整禁忌词。</div>}
        <div className="rounded-md border border-line bg-[#fafafa] px-4 py-3 text-[12px] text-muted"><span className="font-medium text-ink">平台约束</span><div>抖音标题 ≤30 字 · 话题 ≤5 个 · 不引流、不写海外模型名</div><div className="mt-1">账号语气：{profile.tone} · 资源：{profile.resources || '未填写'}</div></div>
      </div>
      <div className="min-w-0 lg:col-span-4"><div className="section-panel lg:sticky lg:top-5"><div className="mb-3 border-b border-line pb-3"><h2 className="section-heading">实时预览</h2><p className="mt-0.5 text-[11px] text-muted">选择标题后，右侧同步显示最终稿</p></div>
        <fieldset disabled={!draft || loading} className="mb-5 space-y-2"><legend className="mb-2 text-[12px] font-medium">标题版本 <span className="font-normal text-muted">（抖音建议 ≤30 字）</span></legend>{draft?.titles.map((title, index) => <label key={index} className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-[12px] ${draft.selectedTitle === index ? 'border-brand bg-blue-50' : 'border-line'}`}><input type="radio" name="draft-title" className="mt-0.5 accent-brand" checked={draft.selectedTitle === index} onChange={() => setDraft((current) => current && ({ ...current, selectedTitle: index }))} /><span>{title} <span className={Array.from(title).length > 30 ? 'text-red-600' : 'text-muted'}>({Array.from(title).length}/30)</span></span></label>)}</fieldset>
        {draft && !loading && <div className="border-t border-line pt-4"><h2 className="mb-5 text-[20px] font-semibold leading-[1.5]">{draft.titles[draft.selectedTitle]}</h2>{template.fields.map((field) => <div key={field.key} className="mb-5"><div className="mb-1 text-[12px] text-muted">{field.label}</div>{field.type === 'list' ? <ul className="list-disc space-y-1 pl-5 text-[15px] leading-[1.6]">{(draft.blocks[field.key] ?? '').split('\n').filter(Boolean).map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="whitespace-pre-wrap text-[15px] leading-[1.6]">{draft.blocks[field.key] || '（待填写）'}</p>}</div>)}</div>}
      </div></div>
    </div>
    <div className="sticky bottom-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border border-line bg-white px-4 py-3"><div className="text-[12px] text-muted">请核查事实、来源与语气后再发布。</div><div className="flex items-center gap-2"><button className="btn-secondary" onClick={generate} disabled={loading}>生成初稿</button><button className="btn-primary" onClick={exportDraft} disabled={loading || hasError}>导出</button></div></div>
    {toast && <div role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-md border border-line bg-white px-4 py-2 text-[13px]">{toast}</div>}
  </section>;
}
