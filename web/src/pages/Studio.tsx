import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CanvasEdge, ScriptProject, TopicCluster } from '../data/entities';
import { formatDateTime } from '../lib/draft';
import type { Template } from '../types';

type StudioProps = {
  projects: ScriptProject[];
  clusters: TopicCluster[];
  templates: Template[];
  activeProjectId: string | null;
  canvasPositions: Record<string, { x: number; y: number }>;
  canvasEdges: CanvasEdge[];
  onCanvasLayout: (patch: { positions?: Record<string, { x: number; y: number }>; edges?: CanvasEdge[] }) => void;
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
const CANVAS_W = 1320;

type Line = { id: string; d: string; x2: number; y2: number; dashed?: boolean; blue?: boolean; custom?: boolean };

const statusNames: Record<ScriptProject['status'], string> = { draft: '草稿', scheduled: '待拍', shot: '已拍' };

function projectTitle(project: ScriptProject) {
  return project.draft.titles[project.draft.selectedTitle] || project.topic.title;
}

type Box = { x: number; y: number; w: number; h: number };

function curve(a: Box, b: Box) {
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  const x2 = b.x;
  const y2 = b.y + b.h / 2;
  return { d: `M ${x1} ${y1} C ${x1 + 70} ${y1}, ${x2 - 70} ${y2}, ${x2} ${y2}`, x2, y2 };
}

export function Studio({ projects, clusters, templates, activeProjectId, canvasPositions, canvasEdges, onCanvasLayout, onOpenProject, onOpenTopics, onGoCreate }: StudioProps) {
  const [zoom, setZoom] = useState(1);
  const positionsRef = useRef<Record<string, { x: number; y: number }>>({ ...canvasPositions });
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(positionsRef.current);
  const [linking, setLinking] = useState<{ from: string; toX: number; toY: number } | null>(null);
  const lastDragRef = useRef(0);
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    // Ctrl / ⌘ + 滚轮只在画布内缩放，阻止浏览器缩放整页
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const step = event.deltaY > 0 ? -0.1 : 0.1;
      setZoom((value) => Math.min(1.6, Math.max(0.6, Math.round((value + step) * 10) / 10)));
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  const sortedProjects = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8),
    [projects],
  );

  function placed(id: string, fallback: { x: number; y: number }) {
    const saved = positions[id];
    return saved ? { x: saved.x, y: saved.y } : fallback;
  }

  const clusterNodes = clusters.slice(0, 6).map((cluster, index) => ({
    cluster,
    id: `cluster:${cluster.id}`,
    ...placed(`cluster:${cluster.id}`, { x: 60, y: 120 + index * 150 }),
    w: CLUSTER_W,
    h: CLUSTER_H,
  }));
  const projectNodes = sortedProjects.map((project, index) => ({
    project,
    id: `project:${project.id}`,
    ...placed(`project:${project.id}`, { x: 500, y: 86 + index * 126 }),
    w: PROJECT_W,
    h: PROJECT_H,
  }));
  const scheduleNodes = sortedProjects.filter((project) => project.scheduledDate).slice(0, 6).map((project, index) => ({
    project,
    id: `schedule:${project.id}`,
    ...placed(`schedule:${project.id}`, { x: 970, y: 120 + index * 150 }),
    w: SCHEDULE_W,
    h: SCHEDULE_H,
  }));

  const clusterIds = new Set(clusters.map((cluster) => cluster.id));
  const hasFreeProject = sortedProjects.some((project) => !clusterIds.has(project.topic.id));
  const freeHub = {
    id: 'free',
    ...placed('free', { x: 60, y: 120 + clusterNodes.length * 150 }),
    w: CLUSTER_W,
    h: CLUSTER_H,
  };

  const canvasH = Math.max(720, 180 + Math.max(clusterNodes.length + (hasFreeProject ? 1 : 0), projectNodes.length) * 150);

  const boxes = new Map<string, Box>();
  for (const node of [...clusterNodes, ...projectNodes, ...scheduleNodes, ...(hasFreeProject ? [freeHub] : [])]) {
    boxes.set(node.id, { x: node.x, y: node.y, w: node.w, h: node.h });
  }

  const lines: Line[] = [];
  for (const node of projectNodes) {
    const matched = clusterNodes.find((item) => item.cluster.id === node.project.topic.id);
    const sourceId = matched ? matched.id : hasFreeProject ? 'free' : null;
    const source = sourceId ? boxes.get(sourceId) : null;
    const target = boxes.get(node.id);
    if (!source || !target) continue;
    lines.push({ id: `topic-${node.project.id}`, ...curve(source, target), dashed: !matched });
  }
  for (const node of scheduleNodes) {
    const source = boxes.get(`project:${node.project.id}`);
    const target = boxes.get(node.id);
    if (!source || !target) continue;
    lines.push({ id: `schedule-${node.project.id}`, ...curve(source, target), blue: true });
  }

  const customLines = canvasEdges.flatMap((edge) => {
    const source = boxes.get(edge.from);
    const target = boxes.get(edge.to);
    if (!source || !target) return [];
    return [{ id: edge.id, edge, ...curve(source, target), custom: true }];
  });

  const linkLine = (() => {
    if (!linking) return null;
    const source = boxes.get(linking.from);
    if (!source) return null;
    const x1 = source.x + source.w;
    const y1 = source.y + source.h / 2;
    return `M ${x1} ${y1} C ${x1 + 60} ${y1}, ${linking.toX - 60} ${linking.toY}, ${linking.toX} ${linking.toY}`;
  })();

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;
  const scheduledCount = projects.filter((project) => project.scheduledDate).length;

  function setNodePosition(id: string, x: number, y: number) {
    const next = { ...positionsRef.current, [id]: { x, y } };
    positionsRef.current = next;
    setPositions(next);
  }

  function startNodeDrag(event: ReactPointerEvent<HTMLElement>, id: string, x: number, y: number, w: number, h: number) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    const move = (moveEvent: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 3) return;
      moved = true;
      setNodePosition(
        id,
        Math.max(0, Math.min(CANVAS_W - w, x + (moveEvent.clientX - startX) / zoom)),
        Math.max(0, Math.min(canvasH - h, y + (moveEvent.clientY - startY) / zoom)),
      );
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      if (moved) {
        lastDragRef.current = Date.now();
        onCanvasLayout({ positions: positionsRef.current });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }

  function startLink(event: ReactPointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const toCanvas = (clientX: number, clientY: number) => ({
      x: (clientX - rect.left) / zoom,
      y: (clientY - rect.top) / zoom,
    });
    const move = (moveEvent: globalThis.PointerEvent) => {
      const point = toCanvas(moveEvent.clientX, moveEvent.clientY);
      setLinking({ from: id, toX: point.x, toY: point.y });
    };
    const end = (upEvent: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      setLinking(null);
      const element = document.elementFromPoint(upEvent.clientX, upEvent.clientY) as HTMLElement | null;
      const target = element?.closest('[data-node-id]')?.getAttribute('data-node-id');
      if (target && target !== id && !canvasEdges.some((edge) => edge.from === id && edge.to === target)) {
        onCanvasLayout({ edges: [...canvasEdges, { id: `edge_${Date.now().toString(36)}`, from: id, to: target }] });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }

  function navigate(action: () => void) {
    if (Date.now() - lastDragRef.current < 160) return;
    action();
  }

  function removeEdge(id: string) {
    onCanvasLayout({ edges: canvasEdges.filter((edge) => edge.id !== id) });
  }

  return (
    <section className="mx-auto max-w-[1560px]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-[13px] font-semibold tracking-tight text-ink">近期选题、脚本与排期</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-[#9fb3d8]" />话题 → 脚本</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-5 border-t border-dashed border-[#9fb3d8]" />自由选题 / 作品改造</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-brand" />脚本 → 排期</span>
            <span className="text-muted">拖动卡片移动 · 从右侧圆点拖出连线</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-[11px] text-muted md:inline">{projects.length} 个脚本 · {clusters.length} 个话题 · {scheduledCount} 个已排期</span>
          {activeProject && <button type="button" className="btn-secondary" onClick={() => onOpenProject(activeProject)}>打开当前脚本</button>}
          <div className="flex items-center overflow-hidden rounded-md border border-line bg-white text-[12px]">
            <button type="button" aria-label="缩小画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.max(0.6, Math.round((value - 0.1) * 10) / 10))}>−</button>
            <span className="num w-12 text-center text-muted">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="放大画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))}>+</button>
          </div>
          <button type="button" className="btn-secondary" onClick={onGoCreate}>去创作</button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="relative overflow-auto rounded-xl border border-line bg-white"
        style={{ height: 'calc(100vh - 170px)', minHeight: 480, backgroundImage: 'radial-gradient(#e1e7f0 1px, transparent 1px)', backgroundSize: '22px 22px' }}
      >
        <div style={{ width: CANVAS_W * zoom, height: canvasH * zoom }}>
          <div ref={canvasRef} className="relative" style={{ width: CANVAS_W, height: canvasH, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <div className="absolute left-[60px] top-[76px] text-[11px] font-medium tracking-wide text-muted">话题 / 热词</div>
            <div className="absolute left-[500px] top-[50px] text-[11px] font-medium tracking-wide text-muted">脚本草稿</div>
            <div className="absolute left-[970px] top-[76px] text-[11px] font-medium tracking-wide text-muted">拍摄排期</div>

            <svg className="pointer-events-none absolute inset-0" width={CANVAS_W} height={canvasH} aria-hidden="true">
              {lines.map((line) => (
                <g key={line.id}>
                  <path
                    d={line.d}
                    fill="none"
                    stroke={line.blue ? 'rgb(var(--brand))' : '#9fb3d8'}
                    strokeWidth={line.blue ? 1.8 : 1.3}
                    strokeDasharray={line.dashed ? '5 5' : undefined}
                  />
                  <circle cx={line.x2} cy={line.y2} r={3} fill={line.blue ? 'rgb(var(--brand))' : '#9fb3d8'} />
                </g>
              ))}
              {customLines.map((line) => (
                <g key={line.id}>
                  <path
                    d={line.d}
                    fill="none"
                    stroke="#7f97e0"
                    strokeWidth={1.6}
                    className="pointer-events-auto cursor-pointer"
                    onClick={() => removeEdge(line.edge.id)}
                  >
                    <title>点击删除这条连线</title>
                  </path>
                  <circle cx={line.x2} cy={line.y2} r={3} fill="#7f97e0" />
                </g>
              ))}
              {linkLine && <path d={linkLine} fill="none" stroke="rgb(var(--brand))" strokeWidth={1.6} strokeDasharray="4 4" />}
            </svg>

            {clusterNodes.map((node) => (
              <div key={node.id} className="group absolute select-none" data-node-id={node.id} style={{ left: node.x, top: node.y, width: node.w, height: node.h }}>
                <button
                  type="button"
                  onPointerDown={(event) => startNodeDrag(event, node.id, node.x, node.y, node.w, node.h)}
                  onClick={() => navigate(onOpenTopics)}
                  className="flex h-full w-full touch-none flex-col rounded-xl border border-line bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#9fb3d8] hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-brand">话题</span>
                    <span className="text-[10px] text-muted">{node.cluster.materialIds.length} 条素材</span>
                  </div>
                  <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5">{node.cluster.title}</div>
                  <div className="mt-1 line-clamp-1 text-[11px] text-muted">{node.cluster.note || '暂无备注'}</div>
                </button>
                <span
                  role="button"
                  aria-label="从话题拖出连线"
                  title="拖到另一个节点建立连线"
                  onPointerDown={(event) => startLink(event, node.id)}
                  className="absolute -right-2 top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-white bg-brand opacity-60 shadow transition group-hover:opacity-100"
                />
              </div>
            ))}

            {hasFreeProject && (
              <div className="group absolute select-none" data-node-id={freeHub.id} style={{ left: freeHub.x, top: freeHub.y, width: freeHub.w, height: freeHub.h }}>
                <button
                  type="button"
                  onPointerDown={(event) => startNodeDrag(event, freeHub.id, freeHub.x, freeHub.y, freeHub.w, freeHub.h)}
                  onClick={() => navigate(onGoCreate)}
                  className="flex h-full w-full touch-none flex-col justify-center rounded-xl border border-dashed border-[#b9c6da] bg-[#f9fbff] p-3 text-left transition hover:border-brand hover:bg-white"
                >
                  <span className="text-[12px] font-medium text-ink">自由选题 / 作品改造</span>
                  <span className="mt-1 text-[11px] leading-5 text-muted">来自一句话入口或爆款拆解的脚本先放在这里，去创作可新建。</span>
                </button>
                <span
                  role="button"
                  aria-label="从自由选题拖出连线"
                  title="拖到另一个节点建立连线"
                  onPointerDown={(event) => startLink(event, freeHub.id)}
                  className="absolute -right-2 top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-white bg-brand opacity-60 shadow transition group-hover:opacity-100"
                />
              </div>
            )}

            {projectNodes.map((node) => {
              const template = templates.find((item) => item.id === node.project.templateId);
              return (
                <div key={node.id} className="group absolute select-none" data-node-id={node.id} style={{ left: node.x, top: node.y, width: node.w, height: node.h }}>
                  <button
                    type="button"
                    onPointerDown={(event) => startNodeDrag(event, node.id, node.x, node.y, node.w, node.h)}
                    onClick={() => navigate(() => onOpenProject(node.project))}
                    className="flex h-full w-full touch-none flex-col rounded-xl border border-line bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#9fb3d8] hover:shadow-md"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                      <span className="rounded bg-[#eef2ff] px-1.5 py-0.5 text-brand">脚本 · {statusNames[node.project.status]}</span>
                      <span className="truncate">{template?.name ?? '未命名模板'}</span>
                    </div>
                    <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5">{projectTitle(node.project)}</div>
                    <div className="mt-auto flex items-center justify-between text-[10px] text-muted">
                      <span>{node.project.topic.motif}</span>
                      <span>更新 {formatDateTime(node.project.updatedAt).slice(5, 16)}</span>
                    </div>
                  </button>
                  <span
                    role="button"
                    aria-label="从脚本拖出连线"
                    title="拖到另一个节点建立连线"
                    onPointerDown={(event) => startLink(event, node.id)}
                    className="absolute -right-2 top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-white bg-brand opacity-60 shadow transition group-hover:opacity-100"
                  />
                </div>
              );
            })}

            {scheduleNodes.map((node) => (
              <div key={node.id} className="group absolute select-none" data-node-id={node.id} style={{ left: node.x, top: node.y, width: node.w, height: node.h }}>
                <button
                  type="button"
                  onPointerDown={(event) => startNodeDrag(event, node.id, node.x, node.y, node.w, node.h)}
                  onClick={() => navigate(() => onOpenProject(node.project))}
                  className="flex h-full w-full touch-none flex-col rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="rounded bg-white px-1.5 py-0.5 text-blue-700">{node.project.scheduledDate}</span>
                    <span className="text-blue-700/70">{statusNames[node.project.status]}</span>
                  </div>
                  <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5 text-ink">{projectTitle(node.project)}</div>
                  <div className="mt-auto text-[10px] text-blue-700/60">{node.project.topic.motif} · 点击打开脚本</div>
                </button>
                <span
                  role="button"
                  aria-label="从排期拖出连线"
                  title="拖到另一个节点建立连线"
                  onPointerDown={(event) => startLink(event, node.id)}
                  className="absolute -right-2 top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-white bg-brand opacity-60 shadow transition group-hover:opacity-100"
                />
              </div>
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
