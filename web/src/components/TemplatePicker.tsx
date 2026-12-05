import type { Template, TemplateId, Topic } from '../types';

export function TemplatePicker({ templates, topic, selected, onSelect, onClose, onConfirm }: { templates: Template[]; topic: Pick<Topic, 'title'>; selected: TemplateId; onSelect: (id: TemplateId) => void; onClose: () => void; onConfirm: () => void }) {
  return <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/25 px-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="picker-title" className="w-full max-w-[560px] rounded-md border border-line bg-white p-5 text-ink">
      <div className="flex items-start justify-between gap-3"><div><h2 id="picker-title" className="text-[16px] font-semibold text-ink">为这条选题选模板</h2><p className="mt-1 text-[12px] text-muted">{topic.title}</p></div><button className="text-xl leading-none text-muted" onClick={onClose} aria-label="关闭模板选择">×</button></div>
      <div className="mt-4 space-y-2">
        {templates.map((template) => <button key={template.id} onClick={() => onSelect(template.id)} className={`w-full rounded-md border p-3 text-left ${selected === template.id ? 'border-brand bg-blue-50' : 'border-line hover:border-gray-300'}`} aria-pressed={selected === template.id}>
          <span className="flex items-center justify-between gap-2"><span className="font-medium text-ink">{template.name}</span><span className="text-[11px] text-muted">{template.platforms.join(' / ')}</span></span>
          <span className="mt-0.5 block text-[12px] text-muted">{template.desc}</span>
          {template.skeletons?.length ? <span className="mt-1.5 flex flex-wrap gap-1">{template.skeletons.map((skeleton) => <span key={skeleton} className="rounded border border-line bg-[#fafafa] px-1 py-0.5 text-[10px] text-muted">{skeleton}</span>)}</span> : null}
        </button>)}
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>取消</button><button className="btn-primary" onClick={onConfirm}>进入编辑器</button></div>
    </div>
  </div>;
}
