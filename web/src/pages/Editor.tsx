import { useState } from 'react';
import type { Profile, ScriptProject } from '../data/entities';
import type { Draft, ShootingShot, Template } from '../types';
import { generateDraft } from '../lib/generate';
import { draftToMarkdown } from '../lib/export';

function scriptSimilarity(project: ScriptProject, template: Template) {
  const current = project.draft;
  const initial = project.initialDraft;
  let changedWeight = 0;
  if (current.selectedTitle !== initial.selectedTitle || current.titles.some((title, index) => title !== initial.titles[index])) changedWeight += 10;
  if ((current.coverText ?? '') !== (initial.coverText ?? '')) changedWeight += 10;
  const blockWeight = 50 / Math.max(template.fields.length, 1);
  for (const field of template.fields) {
    if ((current.blocks[field.key] ?? '') !== (initial.blocks[field.key] ?? '')) changedWeight += blockWeight;
  }
  const currentShots = current.shots ?? [];
  const initialShots = initial.shots ?? [];
  const shotKeys: (keyof Omit<ShootingShot, 'id'>)[] = ['time', 'visual', 'line', 'caption'];
  const shotWeight = 30 / Math.max(currentShots.length * shotKeys.length, 1);
  currentShots.forEach((shot, index) => {
    for (const key of shotKeys) if (shot[key] !== initialShots[index]?.[key]) changedWeight += shotWeight;
  });
  return Math.max(0, Math.round(100 - changedWeight));
}

