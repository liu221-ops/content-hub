import { useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ScriptProject } from '../data/entities';
import { draftSignature, formatDateTime } from '../lib/draft';
import type { Template } from '../types';

type DraftsProps = {
  projects: ScriptProject[];
  templates: Template[];
  onOpen: (project: ScriptProject) => void;
};

type Filter = 'all' | 'pending' | 'final';
type View = 'grid' | 'list';
type ColKey = 'script' | 'status' | 'template' | 'updated' | 'scheduled' | 'likes' | 'action';

const statusNames: Record<ScriptProject['status'], string> = {
  draft: '草稿',
  scheduled: '待拍',
  shot: '已拍',
};

const statusTone: Record<ScriptProject['status'], string> = {
  draft: 'border-line bg-[#f2f4f7] text-muted',
  scheduled: 'border-blue-200 bg-blue-50 text-blue-700',
  shot: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const initialWidths: Record<ColKey, number> = {
  script: 380,
  status: 200,
  template: 130,
  updated: 140,
  scheduled: 100,
  likes: 90,
  action: 110,
};

function getTitle(project: ScriptProject) {
  return project.draft.titles[project.draft.selectedTitle] || project.topic.title;
}

export function Drafts({ projects, templates, onOpen }: DraftsProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<View>('grid');
  const [widths, setWidths] = useState<Record<ColKey, number>>(initialWidths);
  const sorted = useMemo(() => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [projects]);
  const finalCount = projects.filter((project) => project.finalDraft).length;
  const pendingCount = projects.length - finalCount;
  const list = sorted.filter((project) => filter === 'all' || (filter === 'final' ? Boolean(project.finalDraft) : !project.finalDraft));
  const totalWidth = Object.values(widths).reduce((sum, width) => sum + width, 0);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: projects.length },
    { key: 'pending', label: '待确认', count: pendingCount },
    { key: 'final', label: '已确认', count: finalCount },
  ];

  function startResize(id: ColKey, event: ReactPointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = widths[id];
    const move = (moveEvent: globalThis.PointerEvent) => {
      setWidths((current) => ({ ...current, [id]: Math.max(70, startWidth + moveEvent.clientX - startX) }));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }

  function ResizableTh({ id, label, align }: { id: ColKey; label: string; align?: 'right' }) {
    return <th className={`relative px-3 py-2 font-medium ${align === 'right' ? 'text-right' : ''}`}>
      <span>{label}</span>
      <span
        role="separator"
        aria-orientation="vertical"
        title="拖动调整列宽"
        onPointerDown={(event) => startResize(id, event)}
        className="absolute -right-0.5 top-1/2 h-4 w-1.5 -translate-y-1/2 cursor-col-resize rounded bg-line hover:bg-brand"
      />
    </th>;
  }

  function StatusBadges({ project }: { project: ScriptProject }) {
    const isFinal = Boolean(project.finalDraft);
    const changedAfterFinal = isFinal && project.finalDraft ? draftSignature(project.finalDraft) !== draftSignature(project.draft) : false;
    return <div className="flex flex-wrap items-center gap-1">
      <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${statusTone[project.status]}`}>{statusNames[project.status]}</span>
      {isFinal ? (
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">已确认</span>
      ) : (
        <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">待确认</span>
      )}
      {changedAfterFinal && <span className="rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">有修改</span>}
    </div>;
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {filters.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={`rounded-full border px-2.5 py-1 text-[12px] transition ${filter === item.key ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
            >
              {item.label} <span className="num text-[11px]">{item.count}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-muted sm:inline">按更新时间倒序</span>
          <div className="flex overflow-hidden rounded-md border border-line text-[11px]">
            <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={`px-2.5 py-1 transition ${view === 'grid' ? 'bg-brand/10 font-medium text-brand' : 'text-muted hover:text-ink'}`}>网格</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`border-l border-line px-2.5 py-1 transition ${view === 'list' ? 'bg-brand/10 font-medium text-brand' : 'text-muted hover:text-ink'}`}>列表</button>
          </div>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="section-panel">
          <div className="rounded-md border border-dashed border-line bg-[#fafafa] px-6 py-10 text-center text-[13px] text-muted">
            还没有草稿。先在「创作」里采用一条爆款参考或切口，就会自动生成脚本项目。
          </div>
        </div>
      ) : list.length === 0 ? (
        <div className="section-panel">
          <div className="rounded-md border border-dashed border-line bg-[#fafafa] px-6 py-8 text-center text-[13px] text-muted">
            这个状态下还没有脚本，切换到其他筛选看看。
          </div>
        </div>
      ) : view === 'grid' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {list.map((project) => {
            const template = templates.find((item) => item.id === project.templateId);
            return <button
              key={project.id}
              type="button"
              onClick={() => onOpen(project)}
              className="flex min-h-[132px] flex-col gap-2 rounded-lg border border-line bg-white p-3.5 text-left transition hover:border-brand/40 hover:shadow-sm"
            >
              <StatusBadges project={project} />
              <h3 className="line-clamp-2 text-[13px] font-medium leading-[1.5] text-ink">{getTitle(project)}</h3>
              <p className="line-clamp-1 text-[11px] text-muted">{project.topic.title}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
                <span className="truncate">{template?.name ?? '未命名模板'}</span>
                <span>{formatDateTime(project.updatedAt)}</span>
                {project.scheduledDate && <span>拍摄 {project.scheduledDate}</span>}
                <span className="num">{project.likes !== undefined ? `♥ ${project.likes.toLocaleString('zh-CN')}` : '点赞未回填'}</span>
              </div>
            </button>;
          })}
        </div>
      ) : (
        <div className="section-panel overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="table-fixed border-collapse text-[12px]" style={{ width: totalWidth, minWidth: '100%' }}>
              <colgroup>
                <col style={{ width: widths.script }} />
                <col style={{ width: widths.status }} />
                <col style={{ width: widths.template }} />
                <col style={{ width: widths.updated }} />
                <col style={{ width: widths.scheduled }} />
                <col style={{ width: widths.likes }} />
                <col style={{ width: widths.action }} />
              </colgroup>
              <thead>
                <tr className="border-b border-line text-left text-[11px] text-muted">
                  <ResizableTh id="script" label="脚本" />
                  <ResizableTh id="status" label="状态" />
                  <ResizableTh id="template" label="模板" />
                  <ResizableTh id="updated" label="更新" />
                  <ResizableTh id="scheduled" label="拍摄日" />
                  <ResizableTh id="likes" label="点赞" />
                  <ResizableTh id="action" label="操作" align="right" />
                </tr>
              </thead>
              <tbody>
                {list.map((project) => {
                  const template = templates.find((item) => item.id === project.templateId);
                  return (
                    <tr key={project.id} className="border-b border-line align-middle last:border-0 hover:bg-[#fafafa]">
                      <td className="overflow-hidden px-4 py-2.5">
                        <button
                          type="button"
                          className="block w-full truncate text-left text-[13px] font-medium text-ink hover:text-brand"
                          onClick={() => onOpen(project)}
                          title={getTitle(project)}
                        >
                          {getTitle(project)}
                        </button>
                        <div className="mt-0.5 truncate text-[11px] text-muted">{project.topic.title}</div>
                      </td>
                      <td className="px-3 py-2.5"><StatusBadges project={project} /></td>
                      <td className="truncate px-3 py-2.5 text-muted" title={template?.name}>{template?.name ?? '未命名模板'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{formatDateTime(project.updatedAt)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{project.scheduledDate || '—'}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-muted">{project.likes !== undefined ? project.likes.toLocaleString('zh-CN') : '未回填'}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button type="button" className="btn-secondary h-7 px-2.5 text-[11px]" onClick={() => onOpen(project)}>打开脚本</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
