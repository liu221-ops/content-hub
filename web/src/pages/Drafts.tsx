import { useMemo } from 'react';
import type { ScriptProject } from '../data/entities';
import { draftSignature, formatDateTime } from '../lib/draft';
import type { Template } from '../types';

type DraftsProps = {
  projects: ScriptProject[];
  templates: Template[];
  onOpen: (project: ScriptProject) => void;
};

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

function getTitle(project: ScriptProject) {
  return project.draft.titles[project.draft.selectedTitle] || project.topic.title;
}

export function Drafts({ projects, templates, onOpen }: DraftsProps) {
  const sorted = useMemo(() => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [projects]);
  const finalCount = projects.filter((project) => project.finalDraft).length;
  const pendingCount = projects.filter((project) => !project.finalDraft).length;

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">我的草稿</h1>
          <p className="mt-1 text-[13px] text-muted">所有脚本项目都在这里；打开即可继续编辑，确认后会保留最终版本快照。</p>
        </div>
        <span className="text-[12px] text-muted">共 {projects.length} 个 · 已确认 {finalCount} · 待确认 {pendingCount}</span>
      </div>

      {projects.length === 0 ? (
        <div className="section-panel">
          <div className="rounded-md border border-dashed border-line bg-[#fafafa] px-6 py-10 text-center text-[13px] text-muted">
            还没有草稿。先在「创作」里采用一条爆款参考或切口，就会自动生成脚本项目。
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sorted.map((project) => {
            const template = templates.find((item) => item.id === project.templateId);
            const isFinal = Boolean(project.finalDraft);
            const changedAfterFinal = isFinal && project.finalDraft ? draftSignature(project.finalDraft) !== draftSignature(project.draft) : false;
            return (
              <article key={project.id} className="section-panel flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="min-w-0 text-left text-[14px] font-medium leading-6 text-ink hover:text-brand hover:underline"
                      onClick={() => onOpen(project)}
                      title={getTitle(project)}
                    >
                      {getTitle(project)}
                    </button>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] ${statusTone[project.status]}`}>{statusNames[project.status]}</span>
                    {isFinal ? (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">
                        最终版本{project.finalizedAt ? ` · ${formatDateTime(project.finalizedAt)}` : ''}
                      </span>
                    ) : (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700">未确认最终版本</span>
                    )}
                    {changedAfterFinal && <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700">确认后有修改</span>}
                  </div>
                  <div className="mt-1 line-clamp-1 text-[12px] text-muted">{project.topic.title}</div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                    <span>{template?.name ?? '未命名模板'}</span>
                    <span>更新于 {formatDateTime(project.updatedAt)}</span>
                    {project.scheduledDate && <span>拍摄日 {project.scheduledDate}</span>}
                    {project.likes !== undefined ? <span>点赞 {project.likes.toLocaleString('zh-CN')}</span> : <span>点赞未回填</span>}
                  </div>
                </div>
                <button type="button" className="btn-secondary shrink-0" onClick={() => onOpen(project)}>打开脚本</button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
