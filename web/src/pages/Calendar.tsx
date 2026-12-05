import { useMemo, useState } from 'react';
import type { DragEvent } from 'react';
import type { ScriptProject } from '../data/entities';
import type { Template } from '../types';

type CalendarProps = {
  projects: ScriptProject[];
  templates: Template[];
  weekPlans: Record<string, string>;
  onOpen: (project: ScriptProject) => void;
  onChange: (project: ScriptProject) => void;
  onWeekPlanChange: (weekKey: string, value: string) => void;
};

const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const statusNames: Record<ScriptProject['status'], string> = {
  draft: '草稿',
  scheduled: '待拍',
  shot: '已拍',
};

function startOfWeek(date: Date) {
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

function addDays(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatWeekRange(start: Date, end: Date) {
  const startText = `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日`;
  const endText = start.getFullYear() === end.getFullYear()
    ? `${end.getMonth() + 1}月${end.getDate()}日`
    : `${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`;
  return `${startText} – ${endText}`;
}

function getProjectTitle(project: ScriptProject) {
  return project.draft.titles[project.draft.selectedTitle] || project.topic.title;
}

function getTemplateName(project: ScriptProject, templates: Template[]) {
  return templates.find((template) => template.id === project.templateId)?.name ?? '未命名模板';
}

export function Calendar({ projects, templates, weekPlans, onOpen, onChange, onWeekPlanChange }: CalendarProps) {
  const [view, setView] = useState<'week' | 'month'>('week');
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const weekDays = useMemo(() => weekDayNames.map((name, index) => ({ name, date: addDays(weekStart, index) })), [weekStart]);
  const projectsByDate = useMemo(() => {
    const grouped = new Map<string, ScriptProject[]>();
    for (const project of projects) {
      if (!project.scheduledDate || project.recurringWeekday) continue;
      const dayProjects = grouped.get(project.scheduledDate) ?? [];
      dayProjects.push(project);
      grouped.set(project.scheduledDate, dayProjects);
    }
    return grouped;
  }, [projects]);
  /** 每周固定计划：按星期几展示，只作为不可点击的示例卡片 */
  const plansByWeekday = useMemo(() => {
    const grouped = new Map<number, ScriptProject[]>();
    for (const project of projects) {
      if (!project.recurringWeekday) continue;
      const list = grouped.get(project.recurringWeekday) ?? [];
      list.push(project);
      grouped.set(project.recurringWeekday, list);
    }
    return grouped;
  }, [projects]);
  const unscheduled = useMemo(() => projects.filter((project) => !project.scheduledDate), [projects]);
  const todayKey = toDateKey(new Date());
  const monthDays = useMemo(() => {
    const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [monthCursor]);
  const monthKey = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`;
  const monthProjects = projects.filter((project) => project.scheduledDate?.startsWith(monthKey));
  const monthShot = monthProjects.filter((project) => project.status === 'shot').length;
  const monthLikes = monthProjects.reduce((total, project) => total + (project.likes ?? 0), 0);
  const selected = projects.find((project) => project.id === selectedId) ?? null;
  const weekKey = toDateKey(weekStart);

  function scheduleProject(project: ScriptProject, dateKey: string) {
    onChange({
      ...project,
      scheduledDate: dateKey,
      status: project.status === 'shot' ? 'shot' : 'scheduled',
      updatedAt: new Date().toISOString(),
    });
  }

  function handleDragStart(event: DragEvent<HTMLElement>, project: ScriptProject) {
    event.dataTransfer.setData('text/plain', project.id);
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDrop(dateKey: string, event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    const project = projects.find((item) => item.id === id);
    if (project) scheduleProject(project, dateKey);
    setDragOverKey(null);
  }

  function handleDropBack(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    const project = projects.find((item) => item.id === id);
    if (project?.scheduledDate) {
      onChange({ ...project, scheduledDate: undefined, status: project.status === 'shot' ? 'shot' : 'draft', updatedAt: new Date().toISOString() });
    }
    setDragOverKey(null);
  }

  function changeSelectedDate(value: string) {
    if (!selected) return;
    onChange({
      ...selected,
      scheduledDate: value || undefined,
      status: selected.status === 'shot' ? 'shot' : value ? 'scheduled' : 'draft',
      updatedAt: new Date().toISOString(),
    });
  }

  function changeSelectedLikes(raw: string) {
    if (!selected) return;
    onChange({
      ...selected,
      likes: raw === '' ? undefined : Math.max(0, Math.floor(Number(raw) || 0)),
      updatedAt: new Date().toISOString(),
    });
  }

  function toggleSelectedShot() {
    if (!selected) return;
    onChange({
      ...selected,
      status: selected.status === 'shot' ? (selected.scheduledDate ? 'scheduled' : 'draft') : 'shot',
      updatedAt: new Date().toISOString(),
    });
  }

  function removeSchedule() {
    if (!selected) return;
    onChange({
      ...selected,
      scheduledDate: undefined,
      status: selected.status === 'shot' ? 'shot' : 'draft',
      updatedAt: new Date().toISOString(),
    });
  }

  const previewText = selected ? Object.values(selected.draft.blocks).find((value) => value.trim()) ?? '' : '';

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          <span>共 {projects.length} 个脚本</span>
          <span className="text-line">·</span>
          <span>待排期 {unscheduled.length} 个</span>
        </div>
        <div className="flex overflow-hidden rounded-md border border-line text-[12px]">
          <button type="button" onClick={() => setView('week')} aria-pressed={view === 'week'} className={`px-3 py-1.5 ${view === 'week' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>周视图</button>
          <button type="button" onClick={() => setView('month')} aria-pressed={view === 'month'} className={`px-3 py-1.5 ${view === 'month' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>月视图</button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside
          className={`section-panel order-2 flex flex-col lg:sticky lg:top-[68px] lg:order-1 lg:max-h-[calc(100vh-96px)] ${dragOverKey === '__backlog__' ? 'ring-2 ring-brand/40' : ''}`}
          onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
          onDragEnter={() => setDragOverKey('__backlog__')}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverKey(null); }}
          onDrop={handleDropBack}
        >
          <div className="mb-1 flex items-baseline justify-between border-b border-line pb-3">
            <h2 className="section-heading">待排期</h2>
            <span className="text-[12px] text-muted">{unscheduled.length} 个脚本</span>
          </div>
          <p className="mb-2 text-[10px] leading-4 text-muted">拖到右侧日历的某一天即可排期；把日历里的草稿拖回这里可取消排期。</p>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {unscheduled.length > 0 ? (
              unscheduled.map((project) => (
                <article
                  key={project.id}
                  draggable
                  onDragStart={(event) => handleDragStart(event, project)}
                  className="cursor-grab rounded-md border border-line bg-white px-2.5 py-2 transition hover:border-brand/40"
                >
                  <button type="button" className="block w-full truncate text-left text-[12px] font-medium text-ink hover:text-brand" onClick={() => setSelectedId(project.id)} title={getProjectTitle(project)}>
                    {getProjectTitle(project)}
                  </button>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted">
                    <span className="truncate">{getTemplateName(project, templates)}</span>
                    <span>· {statusNames[project.status]}</span>
                  </div>
                </article>
              ))
            ) : (
              <div className="rounded-md border border-dashed border-line bg-[#fafafa] px-4 py-6 text-center text-[12px] leading-5 text-muted">
                {projects.length === 0
                  ? '还没有脚本项目。完成选题与初稿后，就能在这里安排拍摄。'
                  : '所有脚本都已安排拍摄日期。'}
              </div>
            )}
          </div>
        </aside>

        <div className="section-panel order-1 lg:order-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-heading num">{view === 'week' ? formatWeekRange(weekStart, addDays(weekStart, 6)) : `${monthCursor.getFullYear()} 年 ${monthCursor.getMonth() + 1} 月`}</h2>
              <p className="mt-0.5 text-[11px] text-muted">{view === 'week' ? '周一至周日 · 把左侧草稿拖进某一天' : `本月拍摄记录 · 已拍 ${monthShot} / 已排 ${monthProjects.length} · 点赞合计 ${monthLikes}`}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {view === 'week' ? <>
                <button type="button" className="btn-secondary" onClick={() => setWeekStart((current) => addDays(current, -7))}>上一周</button>
                <button type="button" className="btn-secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>本周</button>
                <button type="button" className="btn-secondary" onClick={() => setWeekStart((current) => addDays(current, 7))}>下一周</button>
              </> : <>
                <button type="button" className="btn-secondary" onClick={() => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}>上个月</button>
                <button type="button" className="btn-secondary" onClick={() => setMonthCursor(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); })}>本月</button>
                <button type="button" className="btn-secondary" onClick={() => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}>下个月</button>
              </>}
            </div>
          </div>

          {view === 'week' ? <>
            <div className="overflow-x-auto">
              <div className="grid min-w-[980px] grid-cols-7 gap-2">
                {weekDays.map(({ name, date }, index) => {
                  const dateKey = toDateKey(date);
                  const dayProjects = projectsByDate.get(dateKey) ?? [];
                  const dayPlans = plansByWeekday.get(index + 1) ?? [];
                  const isToday = dateKey === todayKey;
                  return (
                    <section
                      key={dateKey}
                      aria-label={`${name} ${date.getMonth() + 1}月${date.getDate()}日`}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                      onDragEnter={() => setDragOverKey(dateKey)}
                      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverKey(null); }}
                      onDrop={(event) => handleDrop(dateKey, event)}
                      className={`flex h-[300px] flex-col rounded-md border p-2 transition ${dragOverKey === dateKey ? 'border-brand bg-brand/5' : isToday ? 'border-blue-200 bg-blue-50/40' : 'border-line bg-[#fafafa]'}`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-1 border-b border-line pb-2">
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-[12px] font-medium ${isToday ? 'text-brand' : 'text-ink'}`}>{name}</span>
                          <span className="num text-[11px] text-muted">{date.getMonth() + 1}/{date.getDate()}</span>
                        </div>
                        {isToday && <span className="text-[10px] text-brand">今天</span>}
                      </div>
                      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                        {dayPlans.map((plan) => (
                          <div
                            key={plan.id}
                            className="plan-card cursor-default select-none rounded border border-dashed border-[#c8d3e4] bg-white/70 px-2 py-1.5"
                            title="每周固定计划，示例内容不可点击"
                            aria-disabled="true"
                          >
                            <div className="flex items-center justify-between gap-1 text-[9px] text-muted">
                              <span>周更计划</span>
                              <span>示例</span>
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted">{getProjectTitle(plan)}</div>
                          </div>
                        ))}
                        {dayProjects.map((project) => (
                          <article
                            key={project.id}
                            draggable
                            onDragStart={(event) => handleDragStart(event, project)}
                            className={`cursor-grab rounded border bg-white px-2 py-1.5 ${project.status === 'shot' ? 'border-emerald-200 bg-emerald-50/60' : 'border-line'}`}
                          >
                            <button type="button" onClick={() => setSelectedId(project.id)} className="line-clamp-2 w-full text-left text-[11px] font-medium leading-4 text-ink hover:text-brand" title={getProjectTitle(project)}>
                              {project.status === 'shot' ? '✓ ' : ''}{getProjectTitle(project)}
                            </button>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] text-muted">
                              <span>{statusNames[project.status]}</span>
                              {project.likes !== undefined ? <span className="num">♥{project.likes}</span> : <span>赞未回填</span>}
                            </div>
                          </article>
                        ))}
                        {dayProjects.length === 0 && dayPlans.length === 0 && <p className="py-7 text-center text-[11px] text-muted">拖到这里排期</p>}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 rounded-md border border-line bg-[#fafafa] p-3">
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-[12px] font-medium text-ink">本周计划</h3>
                <span className="text-[10px] text-muted">自动保存 · 只显示这一周</span>
              </div>
              <textarea
                aria-label="本周计划"
                rows={3}
                className="input w-full resize-y py-2 text-[12px] leading-5 text-ink"
                placeholder="写下本周安排，例如：周三前定稿两版标题；周五集中拍摄 3 条；周日回填点赞。"
                value={weekPlans[weekKey] ?? ''}
                onChange={(event) => onWeekPlanChange(weekKey, event.target.value)}
              />
            </div>
          </> : (
            <div className="overflow-x-auto">
              <div className="min-w-[840px]">
                <div className="grid grid-cols-7 gap-1 pb-1">
                  {weekDayNames.map((name) => <div key={name} className="px-2 py-1 text-center text-[11px] text-muted">{name}</div>)}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {monthDays.map((day) => {
                    const dateKey = toDateKey(day);
                    const dayProjects = projectsByDate.get(dateKey) ?? [];
                    const weekday = ((day.getDay() + 6) % 7) + 1;
                    const inMonth = day.getMonth() === monthCursor.getMonth();
                    const dayPlans = inMonth ? plansByWeekday.get(weekday) ?? [] : [];
                    const isToday = dateKey === todayKey;
                    return (
                      <div
                        key={dateKey}
                        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                        onDragEnter={() => setDragOverKey(dateKey)}
                        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverKey(null); }}
                        onDrop={(event) => handleDrop(dateKey, event)}
                        className={`min-h-[96px] rounded-md border p-1.5 transition ${dragOverKey === dateKey ? 'border-brand bg-brand/5' : inMonth ? (isToday ? 'border-blue-200 bg-blue-50/40' : 'border-line bg-white') : 'border-line bg-[#fafafa] text-muted opacity-70'}`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className={`num text-[11px] ${isToday ? 'font-semibold text-brand' : inMonth ? 'text-ink' : 'text-muted'}`}>{day.getDate()}</span>
                          {isToday && <span className="text-[9px] text-brand">今天</span>}
                        </div>
                        <div className="space-y-1">
                          {dayPlans.map((plan) => (
                            <div
                              key={plan.id}
                              className="plan-card cursor-default select-none truncate rounded border border-dashed border-[#c8d3e4] px-1 py-0.5 text-[9px] text-muted"
                              title="每周固定计划，示例内容不可点击"
                              aria-disabled="true"
                            >
                              计划 · {getProjectTitle(plan)}
                            </div>
                          ))}
                          {dayProjects.slice(0, 3 - dayPlans.length).map((project) => (
                            <button
                              key={project.id}
                              type="button"
                              draggable
                              onDragStart={(event) => handleDragStart(event, project)}
                              onClick={() => setSelectedId(project.id)}
                              title={`${getProjectTitle(project)} · ${statusNames[project.status]}${project.likes !== undefined ? ` · 赞 ${project.likes}` : ''}`}
                              className={`block w-full cursor-grab truncate rounded px-1 py-0.5 text-left text-[10px] ${project.status === 'shot' ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-[#f2f4f7] text-ink hover:text-brand'}`}
                            >
                              {project.status === 'shot' ? '✓ ' : ''}{getProjectTitle(project)}
                              {project.likes !== undefined && <span className="num ml-1 text-[9px] text-muted">♥{project.likes}</span>}
                            </button>
                          ))}
                          {dayProjects.length > 3 - dayPlans.length && <div className="pl-1 text-[9px] text-muted">还有 {dayProjects.length - (3 - dayPlans.length)} 个</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 px-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="calendar-detail-title" className="max-h-[86vh] w-full max-w-[460px] overflow-y-auto rounded-lg border border-line bg-white p-5 text-ink shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="calendar-detail-title" className="text-[15px] font-semibold leading-6">{getProjectTitle(selected)}</h2>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{selected.topic.title}</p>
              </div>
              <button type="button" className="text-xl leading-none text-muted hover:text-ink" onClick={() => setSelectedId(null)} aria-label="关闭草稿详情">×</button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className={`rounded-full border px-1.5 py-0.5 ${selected.status === 'shot' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-line bg-[#f2f4f7] text-muted'}`}>{statusNames[selected.status]}</span>
              <span className="rounded-full border border-line bg-[#fafafa] px-1.5 py-0.5 text-muted">{getTemplateName(selected, templates)}</span>
              <span className="text-muted">{selected.scheduledDate ? `拍摄 ${selected.scheduledDate}` : '未排期'}</span>
            </div>

            {previewText && <div className="mt-3 rounded-md border border-line bg-[#fafafa] p-3"><div className="text-[10px] text-muted">草稿预览</div><div className="mt-1 line-clamp-3 whitespace-pre-wrap text-[12px] leading-5 text-ink">{previewText}</div></div>}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] text-muted">拍摄日期
                <input type="date" className="input mt-1 h-9 w-full" value={selected.scheduledDate ?? ''} onChange={(event) => changeSelectedDate(event.target.value)} aria-label="拍摄日期" />
              </label>
              <label className="text-[11px] text-muted">点赞数回填
                <input type="number" min={0} inputMode="numeric" className="input mt-1 h-9 w-full" value={selected.likes === undefined ? '' : String(selected.likes)} onChange={(event) => changeSelectedLikes(event.target.value)} placeholder="留空为未回填" aria-label="点赞数" />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary h-8 px-2.5 text-[12px]" onClick={toggleSelectedShot}>{selected.status === 'shot' ? '恢复待拍' : '标记已拍'}</button>
                {selected.scheduledDate && <button type="button" className="btn-secondary h-8 px-2.5 text-[12px]" onClick={removeSchedule}>移出排期</button>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary h-8 px-2.5 text-[12px]" onClick={() => setSelectedId(null)}>关闭</button>
                <button type="button" className="btn-primary h-8 px-2.5 text-[12px]" onClick={() => { setSelectedId(null); onOpen(selected); }}>编辑草稿</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