export function Editor({ project, template, profile, onChange, onBack }: { project: ScriptProject; template: Template; profile: Profile; onChange: (project: ScriptProject) => void; onBack: () => void }) {
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const draft = project.draft;
  const topic = project.topic;

  function updateDraft(next: Draft) {
    onChange({ ...project, draft: next, updatedAt: new Date().toISOString() });
  }
  function updateBlock(key: string, value: string) {
    updateDraft({ ...draft, blocks: { ...draft.blocks, [key]: value } });
  }
  function updateTitle(index: number, value: string) {
    const titles = [...draft.titles] as Draft['titles'];
    titles[index] = value;
    updateDraft({ ...draft, titles });
  }
  function updateShot(id: string, key: keyof Omit<ShootingShot, 'id'>, value: string) {
    updateDraft({ ...draft, shots: (draft.shots ?? []).map((shot) => shot.id === id ? { ...shot, [key]: value } : shot) });
  }
  function generate() {
    setLoading(true);
    setToast('');
    window.setTimeout(() => {
      updateDraft(generateDraft(topic, template));
      setLoading(false);
      setToast('已按模板重新生成，可继续编辑');
    }, 700);
  }

  const hasError = Array.from(draft.titles[draft.selectedTitle]).length > 30 || template.fields.some((field) => {
    const value = draft.blocks[field.key] ?? '';
    return (field.required && !value.trim()) || (field.max !== undefined && Array.from(value).length > field.max);
  });
  const draftText = [draft.titles[draft.selectedTitle], ...Object.values(draft.blocks)].join('\n');
  const bannedHits = profile.banned.filter((word) => word && draftText.includes(word));
  const similarity = scriptSimilarity(project, template);

  async function exportDraft() {
    if (hasError) return;
    const markdown = draftToMarkdown(draft, template);
    try {
      await navigator.clipboard.writeText(markdown);
      setToast('已复制完整 Markdown 拍摄稿');
    } catch {
      const file = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${project.id}-shooting-script.md`;
      link.click();
      URL.revokeObjectURL(url);
      setToast('浏览器未允许复制，已下载 Markdown 文件');
    }
  }

  return <section className="mx-auto max-w-[1280px]">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><div className="mb-1 text-[12px] text-muted">脚本项目 / 自动保存</div><h1 className="text-[20px] font-semibold">{topic.title}</h1><p className="mt-1 text-[12px] text-muted">{template.name} · {template.desc}</p></div>
      <button className="btn-secondary" onClick={onBack}>返回爆款池</button>
    </div>

    <div className="grid gap-5 lg:grid-cols-9">
      <div className="min-w-0 space-y-4 lg:col-span-5">
        <div className="section-panel">
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3"><h2 className="section-heading">发布包装</h2><span className="text-[11px] text-muted">修改会实时写入当前项目</span></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[12px] text-muted sm:col-span-2">封面文案<input aria-label="封面文案" className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.coverText ?? ''} onChange={(event) => updateDraft({ ...draft, coverText: event.target.value })} /></label>
            <label className="text-[12px] text-muted">目标时长<input aria-label="目标时长" className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.targetDuration ?? ''} onChange={(event) => updateDraft({ ...draft, targetDuration: event.target.value })} /></label>
          </div>
        </div>

        <div className="section-panel">
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3"><h2 className="section-heading">脚本内容</h2><span className="text-[12px] text-muted">{template.fields.length} 个可编辑元素</span></div>
          {loading ? <div className="py-16 text-center text-[13px] text-muted" role="status">正在按模板重新生成…</div> : template.fields.map((field) => {
            const value = draft.blocks[field.key] ?? '';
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

        <div className="section-panel">
          <div className="mb-4 border-b border-line pb-3"><h2 className="section-heading">分镜拍摄稿</h2><p className="mt-1 text-[11px] text-muted">时间、画面、台词和字幕都可按你的实际拍摄方式修改。</p></div>
          <div className="space-y-3">{(draft.shots ?? []).map((shot, index) => <div key={shot.id} className="rounded-md border border-line bg-[#fafafa] p-3">
            <div className="mb-3 flex items-center justify-between gap-3"><span className="font-medium">镜头 {index + 1}</span><input aria-label={`镜头 ${index + 1} 时间`} className="input h-8 w-32" value={shot.time} onChange={(event) => updateShot(shot.id, 'time', event.target.value)} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] text-muted">画面 / 动作<textarea aria-label={`镜头 ${index + 1} 画面`} className="input mt-1 min-h-[76px] w-full resize-y py-2 text-ink" value={shot.visual} onChange={(event) => updateShot(shot.id, 'visual', event.target.value)} /></label>
              <label className="text-[11px] text-muted">台词<textarea aria-label={`镜头 ${index + 1} 台词`} className="input mt-1 min-h-[76px] w-full resize-y py-2 text-ink" value={shot.line} onChange={(event) => updateShot(shot.id, 'line', event.target.value)} /></label>
              <label className="text-[11px] text-muted sm:col-span-2">字幕 / 动效<input aria-label={`镜头 ${index + 1} 字幕`} className="input mt-1 h-9 w-full text-ink" value={shot.caption} onChange={(event) => updateShot(shot.id, 'caption', event.target.value)} /></label>
            </div>
          </div>)}</div>
        </div>

        {bannedHits.length > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] text-amber-800"><span className="font-medium">命中账号禁忌词：</span>{bannedHits.join('、')}。可在「账号设置」里调整。</div>}
        <div className="rounded-md border border-line bg-[#fafafa] px-4 py-3 text-[12px] text-muted"><span className="font-medium text-ink">账号策略</span><div>抖音标题 ≤30 字 · 不引流、不写海外模型名</div><div className="mt-1">语气：{profile.tone} · 资源：{profile.resources || '未填写'}</div></div>
      </div>

      <div className="min-w-0 space-y-4 lg:col-span-4">
        {project.sourceWorkId && <div className="section-panel">
          <div className="flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-medium">脚本元素相似度</h2><p className="mt-1 text-[11px] text-muted">按标题、封面、内容字段和分镜元素的修改程度估算</p></div><span className="num text-[28px] font-semibold text-brand">{similarity}%</span></div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${similarity}%` }} /></div>
          <p className="mt-2 text-[10px] leading-4 text-muted">仅反馈脚本元素的保留程度，不代表成片相似度、播放表现或爆款概率。</p>
        </div>}
        <div className="section-panel lg:sticky lg:top-5">
          <div className="mb-3 border-b border-line pb-3"><h2 className="section-heading">实时预览</h2><p className="mt-0.5 text-[11px] text-muted">标题、正文与分镜同步更新</p></div>
          <fieldset disabled={loading} className="mb-5 space-y-2"><legend className="mb-2 text-[12px] font-medium">标题版本 <span className="font-normal text-muted">（可编辑，≤30 字）</span></legend>{draft.titles.map((title, index) => <div key={index} className={`flex items-center gap-2 rounded border p-2 text-[12px] ${draft.selectedTitle === index ? 'border-brand bg-blue-50' : 'border-line'}`}><input type="radio" aria-label={`选择标题 ${index + 1}`} name="draft-title" className="shrink-0 accent-brand" checked={draft.selectedTitle === index} onChange={() => updateDraft({ ...draft, selectedTitle: index })} /><input aria-label={`标题版本 ${index + 1}`} className="min-w-0 flex-1 bg-transparent outline-none" value={title} onChange={(event) => updateTitle(index, event.target.value)} /><span className={`num shrink-0 text-[10px] ${Array.from(title).length > 30 ? 'text-red-600' : 'text-muted'}`}>{Array.from(title).length}/30</span></div>)}</fieldset>
          <div className="border-t border-line pt-4"><div className="mb-2 inline-block rounded bg-[#202732] px-3 py-2 text-[13px] font-medium text-white">{draft.coverText || '封面文案待填写'}</div><h2 className="mb-2 text-[20px] font-semibold leading-[1.5]">{draft.titles[draft.selectedTitle] || '标题待填写'}</h2><div className="mb-5 text-[11px] text-muted">目标时长：{draft.targetDuration || '待填写'}</div>{template.fields.map((field) => <div key={field.key} className="mb-5"><div className="mb-1 text-[12px] text-muted">{field.label}</div>{field.type === 'list' ? <ul className="list-disc space-y-1 pl-5 text-[14px] leading-[1.6]">{(draft.blocks[field.key] ?? '').split('\n').filter(Boolean).map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="whitespace-pre-wrap text-[14px] leading-[1.6]">{draft.blocks[field.key] || '（待填写）'}</p>}</div>)}<div className="border-t border-line pt-4"><div className="mb-2 text-[12px] font-medium">分镜预览</div>{(draft.shots ?? []).map((shot) => <div key={shot.id} className="mb-3 rounded bg-[#fafafa] p-2 text-[11px] leading-5"><span className="num text-brand">{shot.time}</span><p className="mt-1 text-ink">{shot.line}</p><p className="text-muted">{shot.visual}</p></div>)}</div></div>
        </div>
      </div>
    </div>
    <div className="sticky bottom-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border border-line bg-white px-4 py-3"><div className="text-[12px] text-muted">已自动保存 · 可刷新后继续编辑 · 发布前请核查事实与来源</div><div className="flex items-center gap-2"><button className="btn-secondary" onClick={generate} disabled={loading}>重新生成</button><button className="btn-primary" onClick={exportDraft} disabled={loading || hasError}>导出完整拍摄稿</button></div></div>
    {toast && <div role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-md border border-line bg-white px-4 py-2 text-[13px]">{toast}</div>}
  </section>;
}
