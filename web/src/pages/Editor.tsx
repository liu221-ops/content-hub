import { useEffect, useState } from 'react';
import type { ParagraphKind, ParagraphMeta, Profile, ScriptProject } from '../data/entities';
import type { Draft, ShootingShot, Template } from '../types';
import { generateDraft } from '../lib/generate';
import { draftSignature, formatDateTime } from '../lib/draft';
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

// 证据类字段默认标为已知事实，其余默认标为建议 / 判断
const FACT_FIELDS = new Set(['evidence', 'numbers', 'result', 'task', 'steps']);

function defaultMeta(key: string, hasSource: boolean): ParagraphMeta {
  const kind: ParagraphKind = FACT_FIELDS.has(key) ? 'fact' : 'suggestion';
  return { kind, sourceIndex: kind === 'fact' && hasSource ? 0 : undefined };
}

function defaultPrep(profile: Profile) {
  return {
    crew: `出镜：你本人\n拍摄：${profile.resources || '一人一机'}`,
    materials: '设备：手机或相机、麦克风\n素材：真实任务所需的原始材料\n道具：按分镜逐条补充',
  };
}

function toSeconds(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 导出前检查：时间码格式、相邻镜头是否连续、总时长 */
function checkShots(shots: ShootingShot[]) {
  const issues: string[] = [];
  let previousEnd: number | null = null;
  shots.forEach((shot, index) => {
    const match = /^(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})$/.exec(shot.time.trim());
    if (!match) {
      issues.push(`镜头 ${index + 1} 时间码格式应为 00:00–00:05`);
      previousEnd = null;
      return;
    }
    const start = toSeconds(match[1]);
    const end = toSeconds(match[2]);
    if (start === null || end === null || end <= start) {
      issues.push(`镜头 ${index + 1} 结束时间需大于开始时间`);
      return;
    }
    if (previousEnd !== null && start !== previousEnd) {
      issues.push(start > previousEnd
        ? `镜头 ${index + 1} 与上一镜之间有 ${start - previousEnd} 秒空档`
        : `镜头 ${index + 1} 与上一镜重叠 ${previousEnd - start} 秒`);
    }
    previousEnd = end;
  });
  return { issues, totalSeconds: previousEnd };
}

type SectionKey = 'content' | 'shots' | 'publish' | 'prep' | 'sources' | 'check';

