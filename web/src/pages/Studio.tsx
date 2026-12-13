import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CanvasEdge, ScriptSchedule, TopicCluster } from '../data/entities';
import { listGenerations, type GenerationSummary } from '../lib/hub';

/* 创作画布：节点来自真实数据
 * 左列 = 话题（素材组），中列 = 脚本库里的生成记录（带方法卡），右列 = 拍摄日历里的排期。
 * 不再展示旧模板填空出来的本地占位草稿。
 */

type StudioProps = {
  schedules: Record<string, ScriptSchedule>;
  clusters: TopicCluster[];
  canvasPositions: Record<string, { x: number; y: number }>;
  canvasEdges: CanvasEdge[];
  onCanvasLayout: (patch: { positions?: Record<string, { x: number; y: number }>; edges?: CanvasEdge[] }) => void;
  onOpenScript: (id: string) => void;
  onOpenTopics: () => void;
  onOpenCalendar: () => void;
  onGoCreate: () => void;
};

const CLUSTER_W = 260;
const CLUSTER_H = 112;
const SCRIPT_W = 320;
const SCRIPT_H = 116;
const SCHEDULE_W = 280;
const SCHEDULE_H = 104;
const CANVAS_W = 1320;

type Line = { id: string; d: string; x2: number; y2: number; dashed?: boolean; blue?: boolean; custom?: boolean };

type Box = { x: number; y: number; w: number; h: number };

function curve(a: Box, b: Box) {
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  const x2 = b.x;
  const y2 = b.y + b.h / 2;
  return { d: `M ${x1} ${y1} C ${x1 + 70} ${y1}, ${x2 - 70} ${y2}, ${x2} ${y2}`, x2, y2 };
}

function scriptTitle(script: GenerationSummary) {
  return script.topic?.trim() || '(无话题)';
}

