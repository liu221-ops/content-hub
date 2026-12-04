import { useState } from 'react';
import type { Profile, ScriptProject } from '../data/entities';
import type { FieldType, Template, TemplateField } from '../types';
import { FACTOR_META } from '../lib/score';

type SettingsProps = {
  profile: Profile;
  templates: Template[];
  projects: ScriptProject[];
  onChange: (value: Profile) => void;
  onTemplateSave: (template: Template) => void;
};

const fieldTypes: { value: FieldType; label: string }[] = [
  { value: 'text', label: '单行' },
  { value: 'textarea', label: '多行' },
  { value: 'list', label: '列表' },
];

function newTemplate(): Template {
  return {
    id: `custom_${Date.now().toString(36)}`,
    name: '',
    desc: '',
    platforms: ['抖音'],
    fields: [
      { key: 'hook', label: '开头钩子', type: 'text', required: true },
      { key: 'body', label: '主体内容', type: 'textarea', required: true },
      { key: 'cta', label: '结尾动作', type: 'text', required: true },
    ],
  };
}

function TemplateEditorDialog({ template, isNew, onClose, onSave }: { template: Template; isNew: boolean; onClose: () => void; onSave: (template: Template) => void }) {
  const [draft, setDraft] = useState<Template>(() => ({ ...template, fields: template.fields.map((field) => ({ ...field })) }));
  const [platformsText, setPlatformsText] = useState(template.platforms.join('、'));
  const [error, setError] = useState('');

  function updateField(index: number, patch: Partial<TemplateField>) {
    setDraft((current) => ({ ...current, fields: current.fields.map((field, i) => i === index ? { ...field, ...patch } : field) }));
  }

  function addField() {
    const key = `field_${draft.fields.length + 1}_${Date.now().toString(36).slice(-4)}`;
    setDraft((current) => ({ ...current, fields: [...current.fields, { key, label: '', type: 'text' }] }));
  }

  function submit() {
    const name = draft.name.trim();
    if (!name) { setError('请填写模板名称'); return; }
    const platforms = platformsText.split(/[、,，/\s]+/).map((item) => item.trim()).filter(Boolean);
    const fields = draft.fields
      .filter((field) => field.label.trim())
      .map((field) => ({ ...field, label: field.label.trim(), hint: field.hint?.trim() || undefined }));
    if (fields.length === 0) { setError('至少保留一个字段'); return; }
    onSave({ ...draft, name, desc: draft.desc.trim(), platforms: platforms.length ? platforms : ['抖音'], fields });
  }

  return <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 px-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="template-editor-title" className="max-h-[86vh] w-full max-w-[620px] overflow-y-auto rounded-md border border-line bg-white p-5 text-ink">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="template-editor-title" className="text-[16px] font-semibold">{isNew ? '新建模板' : '编辑模板'}</h2><p className="mt-1 text-[12px] text-muted">字段决定编辑器里的输入项与导出结构，按段落顺序排列。</p></div>
        <button className="text-xl leading-none text-muted" onClick={onClose} aria-label="关闭模板编辑">×</button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-[12px] text-muted">模板名称
          <input className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.name} placeholder="例如：痛点三连问" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label className="text-[12px] text-muted">适用平台（用、分隔）
          <input className="input mt-1 h-9 w-full text-[13px] text-ink" value={platformsText} placeholder="抖音、小红书" onChange={(event) => setPlatformsText(event.target.value)} />
        </label>
      </div>
      <label className="mt-3 block text-[12px] text-muted">结构说明
        <textarea className="input mt-1 min-h-[64px] w-full resize-y py-2 text-[13px] text-ink" value={draft.desc} placeholder="一句话说明这条模板的段落逻辑和适用场景" onChange={(event) => setDraft({ ...draft, desc: event.target.value })} />
      </label>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[12px] font-medium">字段 <span className="num ml-1 text-[11px] font-normal text-muted">{draft.fields.length}</span></span>
        <button className="btn-secondary h-7 px-2 text-[11px]" onClick={addField}>+ 添加字段</button>
      </div>
      <div className="mt-2 space-y-2">
        {draft.fields.map((field, index) => <div key={field.key} className="rounded-md border border-line bg-[#fafafa] p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="num w-5 shrink-0 text-[11px] text-muted">{String(index + 1).padStart(2, '0')}</span>
            <input className="input h-8 min-w-[120px] flex-1 text-[12px] text-ink" value={field.label} placeholder="字段名称，如：开头钩子" onChange={(event) => updateField(index, { label: event.target.value })} aria-label={`字段 ${index + 1} 名称`} />
            <select className="input h-8 w-[76px] text-[12px] text-ink" value={field.type} onChange={(event) => updateField(index, { type: event.target.value as FieldType })} aria-label={`字段 ${index + 1} 类型`}>{fieldTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select>
            <button className="text-[12px] text-muted hover:text-red-600" onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, i) => i !== index) })} disabled={draft.fields.length <= 1} aria-label={`删除字段 ${index + 1}`}>删除</button>
          </div>
          <input className="input mt-2 h-8 w-full text-[12px] text-ink" value={field.hint ?? ''} placeholder="填写提示（可选），如：不超过 12 字" onChange={(event) => updateField(index, { hint: event.target.value })} aria-label={`字段 ${index + 1} 提示`} />
        </div>)}
      </div>

      {error && <p className="mt-3 text-[12px] text-red-600" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>取消</button><button className="btn-primary" onClick={submit}>保存模板</button></div>
    </div>
  </div>;
}