export function Editor({ project, template, profile, onChange, onBack }: { project: ScriptProject; template: Template; profile: Profile; onChange: (project: ScriptProject) => void; onBack: () => void }) {
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const [activeSection, setActiveSection] = useState<SectionKey>('content');
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const draft = project.draft;
  const topic = project.topic;
  const prep = project.prep ?? defaultPrep(profile);

  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setPreviewOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen]);

  function metaOf(key: string): ParagraphMeta {
    return project.paragraphMeta?.[key] ?? defaultMeta(key, topic.sources.length > 0);
  }
  function updateMeta(key: string, patch: Partial<ParagraphMeta>) {
    onChange({ ...project, paragraphMeta: { ...project.paragraphMeta, [key]: { ...metaOf(key), ...patch } }, updatedAt: new Date().toISOString() });
  }
  function updatePrep(patch: Partial<{ crew: string; materials: string }>) {
    onChange({ ...project, prep: { ...prep, ...patch }, updatedAt: new Date().toISOString() });
  }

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
  function updateShot(id: string, key: keyof Omit<ShootingShot, 'id' | 'extras'>, value: string) {
    updateDraft({ ...draft, shots: (draft.shots ?? []).map((shot) => shot.id === id ? { ...shot, [key]: value } : shot) });
  }
  function updateShotExtra(id: string, columnId: string, value: string) {
    updateDraft({ ...draft, shots: (draft.shots ?? []).map((shot) => shot.id === id ? { ...shot, extras: { ...(shot.extras ?? {}), [columnId]: value } } : shot) });
  }
  function addShot() {
    const list = draft.shots ?? [];
    const last = list[list.length - 1];
    let next = '00:00–00:05';
    if (last) {
      const match = /^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})$/.exec(last.time.trim());
      if (match) {
        const end = Number(match[3]) * 60 + Number(match[4]);
        const pad = (input: number) => String(input).padStart(2, '0');
        const format = (seconds: number) => `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
        next = `${format(end)}–${format(end + 5)}`;
      }
    }
    updateDraft({ ...draft, shots: [...list, { id: `shot_${Date.now().toString(36)}`, time: next, visual: '', line: '', caption: '' }] });
  }
  function removeShot(id: string) {
    updateDraft({ ...draft, shots: (draft.shots ?? []).filter((shot) => shot.id !== id) });
  }
  function addShotColumn() {
    const columns = draft.shotColumns ?? [];
    updateDraft({ ...draft, shotColumns: [...columns, { id: `col_${Date.now().toString(36)}`, label: `自定义列 ${columns.length + 1}` }] });
  }
  function updateShotColumnLabel(id: string, label: string) {
    updateDraft({ ...draft, shotColumns: (draft.shotColumns ?? []).map((column) => column.id === id ? { ...column, label } : column) });
  }
  function removeShotColumn(id: string) {
    updateDraft({ ...draft, shotColumns: (draft.shotColumns ?? []).filter((column) => column.id !== id) });
  }
  function generate() {
    setLoading(true);
    setToast('');
    window.setTimeout(() => {
      updateDraft(generateDraft(topic, template, profile));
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
  const checks = checkShots(draft.shots ?? []);
  const hasFinal = Boolean(project.finalDraft);
  const changedAfterFinal = hasFinal && project.finalDraft ? draftSignature(project.finalDraft) !== draftSignature(draft) : false;

  const sections: { key: SectionKey; label: string; desc: string; badge: string }[] = [
    { key: 'content', label: '脚本内容', desc: '标题与正文段落', badge: `${template.fields.length} 项` },
    { key: 'shots', label: '分镜拍摄稿', desc: '时间、画面、台词、字幕', badge: `${draft.shots?.length ?? 0} 镜` },
    { key: 'publish', label: '发布包装', desc: '封面、时长、构图', badge: '' },
    { key: 'prep', label: '拍摄准备', desc: '人员与物料', badge: '' },
    { key: 'sources', label: '参考来源', desc: '主题素材与相似度', badge: `${topic.sources.length} 条` },
    { key: 'check', label: '导出检查', desc: '时间码、总时长、资源', badge: checks.issues.length ? `${checks.issues.length} 处待修` : '通过' },
  ];

  function finalize() {
    if (hasError) return;
    const now = new Date().toISOString();
    const snapshot: Draft = {
      ...draft,
      titles: [...draft.titles] as Draft['titles'],
      blocks: { ...draft.blocks },
      shots: draft.shots?.map((shot) => ({ ...shot })),
    };
    onChange({ ...project, finalDraft: snapshot, finalizedAt: now, updatedAt: now });
    setToast('已保留当前内容为最终确认版本');
  }

  function unfinalize() {
    onChange({ ...project, finalDraft: undefined, finalizedAt: undefined, updatedAt: new Date().toISOString() });
    setToast('已恢复为未确认状态');
  }

  async function exportDraft() {
    if (hasError) return;
    if (checks.issues.length > 0 && !window.confirm(`时间码还有 ${checks.issues.length} 处问题，仍要导出吗？\n\n${checks.issues.slice(0, 4).join('\n')}`)) return;
    const meta = Object.fromEntries(template.fields.map((field) => [field.key, metaOf(field.key)]));
    const markdown = draftToMarkdown(draft, template, { sources: topic.sources, meta, prep });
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

  return <section className="mx-auto max-w-[1280px] pb-24">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded-full border border-line bg-[#fafafa] px-2 py-0.5 text-muted">{template.name}</span>
          {hasFinal ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700">已确认最终版本{project.finalizedAt ? ` · ${formatDateTime(project.finalizedAt)}` : ''}</span>
          ) : (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-700">未确认最终版本</span>
          )}
          {changedAfterFinal && <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-blue-700">确认后有修改</span>}
        </div>
        <h1 className="mt-1.5 text-[24px] font-semibold leading-[1.35] tracking-tight text-ink">{draft.titles[draft.selectedTitle] || topic.title}</h1>
        <p className="mt-1 line-clamp-1 text-[12px] text-muted">主题：{topic.title} · 更新于 {formatDateTime(project.updatedAt)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary" onClick={() => setPreviewOpen(true)} aria-haspopup="dialog">实时预览</button>
        <button className="btn-secondary" onClick={onBack}>返回我的草稿</button>
      </div>
    </div>

    <div className="grid items-start gap-5 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="脚本编辑分区" className="flex gap-1 overflow-x-auto lg:sticky lg:top-[72px] lg:flex-col">
        {sections.map((item, index) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setActiveSection(item.key)}
            aria-current={activeSection === item.key ? 'true' : undefined}
            className={`shrink-0 rounded-md border px-3 py-2 text-left transition lg:w-full ${activeSection === item.key ? 'border-line bg-white shadow-sm' : 'border-transparent text-muted hover:bg-white/60 hover:text-ink'}`}
          >
            <div className="flex items-center gap-2">
              <span className="num text-[10px] text-muted">{String(index + 1).padStart(2, '0')}</span>
              <span className={`text-[12.5px] ${activeSection === item.key ? 'font-medium text-ink' : ''}`}>{item.label}</span>
            </div>
            <div className="mt-0.5 hidden text-[10px] text-muted lg:block">{item.desc}{item.badge ? ` · ${item.badge}` : ''}</div>
          </button>
        ))}
      </nav>

      <div className="min-w-0">
        {activeSection === 'content' && <div className="section-panel">
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3"><h2 className="section-heading">脚本内容</h2><span className="text-[12px] text-muted">{template.fields.length} 个可编辑元素</span></div>
          {bannedHits.length > 0 && <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-800"><span className="font-medium">命中账号禁忌词：</span>{bannedHits.join('、')}。可在「创作配置」里调整。</div>}
          {loading ? <div className="py-16 text-center text-[13px] text-muted" role="status">正在按模板重新生成…</div> : template.fields.map((field) => {
            const value = draft.blocks[field.key] ?? '';
            const count = Array.from(value).length;
            const over = field.max !== undefined && count > field.max;
            const under = field.min !== undefined && count > 0 && count < field.min;
            const meta = metaOf(field.key);
            return <div key={field.key} className="mb-4 last:mb-0">
              <div className="mb-1 flex items-center justify-between gap-3"><label htmlFor={`field-${field.key}`} className="font-medium">{field.label} {field.required && <span className="text-brand">*</span>}</label><span className={`num text-[12px] ${over ? 'text-red-600' : 'text-muted'}`}>{count}{field.max ? ` / ${field.max}` : ' 字'}</span></div>
              <textarea id={`field-${field.key}`} className={`input min-h-[72px] w-full resize-y py-2 ${over ? 'border-red-500 focus:border-red-500' : ''}`} rows={field.type === 'list' ? 4 : 3} value={value} onChange={(event) => updateBlock(field.key, event.target.value)} placeholder={field.hint || '在这里填写'} aria-invalid={over || (field.required && !value.trim())} />
              <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px]"><span className="text-muted">{field.hint}</span>{field.required && !value.trim() && <span className="text-red-600">必填</span>}{over && <span className="text-red-600">超出上限 {count - field.max!} 字</span>}{under && <span className="text-amber-700">建议至少 {field.min} 字</span>}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-muted">判断类型</span>
                <div className="flex overflow-hidden rounded border border-line">
                  <button type="button" aria-pressed={meta.kind === 'fact'} onClick={() => updateMeta(field.key, { kind: 'fact' })} className={`px-2 py-0.5 ${meta.kind === 'fact' ? 'bg-brand text-white' : 'bg-white text-muted hover:text-ink'}`}>已知事实</button>
                  <button type="button" aria-pressed={meta.kind === 'suggestion'} onClick={() => updateMeta(field.key, { kind: 'suggestion' })} className={`px-2 py-0.5 ${meta.kind === 'suggestion' ? 'bg-[#465468] text-white' : 'bg-white text-muted hover:text-ink'}`}>建议 / 判断</button>
                </div>
                <select aria-label={`${field.label}的来源`} className="input h-7 max-w-[260px] text-[11px]" value={meta.sourceIndex === undefined ? '' : String(meta.sourceIndex)} onChange={(event) => updateMeta(field.key, { sourceIndex: event.target.value === '' ? undefined : Number(event.target.value) })} disabled={topic.sources.length === 0}>
                  <option value="">{topic.sources.length === 0 ? '暂无可回指来源' : '不回指来源'}</option>
                  {topic.sources.map((source, index) => <option key={`${source.url}-${index}`} value={index}>{source.platform} · {source.title}</option>)}
                </select>
              </div>
            </div>;
          })}
        </div>}

        {activeSection === 'shots' && <div className="section-panel">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
            <div><h2 className="section-heading">分镜拍摄稿</h2><p className="mt-1 text-[11px] text-muted">按镜头逐行填写，时间码保持连续；可自行添加镜头和自定义列。</p></div>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn-secondary h-7 px-2 text-[11px]" onClick={addShot}>+ 添加镜头</button>
              <button type="button" className="btn-secondary h-7 px-2 text-[11px]" onClick={addShotColumn}>+ 添加列</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-line text-left text-[11px] text-muted">
                  <th className="w-10 px-2 py-2 font-medium">#</th>
                  <th className="w-[110px] px-2 py-2 font-medium">时间</th>
                  <th className="px-2 py-2 font-medium">画面 / 动作</th>
                  <th className="px-2 py-2 font-medium">台词</th>
                  <th className="px-2 py-2 font-medium">字幕 / 动效</th>
                  {(draft.shotColumns ?? []).map((column) => (
                    <th key={column.id} className="min-w-[120px] px-2 py-2 font-medium">
                      <div className="flex items-center gap-1">
                        <input aria-label={`自定义列名 ${column.label}`} className="min-w-0 flex-1 bg-transparent text-[11px] font-medium outline-none" value={column.label} onChange={(event) => updateShotColumnLabel(column.id, event.target.value)} />
                        <button type="button" className="shrink-0 text-muted hover:text-red-600" aria-label={`删除列 ${column.label}`} onClick={() => removeShotColumn(column.id)}>×</button>
                      </div>
                    </th>
                  ))}
                  <th className="w-8 px-1 py-2" />
                </tr>
              </thead>
              <tbody>
                {(draft.shots ?? []).map((shot, index) => (
                  <tr key={shot.id} className="border-b border-line align-top last:border-0">
                    <td className="num px-2 py-2 text-muted">{String(index + 1).padStart(2, '0')}</td>
                    <td className="px-2 py-2">
                      <input aria-label={`镜头 ${index + 1} 时间`} className="input h-8 w-full text-[12px]" value={shot.time} onChange={(event) => updateShot(shot.id, 'time', event.target.value)} />
                    </td>
                    <td className="px-2 py-2">
                      <textarea aria-label={`镜头 ${index + 1} 画面`} rows={2} className="input w-full resize-y py-1 text-[12px] text-ink" value={shot.visual} onChange={(event) => updateShot(shot.id, 'visual', event.target.value)} />
                    </td>
                    <td className="px-2 py-2">
                      <textarea aria-label={`镜头 ${index + 1} 台词`} rows={2} className="input w-full resize-y py-1 text-[12px] text-ink" value={shot.line} onChange={(event) => updateShot(shot.id, 'line', event.target.value)} />
                    </td>
                    <td className="px-2 py-2">
                      <textarea aria-label={`镜头 ${index + 1} 字幕`} rows={2} className="input w-full resize-y py-1 text-[12px] text-ink" value={shot.caption} onChange={(event) => updateShot(shot.id, 'caption', event.target.value)} />
                    </td>
                    {(draft.shotColumns ?? []).map((column) => (
                      <td key={column.id} className="px-2 py-2">
                        <textarea aria-label={`镜头 ${index + 1} ${column.label}`} rows={2} className="input w-full resize-y py-1 text-[12px] text-ink" value={shot.extras?.[column.id] ?? ''} onChange={(event) => updateShotExtra(shot.id, column.id, event.target.value)} />
                      </td>
                    ))}
                    <td className="px-1 py-2 align-top">
                      <button type="button" className="text-[12px] text-muted hover:text-red-600" aria-label={`删除镜头 ${index + 1}`} onClick={() => removeShot(shot.id)}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(draft.shots ?? []).length === 0 && <p className="mt-2 text-[12px] text-muted">还没有镜头，点「+ 添加镜头」开始写第一行。</p>}
        </div>}

        {activeSection === 'publish' && <div className="section-panel">
          <div className="mb-4 border-b border-line pb-3"><h2 className="section-heading">发布包装</h2><p className="mt-1 text-[11px] text-muted">封面文案、目标时长与构图会在导出稿和预览里一并带出。</p></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[12px] text-muted sm:col-span-2">封面文案<input aria-label="封面文案" className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.coverText ?? ''} onChange={(event) => updateDraft({ ...draft, coverText: event.target.value })} /></label>
            <label className="text-[12px] text-muted">目标时长<input aria-label="目标时长" className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.targetDuration ?? ''} onChange={(event) => updateDraft({ ...draft, targetDuration: event.target.value })} /></label>
            <label className="text-[12px] text-muted sm:col-span-3">封面构图<input aria-label="封面构图" className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.coverLayout ?? ''} onChange={(event) => updateDraft({ ...draft, coverLayout: event.target.value })} placeholder="主体放哪、文字压哪、截图/字幕怎么摆" /></label>
          </div>
        </div>}

        {activeSection === 'prep' && <div className="section-panel">
          <div className="mb-3 border-b border-line pb-3"><h2 className="section-heading">拍摄准备</h2><p className="mt-1 text-[11px] text-muted">人员与物料清单会随拍摄稿一起导出，可按实际条件修改。</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[11px] text-muted">人员安排<textarea aria-label="人员安排" className="input mt-1 min-h-[88px] w-full resize-y py-2 text-[13px] text-ink" value={prep.crew} onChange={(event) => updatePrep({ crew: event.target.value })} /></label>
            <label className="text-[11px] text-muted">物料清单<textarea aria-label="物料清单" className="input mt-1 min-h-[88px] w-full resize-y py-2 text-[13px] text-ink" value={prep.materials} onChange={(event) => updatePrep({ materials: event.target.value })} /></label>
          </div>
        </div>}

        {activeSection === 'sources' && <div className="space-y-4">
          <div className="section-panel">
            <div className="mb-2 border-b border-line pb-2"><h2 className="section-heading">主题参考来源</h2><p className="mt-0.5 text-[11px] text-muted">导出拍摄稿时会一并附上，发布前逐条核对。</p></div>
            {topic.sources.length > 0 ? <ul className="space-y-1.5 text-[12px] leading-5">{topic.sources.map((source, index) => <li key={`${source.url}-${index}`} className="flex items-start gap-1.5"><span className="mt-0.5 shrink-0 rounded border border-line bg-[#fafafa] px-1 text-[10px] text-muted">{source.platform}</span><a className="min-w-0 break-all text-brand hover:underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul> : <p className="text-[12px] text-muted">这条脚本没有关联来源，内容按当前账号定位与模板生成。</p>}
          </div>
          {project.sourceWorkId && <div className="section-panel">
            <div className="flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-medium">脚本元素相似度</h2><p className="mt-1 text-[11px] text-muted">按标题、封面、内容字段和分镜元素的修改程度估算</p></div><span className="num text-[28px] font-semibold text-brand">{similarity}%</span></div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${similarity}%` }} /></div>
            <p className="mt-2 text-[10px] leading-4 text-muted">仅反馈脚本元素的保留程度，不代表成片相似度、播放表现或爆款概率。</p>
          </div>}
        </div>}

        {activeSection === 'check' && <div className="space-y-4">
          <div className="section-panel">
            <div className="mb-3 border-b border-line pb-3"><h2 className="section-heading">导出前检查</h2><p className="mt-1 text-[11px] text-muted">核对时间码是否连续、总时长和拍摄资源，导出时会再确认一次。</p></div>
            <div className="grid gap-2 text-[12px] sm:grid-cols-3">
              <div className="rounded-md border border-line bg-[#fafafa] px-3 py-2">
                <div className="text-[11px] text-muted">时间码</div>
                <div className={`mt-0.5 font-medium ${checks.issues.length ? 'text-amber-700' : 'text-emerald-700'}`}>{checks.issues.length ? `${checks.issues.length} 处待修` : '连续'}</div>
              </div>
              <div className="rounded-md border border-line bg-[#fafafa] px-3 py-2">
                <div className="text-[11px] text-muted">总时长</div>
                <div className="num mt-0.5 font-medium text-ink">{checks.totalSeconds !== null ? `${checks.totalSeconds} 秒` : '待补'}<span className="ml-1 text-[10px] font-normal text-muted">目标 {draft.targetDuration || '待填'}</span></div>
              </div>
              <div className="rounded-md border border-line bg-[#fafafa] px-3 py-2">
                <div className="text-[11px] text-muted">拍摄资源</div>
                <div className={`mt-0.5 font-medium ${prep.crew.trim() && prep.materials.trim() ? 'text-emerald-700' : 'text-amber-700'}`}>{prep.crew.trim() && prep.materials.trim() ? '人员和物料已填' : '待补充'}</div>
              </div>
            </div>
            {checks.issues.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-amber-700">{checks.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
          </div>
          <div className="rounded-md border border-line bg-[#fafafa] px-4 py-3 text-[12px] text-muted"><span className="font-medium text-ink">账号策略</span><div>抖音标题 ≤30 字 · 不引流、不写海外模型名</div><div className="mt-1">语气：{profile.tone} · 资源：{profile.resources || '未填写'}</div><div className="mt-1">生成已应用：开场语气、结尾称呼、拍摄方式{profile.banned.length ? ` · 规避 ${profile.banned.length} 个禁忌词` : ''}</div></div>
        </div>}
      </div>
    </div>

    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white shadow-[0_-1px_0_rgba(15,23,42,0.04)]"><div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-end gap-2 px-4 py-2.5"><div className="flex flex-wrap items-center gap-2">{hasFinal ? <>{changedAfterFinal && <button className="btn-secondary" onClick={finalize} disabled={loading || hasError}>更新最终版本</button>}<button className="btn-secondary" onClick={unfinalize}>恢复为草稿</button></> : <button className="btn-secondary" onClick={finalize} disabled={loading || hasError}>标记为最终版本</button>}<button className="btn-secondary" onClick={generate} disabled={loading}>重新生成</button><button className="btn-primary" onClick={exportDraft} disabled={loading || hasError}>导出完整拍摄稿</button></div></div></div>

    {previewOpen && <>
      <div className="fixed inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setPreviewOpen(false)} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label="实时预览" className="fixed bottom-0 right-0 top-[53px] z-30 flex w-[92vw] flex-col border-l border-line bg-white shadow-2xl lg:w-[50vw] lg:min-w-[520px] lg:max-w-[780px]">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div><h2 className="section-heading">实时预览</h2><p className="mt-0.5 text-[11px] text-muted">标题、正文与分镜同步更新</p></div>
          <button type="button" className="text-[20px] leading-none text-muted hover:text-ink" onClick={() => setPreviewOpen(false)} aria-label="关闭实时预览">×</button>
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-4">
          <fieldset disabled={loading} className="mb-5 space-y-2"><legend className="mb-2 text-[12px] font-medium">标题版本 <span className="font-normal text-muted">（可编辑，≤30 字）</span></legend>{draft.titles.map((title, index) => <div key={index} className={`flex items-center gap-2 rounded border p-2 text-[12px] ${draft.selectedTitle === index ? 'border-brand bg-blue-50' : 'border-line'}`}><input type="radio" aria-label={`选择标题 ${index + 1}`} name="draft-title" className="shrink-0 accent-brand" checked={draft.selectedTitle === index} onChange={() => updateDraft({ ...draft, selectedTitle: index })} /><input aria-label={`标题版本 ${index + 1}`} className="min-w-0 flex-1 bg-transparent outline-none" value={title} onChange={(event) => updateTitle(index, event.target.value)} /><span className={`num shrink-0 text-[10px] ${Array.from(title).length > 30 ? 'text-red-600' : 'text-muted'}`}>{Array.from(title).length}/30</span></div>)}</fieldset>
          <div className="border-t border-line pt-4">
            <div className="mb-2 inline-block rounded bg-[#202732] px-3 py-2 text-[13px] font-medium text-white">{draft.coverText || '封面文案待填写'}</div>
            <h2 className="mb-2 text-[18px] font-semibold leading-[1.5]">{draft.titles[draft.selectedTitle] || '标题待填写'}</h2>
            <div className="mb-5 text-[11px] text-muted">目标时长：{draft.targetDuration || '待填写'}{draft.coverLayout ? ` · ${draft.coverLayout}` : ''}</div>
            {template.fields.map((field) => {
              const meta = metaOf(field.key);
              const source = meta.sourceIndex !== undefined ? topic.sources[meta.sourceIndex] : undefined;
              return <div key={field.key} className="mb-5">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                  <span>{field.label}</span>
                  <span className={`rounded border px-1 text-[10px] ${meta.kind === 'fact' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{meta.kind === 'fact' ? '已知事实' : '建议 / 判断'}</span>
                  {source && <span className="min-w-0 truncate text-[10px]">来源：{source.title}</span>}
                </div>
                {field.type === 'list' ? <ul className="list-disc space-y-1 pl-5 text-[13px] leading-[1.6]">{(draft.blocks[field.key] ?? '').split('\n').filter(Boolean).map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="whitespace-pre-wrap text-[13px] leading-[1.6]">{draft.blocks[field.key] || '（待填写）'}</p>}
              </div>;
            })}
            <div className="border-t border-line pt-4">
              <div className="mb-2 text-[12px] font-medium">分镜预览</div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[380px] border-collapse text-[11px]">
                  <thead><tr className="border-b border-line text-left text-[10px] text-muted"><th className="py-1.5 pr-2 font-medium">时间</th><th className="py-1.5 pr-2 font-medium">台词</th><th className="py-1.5 pr-2 font-medium">画面</th><th className="py-1.5 pr-2 font-medium">字幕</th>{(draft.shotColumns ?? []).map((column) => <th key={column.id} className="py-1.5 font-medium">{column.label}</th>)}</tr></thead>
                  <tbody>{(draft.shots ?? []).map((shot) => <tr key={shot.id} className="border-b border-line align-top last:border-0"><td className="num whitespace-nowrap py-1.5 pr-2 text-brand">{shot.time}</td><td className="py-1.5 pr-2 leading-5 text-ink">{shot.line}</td><td className="py-1.5 pr-2 leading-5 text-muted">{shot.visual}</td><td className="py-1.5 pr-2 leading-5 text-muted">{shot.caption}</td>{(draft.shotColumns ?? []).map((column) => <td key={column.id} className="py-1.5 leading-5 text-muted">{shot.extras?.[column.id] || '—'}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>}

    {toast && <div role="status" title="点击关闭" onClick={() => setToast('')} className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 cursor-pointer rounded-md border border-line bg-white px-4 py-2 text-[13px] shadow-md">{toast}</div>}
  </section>;
}
