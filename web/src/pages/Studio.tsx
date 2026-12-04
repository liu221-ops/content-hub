import { useMemo, useState } from 'react';
import type { ScriptProject, TopicCluster } from '../data/entities';
import { formatDateTime } from '../lib/draft';
import type { Template } from '../types';

type StudioProps = {
  projects: ScriptProject[];
  clusters: TopicCluster[];
  templates: Template[];
  activeProjectId: string | null;
  onOpenProject: (project: ScriptProject) => void;
  onOpenTopics: () => void;
  onGoCreate: () => void;
};

const CLUSTER_W = 260;
const CLUSTER_H = 112;
const PROJECT_W = 300;
const PROJECT_H = 104;
const SCHEDULE_W = 270;
const SCHEDULE_H = 104;

type Line = { id: string; x1: number; y1: number; x2: number; y2: number; dashed?: boolean; blue?: boolean };

const statusNames: Record<ScriptProject['status'], string> = { draft: '草稿', scheduled: '待拍', shot: '已拍' };

function projectTitle(project: ScriptProject) {
  return project.draft.titles[project.draft.selectedTitle] || project.topic.title;
}

export function Studio({ projects, clusters, templates, activeProjectId, onOpenProject, onOpenTopics, onGoCreate }: StudioProps) {
  const [zoom, setZoom] = useState(1);

  const sortedProjects = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8),
    [projects],
  );
  const clusterNodes = useMemo(() => clusters.slice(0, 6).map((cluster, index) => ({ cluster, x: 60, y: 120 + index * 150 })), [clusters]);
  const projectNodes = useMemo(() => sortedProjects.map((project, index) => ({ project, x: 500, y: 86 + index * 126 })), [sortedProjects]);
  const scheduleNodes = useMemo(
    () => sortedProjects.filter((project) => project.scheduledDate).slice(0, 6).map((project, index) => ({ project, x: 970, y: 120 + index * 150 })),
    [sortedProjects],
  );

  const clusterIds = new Set(clusters.map((cluster) => cluster.id));
  const hasFreeProject = sortedProjects.some((project) => !clusterIds.has(project.topic.id));
  const freeHub = { x: 60, y: 120 + clusterNodes.length * 150 };

  const canvasH = Math.max(720, 180 + Math.max(clusterNodes.length + (hasFreeProject ? 1 : 0), projectNodes.length) * 150);

  const lines: Line[] = [];
  for (const node of projectNodes) {
    const matched = clusterNodes.find((item) => item.cluster.id === node.project.topic.id);
    const source = matched ?? (hasFreeProject ? freeHub : null);
    if (!source) continue;
    lines.push({
      id: `topic-${node.project.id}`,
      x1: matched ? matched.x + CLUSTER_W : freeHub.x + CLUSTER_W,
      y1: (matched ? matched.y : freeHub.y) + CLUSTER_H / 2,
      x2: node.x,
      y2: node.y + PROJECT_H / 2,
      dashed: !matched,
    });
  }
  for (const node of scheduleNodes) {
    const projectNode = projectNodes.find((item) => item.project.id === node.project.id);
    if (!projectNode) continue;
    lines.push({
      id: `schedule-${node.project.id}`,
      x1: projectNode.x + PROJECT_W,
      y1: projectNode.y + PROJECT_H / 2,
      x2: node.x,
      y2: node.y + SCHEDULE_H / 2,
      blue: true,
    });
  }

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;
  const scheduledCount = projects.filter((project) => project.scheduledDate).length;

  return (
    <section className="mx-auto max-w-[1560px]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[12px] text-muted">创作中台 / 关系画布</div>
          <h1 className="mt-0.5 text-[20px] font-semibold tracking-tight">近期选题、脚本与排期</h1>
          <p className="mt-1 text-[12px] text-muted">把想法放在一张画布上：话题连到脚本，脚本再连到排期。点击卡片可直接进入对应工作。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeProject && <button type="button" className="btn-secondary" onClick={() => onOpenProject(activeProject)}>打开当前脚本</button>}
          <div className="flex items-center overflow-hidden rounded-md border border-line bg-white text-[12px]">
            <button type="button" aria-label="缩小画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.max(0.6, Math.round((value - 0.1) * 10) / 10))}>−</button>
            <span className="num w-12 text-center text-muted">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="放大画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))}>+</button>
          </div>
          <button type="button" className="btn-secondary" onClick={onGoCreate}>去创作</button>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-6 bg-[#9fb3d8]" />话题 → 脚本</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-6 border-t border-dashed border-[#9fb3d8]" />自由选题 / 作品改造</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-6 bg-brand" />脚本 → 排期</span>
        <span className="ml-auto">{projects.length} 个脚本 · {clusters.length} 个话题 · {scheduledCount} 个已排期</span>
      </div>

      <div
        className="relative overflow-auto rounded-xl border border-line bg-white"
        style={{ height: 'calc(100vh - 250px)', minHeight: 520, backgroundImage: 'radial-gradient(#e1e7f0 1px, transparent 1px)', backgroundSize: '22px 22px' }}
      >
        <div style={{ width: 1320 * zoom, height: canvasH * zoom }}>
          <div className="relative" style={{ width: 1320, height: canvasH, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <div className="absolute left-[60px] top-[76px] text-[11px] font-medium tracking-wide text-muted">话题 / 热词</div>
            <div className="absolute left-[500px] top-[50px] text-[11px] font-medium tracking-wide text-muted">脚本草稿</div>
            <div className="absolute left-[970px] top-[76px] text-[11px] font-medium tracking-wide text-muted">拍摄排期</div>

            <svg className="pointer-events-none absolute inset-0" width={1320} height={canvasH} aria-hidden="true">
              {lines.map((line) => (
                <g key={line.id}>
                  <path
                    d={`M ${line.x1} ${line.y1} C ${line.x1 + 70} ${line.y1}, ${line.x2 - 70} ${line.y2}, ${line.x2} ${line.y2}`}
                    fill="none"
                    stroke={line.blue ? 'rgb(var(--brand))' : '#9fb3d8'}
                    strokeWidth={line.blue ? 1.8 : 1.3}
                    strokeDasharray={line.dashed ? '5 5' : undefined}
                  />
                  <circle cx={line.x2} cy={line.y2} r={3} fill={line.blue ? 'rgb(var(--brand))' : '#9fb3d8'} />
                </g>
              ))}
            </svg>

            {clusterNodes.map(({ cluster, x, y }) => (
              <button
                key={cluster.id}
                type="button"
                onClick={onOpenTopics}
                className="absolute flex flex-col rounded-xl border border-line bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#9fb3d8] hover:shadow-md"
                style={{ left: x, top: y, width: CLUSTER_W, height: CLUSTER_H }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-brand">话题</span>
                  <span className="text-[10px] text-muted">{cluster.materialIds.length} 条素材</span>
                </div>
                <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5">{cluster.title}</div>
                <div className="mt-1 line-clamp-1 text-[11px] text-muted">{cluster.note || '暂无备注'}</div>
              </button>
            ))}

            {hasFreeProject && (
              <button
                type="button"
                onClick={onGoCreate}
                className="absolute flex flex-col justify-center rounded-xl border border-dashed border-[#b9c6da] bg-[#f9fbff] p-3 text-left transition hover:border-brand hover:bg-white"
                style={{ left: freeHub.x, top: freeHub.y, width: CLUSTER_W, height: CLUSTER_H }}
              >
                <span className="text-[12px] font-medium text-ink">自由选题 / 作品改造</span>
                <span className="mt-1 text-[11px] leading-5 text-muted">来自一句话入口或爆款拆解的脚本先放在这里，去创作可新建。</span>
              </button>
            )}

            {projectNodes.map(({ project, x, y }) => {
              const template = templates.find((item) => item.id === project.templateId);
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project)}
                  className="absolute flex flex-col rounded-xl border border-line bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#9fb3d8] hover:shadow-md"
                  style={{ left: x, top: y, width: PROJECT_W, height: PROJECT_H }}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                    <span className="rounded bg-[#eef2ff] px-1.5 py-0.5 text-brand">脚本 · {statusNames[project.status]}</span>
                    <span className="truncate">{template?.name ?? '未命名模板'}</span>
                  </div>
                  <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5">{projectTitle(project)}</div>
                  <div className="mt-auto flex items-center justify-between text-[10px] text-muted">
                    <span>{project.topic.motif}</span>
                    <span>更新 {formatDateTime(project.updatedAt).slice(5, 16)}</span>
                  </div>
                </button>
              );
            })}

            {scheduleNodes.map(({ project, x, y }) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProject(project)}
                className="absolute flex flex-col rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                style={{ left: x, top: y, width: SCHEDULE_W, height: SCHEDULE_H }}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="rounded bg-white px-1.5 py-0.5 text-blue-700">{project.scheduledDate}</span>
                  <span className="text-blue-700/70">{statusNames[project.status]}</span>
                </div>
                <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5 text-ink">{projectTitle(project)}</div>
                <div className="mt-auto text-[10px] text-blue-700/60">{project.topic.motif} · 点击打开脚本</div>
              </button>
            ))}

            {projectNodes.length === 0 && (
              <div className="absolute left-[500px] top-[220px] w-[420px] rounded-xl border border-dashed border-line bg-white p-6 text-center">
                <div className="text-[13px] font-medium">还没有脚本</div>
                <p className="mt-1 text-[12px] text-muted">从一句话入口或爆款池采用一个结构，脚本就会出现在这张画布上。</p>
                <button type="button" className="btn-primary mt-3" onClick={onGoCreate}>去创作</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