export function Settings({ profile, templates, projects, onChange, onTemplateSave }: SettingsProps) {
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<{ template: Template; isNew: boolean } | null>(null);

  function addTag() {
    const value = tag.trim();
    if (value && !profile.banned.includes(value)) onChange({ ...profile, banned: [...profile.banned, value] });
    setTag('');
  }

  function usageOf(templateId: string) {
    const used = projects.filter((project) => project.templateId === templateId);
    return {
      total: used.length,
      draft: used.filter((project) => project.status === 'draft').length,
      scheduled: used.filter((project) => project.status === 'scheduled').length,
      shot: used.filter((project) => project.status === 'shot').length,
    };
  }

  const totalWeight = FACTOR_META.reduce((sum, item) => sum + (profile.weights[item.key] ?? 0), 0);

  return <section className="space-y-5">
    <div>
      <h1 className="text-[20px] font-semibold">设置</h1>
      <p className="mt-1 text-[13px] text-muted">这里的定位、禁忌词、资源与权重会直接参与今日候选的过滤、打分和推荐理由。</p>
    </div>

    <div className="section-panel">
      <h2 className="section-heading mb-4 border-b border-line pb-3">账号定位</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {([['domain', '领域'], ['audience', '受众'], ['tone', '语气']] as const).map(([key, label]) => (
          <label key={key} className="text-[12px] text-muted">{label}
            <input className="input mt-1 w-full text-[13px] text-ink" value={profile[key]} onChange={(event) => onChange({ ...profile, [key]: event.target.value })} />
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-[12px] text-muted sm:col-span-2">可支配资源
          <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如：一人一机，可录屏，不外拍" value={profile.resources} onChange={(event) => onChange({ ...profile, resources: event.target.value })} />
        </label>
        <label className="text-[12px] text-muted">单条工时上限（分钟，0 为不限）
          <input className="input mt-1 w-full text-[13px] text-ink" inputMode="numeric" value={profile.durationLimit || ''} placeholder="例如 120" onChange={(event) => onChange({ ...profile, durationLimit: Math.max(0, Number(event.target.value) || 0) })} />
        </label>
      </div>
      <div className="mt-4 text-[12px] text-muted">禁忌词 <span className="ml-1">回车添加，命中后候选直接标为不符合</span></div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {profile.banned.map((word) => <span key={word} className="rounded border border-line bg-[#fafafa] px-2 py-1 text-[12px]">{word}
          <button className="ml-1.5 text-muted hover:text-red-600" aria-label={`移除${word}`} onClick={() => onChange({ ...profile, banned: profile.banned.filter((item) => item !== word) })}>×</button>
        </span>)}
        <input className="input h-8 w-32" placeholder="添加词语" value={tag} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } }} />
      </div>
    </div>

    <div className="section-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <h2 className="section-heading">模板库 <span className="num ml-1 text-[12px] font-normal text-muted">{templates.length}</span></h2>
        <button className="btn-secondary" onClick={() => setEditing({ template: newTemplate(), isNew: true })}>+ 新建模板</button>
      </div>
      <p className="mb-3 text-[12px] text-muted">模板决定生成脚本的字段和段落结构，修改后对之后生成的脚本生效；已生成的草稿内容不受影响。使用次数按脚本项目实时统计。</p>
      <div className="grid gap-2 sm:grid-cols-2">{templates.map((template) => {
        const usage = usageOf(template.id);
        return <div key={template.id} className="rounded-md border border-line bg-[#fafafa] p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-medium">{template.name}</h3>
              <div className="mt-0.5 text-[11px] text-muted">{template.platforms.join(' / ')} · {template.fields.length} 个字段</div>
            </div>
            <button className="btn-secondary h-7 shrink-0 px-2 text-[11px]" onClick={() => setEditing({ template, isNew: false })} aria-label={`编辑${template.name}`}>编辑</button>
          </div>
          <p className="mt-1 min-h-[34px] text-[12px] leading-[1.5] text-muted">{template.desc || '暂无结构说明'}</p>
          <div className="mt-2 border-t border-line pt-2 text-[11px] text-muted">
            {usage.total === 0 ? '暂未被采用' : <>采用 <b className="num font-medium text-ink">{usage.total}</b> 次 · 草稿 <span className="num">{usage.draft}</span> · 已排期 <span className="num">{usage.scheduled}</span> · 已拍 <span className="num">{usage.shot}</span></>}
          </div>
        </div>;
      })}</div>
    </div>

    <div className="section-panel">
      <h2 className="section-heading mb-1">打分权重</h2>
      <p className="mb-4 text-[12px] text-muted">权重实时参与今日候选打分；分项缺少数据时该因子不参与，候选用「待评估」提示。</p>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {FACTOR_META.map((item) => (
          <label key={item.key} className="flex items-center gap-3 text-[12px]">
            <span className="w-16 shrink-0">{item.label}</span>
            <input
              type="range"
              min="0"
              max="40"
              value={profile.weights[item.key] ?? 0}
              onChange={(event) => onChange({ ...profile, weights: { ...profile.weights, [item.key]: Number(event.target.value) } })}
              className="min-w-0 flex-1 accent-brand"
            />
            <span className="num w-6 text-right text-muted">{profile.weights[item.key] ?? 0}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span>{FACTOR_META.map((item) => item.hint).join(' · ')}</span>
        <span className="num">当前权重合计 {totalWeight}</span>
      </div>
    </div>

    {editing && <TemplateEditorDialog key={editing.template.id} template={editing.template} isNew={editing.isNew} onClose={() => setEditing(null)} onSave={(next) => { onTemplateSave(next); setEditing(null); }} />}
  </section>;
}