export function Studio({ schedules, clusters, canvasPositions, canvasEdges, onCanvasLayout, onOpenScript, onOpenTopics, onOpenCalendar, onGoCreate }: StudioProps) {
  const [zoom, setZoom] = useState(1);
  const [scripts, setScripts] = useState<GenerationSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const positionsRef = useRef<Record<string, { x: number; y: number }>>({ ...canvasPositions });
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(positionsRef.current);
  const [linking, setLinking] = useState<{ from: string; toX: number; toY: number } | null>(null);
  const lastDragRef = useRef(0);
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await listGenerations() as { items: GenerationSummary[] };
        if (cancelled) return;
        setScripts(result.items ?? []);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '读取脚本库失败');
      }
    })();
    return () => { cancelled = true; };
  }, []);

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

  const sortedScripts = useMemo(
    () => [...scripts].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))).slice(0, 8),
    [scripts],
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
  const scriptNodes = sortedScripts.map((script, index) => ({
    script,
    id: `script:${script.id}`,
    ...placed(`script:${script.id}`, { x: 470, y: 86 + index * 132 }),
    w: SCRIPT_W,
    h: SCRIPT_H,
  }));
  // 排期节点取「所有已排期脚本」，不能只看最近 8 条：老脚本排了期也要出现在右列
  const scheduleNodes = useMemo(
    () => scripts
      .filter((script) => schedules[script.id])
      .sort((a, b) => schedules[a.id].date.localeCompare(schedules[b.id].date))
      .slice(0, 8)
      .map((script, index) => ({
        script,
        schedule: schedules[script.id],
        id: `schedule:${script.id}`,
        ...placed(`schedule:${script.id}`, { x: 950, y: 120 + index * 150 }),
        w: SCHEDULE_W,
        h: SCHEDULE_H,
      })),
    [scripts, schedules, positions],
  );

  const canvasH = Math.max(720, 180 + Math.max(clusterNodes.length, scriptNodes.length) * 150);

  const boxes = new Map<string, Box>();
  for (const node of [...clusterNodes, ...scriptNodes, ...scheduleNodes]) {
    boxes.set(node.id, { x: node.x, y: node.y, w: node.w, h: node.h });
  }

  const lines: Line[] = [];
  for (const node of scheduleNodes) {
    const source = boxes.get(`script:${node.script.id}`);
    const target = boxes.get(node.id);
    if (!source || !target) continue;
    lines.push({ id: `schedule-${node.script.id}`, ...curve(source, target), blue: true });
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

  const scheduledCount = Object.keys(schedules).length;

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
          <h1 className="text-[13px] font-semibold tracking-tight text-ink">话题、脚本库与排期</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-[#9fb3d8]" />话题（素材组）</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-brand" />脚本 → 排期</span>
            <span>拖动卡片移动 · 从右侧圆点拖出连线</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-[11px] text-muted md:inline">{scripts.length} 个脚本 · {clusters.length} 个话题 · {scheduledCount} 个已排期</span>
          <div className="flex items-center overflow-hidden rounded-md border border-line bg-white text-[12px]">
            <button type="button" aria-label="缩小画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.max(0.6, Math.round((value - 0.1) * 10) / 10))}>−</button>
            <span className="num w-12 text-center text-muted">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="放大画布" className="h-8 w-8 text-muted hover:bg-[#f2f4f7] hover:text-ink" onClick={() => setZoom((value) => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))}>+</button>
          </div>
          <button type="button" className="btn-secondary" onClick={onGoCreate}>去创作</button>
        </div>
      </div>

      {error && <p className="mb-2 text-[11.5px] text-red-600">{error}</p>}

      <div
        ref={viewportRef}
        className="relative overflow-auto rounded-xl border border-line bg-white"
        style={{ height: 'calc(100vh - 170px)', minHeight: 480, backgroundImage: 'radial-gradient(#e1e7f0 1px, transparent 1px)', backgroundSize: '22px 22px' }}
      >
        <div style={{ width: CANVAS_W * zoom, height: canvasH * zoom }}>
          <div ref={canvasRef} className="relative" style={{ width: CANVAS_W, height: canvasH, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <div className="absolute left-[60px] top-[76px] text-[11px] font-medium tracking-wide text-muted">话题 / 素材组</div>
            <div className="absolute left-[470px] top-[50px] text-[11px] font-medium tracking-wide text-muted">脚本库（真实生成）</div>
            <div className="absolute left-[950px] top-[76px] text-[11px] font-medium tracking-wide text-muted">拍摄排期</div>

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

            {scriptNodes.map((node) => {
              const first = node.script.candidates[0];
              return (
                <div key={node.id} className="group absolute select-none" data-node-id={node.id} style={{ left: node.x, top: node.y, width: node.w, height: node.h }}>
                  <button
                    type="button"
                    onPointerDown={(event) => startNodeDrag(event, node.id, node.x, node.y, node.w, node.h)}
                    onClick={() => navigate(() => onOpenScript(node.script.id))}
                    className="flex h-full w-full touch-none flex-col rounded-xl border border-line bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#9fb3d8] hover:shadow-md"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                      <span className="rounded bg-[#eef2ff] px-1.5 py-0.5 text-brand">脚本 · {node.script.candidateCount} 版</span>
                      <span className="truncate">{first?.verdict ? `核查 ${first.verdict}` : '未核查'}</span>
                    </div>
                    <div className="mt-1.5 line-clamp-1 text-[13px] font-medium leading-5">{scriptTitle(node.script)}</div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-muted">方法：{first?.cardTitle ?? '—'}</div>
                    <div className="mt-auto flex items-center justify-between text-[10px] text-muted">
                      <span>{new Date(node.script.savedAt).toLocaleDateString()}</span>
                      <span>点击打开脚本库</span>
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
                  onClick={() => navigate(onOpenCalendar)}
                  className="flex h-full w-full touch-none flex-col rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="rounded bg-white px-1.5 py-0.5 text-blue-700">{node.schedule.date}</span>
                    <span className="text-blue-700/70">{node.schedule.status === 'shot' ? '已拍' : '待拍'}</span>
                  </div>
                  <div className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-5 text-ink">{scriptTitle(node.script)}</div>
                  <div className="mt-auto line-clamp-1 text-[10px] text-blue-700/60">点击去拍摄日历调整排期</div>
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

            {scheduleNodes.length === 0 && (
              <div className="absolute left-[950px] top-[120px] w-[280px] rounded-xl border border-dashed border-line bg-white/90 p-4 text-center">
                <div className="text-[12.5px] font-medium">还没有排期</div>
                <p className="mt-1 text-[11.5px] leading-5 text-muted">在拍摄日历里把脚本拖到某一天，排期卡会出现在这里。</p>
                <button type="button" className="btn-primary mt-2.5" onClick={onOpenCalendar}>去拍摄日历排期</button>
              </div>
            )}

            {scriptNodes.length === 0 && (
              <div className="absolute left-[470px] top-[220px] w-[420px] rounded-xl border border-dashed border-line bg-white p-6 text-center">
                <div className="text-[13px] font-medium">还没有脚本</div>
                <p className="mt-1 text-[12px] text-muted">去「方法工作台 → 按方法生成」跑一次，真实的脚本和方法卡会出现在这里。</p>
                <button type="button" className="btn-primary mt-3" onClick={onGoCreate}>去创作</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
