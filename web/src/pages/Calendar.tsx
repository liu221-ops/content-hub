import { useEffect, useMemo, useState } from 'react';
import type { DragEvent } from 'react';
import type { ScriptSchedule } from '../data/entities';
import { listGenerations, type GenerationSummary } from '../lib/hub';

/* 拍摄日历：排的是脚本库里的真实脚本（生成记录），不再是本地 mock 草稿。
 * 生成记录 id ↔ 拍摄日期 存在 AppState.schedules 里；删掉生成记录时排期自然失效。
 */

type CalendarProps = {
  schedules: Record<string, ScriptSchedule>;
  onSchedule: (id: string, patch: ScriptSchedule | null) => void;
  onOpenScript: (id: string) => void;
  weekPlans: Record<string, string>;
  onWeekPlanChange: (weekKey: string, value: string) => void;
};

const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const statusNames: Record<ScriptSchedule['status'], string> = { scheduled: '待拍', shot: '已拍' };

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

function scriptTitle(script: GenerationSummary) {
  return script.topic?.trim() || '(无话题)';
}

export function Calendar({ schedules, onSchedule, onOpenScript, weekPlans, onWeekPlanChange }: CalendarProps) {
  const [view, setView] = useState<'week' | 'month'>('week');
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [scripts, setScripts] = useState<GenerationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const scriptById = useMemo(() => new Map(scripts.map((script) => [script.id, script])), [scripts]);
  const weekDays = useMemo(() => weekDayNames.map((name, index) => ({ name, date: addDays(weekStart, index) })), [weekStart]);
  const scriptsByDate = useMemo(() => {
    const grouped = new Map<string, GenerationSummary[]>();
    for (const [id, schedule] of Object.entries(schedules)) {
      const script = scriptById.get(id);
      if (!script) continue;
      const list = grouped.get(schedule.date) ?? [];
      list.push(script);
      grouped.set(schedule.date, list);
    }
    return grouped;
  }, [schedules, scriptById]);
  const unscheduled = useMemo(() => scripts.filter((script) => !schedules[script.id]), [scripts, schedules]);
  const todayKey = toDateKey(new Date());
  const monthDays = useMemo(() => {
    const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [monthCursor]);
  const monthKey = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`;
  const monthScheduled = Object.values(schedules).filter((schedule) => schedule.date.startsWith(monthKey));
  const monthShot = monthScheduled.filter((schedule) => schedule.status === 'shot').length;
  const weekKey = toDateKey(weekStart);

  function handleDragStart(event: DragEvent<HTMLElement>, id: string) {
    event.dataTransfer.setData('text/plain', id);
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDrop(dateKey: string, event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    const script = scriptById.get(id);
    if (script) onSchedule(script.id, { date: dateKey, status: schedules[script.id]?.status ?? 'scheduled' });
    setDragOverKey(null);
  }

  function handleDropBack(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    if (id) onSchedule(id, null);
    setDragOverKey(null);
  }

  function toggleShot(script: GenerationSummary) {
    const schedule = schedules[script.id];
    if (!schedule) return;
    onSchedule(script.id, { ...schedule, status: schedule.status === 'shot' ? 'scheduled' : 'shot' });
  }

  // 待排期改成右侧竖列：横着放一长条要来回拖，竖向列表和右侧日期列对齐更顺手
  const pendingPanel = (
    <div
      className={`flex h-full flex-col rounded-md border p-2 ${dragOverKey === '__backlog__' ? 'border-brand bg-brand/5' : 'border-line bg-[#fafafa]'}`}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
      onDragEnter={() => setDragOverKey('__backlog__')}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverKey(null); }}
      onDrop={handleDropBack}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[12px] font-medium text-ink">待排期</h3>
        <span className="num text-[11px] text-muted">{unscheduled.length} 个脚本</span>
      </div>
      <p className="mt-0.5 text-[10px] leading-4 text-muted">拖到左侧某一天排期；从日历拖回这里取消</p>
      {loading && <p className="mt-2 text-[11.5px] text-muted">读取脚本库…</p>}
      {error && <p className="mt-2 text-[11.5px] text-red-600">{error}</p>}
      {!loading && !error && unscheduled.length === 0 && (
        <p className="mt-2 text-[11.5px] leading-5 text-muted">
          {scripts.length === 0 ? '脚本库还没有脚本：先去「方法工作台 → 按方法生成」跑一次。' : '脚本库里的脚本都已排期。'}
        </p>
      )}
      {unscheduled.length > 0 && (
        <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {unscheduled.map((script) => (
            <article
              key={script.id}
              draggable
              onDragStart={(event) => handleDragStart(event, script.id)}
              className="cursor-grab rounded border border-line bg-white px-2 py-1.5 transition hover:border-brand/40"
            >
              <button
                type="button"
                onClick={() => onOpenScript(script.id)}
                className="block w-full truncate text-left text-[11.5px] font-medium text-ink hover:text-brand"
                title={scriptTitle(script)}
              >
                {scriptTitle(script)}
              </button>
              <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-muted">
                <span className="truncate">{script.candidateCount} 版{script.model ? ` · ${script.model}` : ''}</span>
                <span className="shrink-0">{new Date(script.savedAt).toLocaleDateString()}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          <span>共 {scripts.length} 个脚本</span>
          <span className="text-line">·</span>
          <span>待排期 {unscheduled.length} 个</span>
        </div>
        <div className="flex overflow-hidden rounded-md border border-line text-[12px]">
          <button type="button" onClick={() => setView('week')} aria-pressed={view === 'week'} className={`px-3 py-1.5 ${view === 'week' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>周视图</button>
          <button type="button" onClick={() => setView('month')} aria-pressed={view === 'month'} className={`px-3 py-1.5 ${view === 'month' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>月视图</button>
        </div>
      </div>

      <div className="section-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-heading num">{view === 'week' ? formatWeekRange(weekStart, addDays(weekStart, 6)) : `${monthCursor.getFullYear()} 年 ${monthCursor.getMonth() + 1} 月`}</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              {view === 'week' ? '周一至周日 · 从右侧待排期拖进来' : `本月拍摄记录 · 已拍 ${monthShot} / 已排 ${monthScheduled.length}`}
            </p>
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

        <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
          <div className="min-w-0 flex-1 space-y-3">
        {view === 'week' ? <>
          <div className="overflow-x-auto">
            <div className="grid min-w-[700px] grid-cols-7 gap-2">
              {weekDays.map(({ name, date }) => {
                const dateKey = toDateKey(date);
                const dayScripts = scriptsByDate.get(dateKey) ?? [];
                const isToday = dateKey === todayKey;
                return (
                  <section
                    key={dateKey}
                    aria-label={`${name} ${date.getMonth() + 1}月${date.getDate()}日`}
                    onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                    onDragEnter={() => setDragOverKey(dateKey)}
                    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverKey(null); }}
                    onDrop={(event) => handleDrop(dateKey, event)}
                    className={`flex h-[400px] flex-col rounded-md border p-2 transition ${dragOverKey === dateKey ? 'border-brand bg-brand/5' : isToday ? 'border-blue-200 bg-blue-50/40' : 'border-line bg-[#fafafa]'}`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-1 border-b border-line pb-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className={`text-[12px] font-medium ${isToday ? 'text-brand' : 'text-ink'}`}>{name}</span>
                        <span className="num text-[11px] text-muted">{date.getMonth() + 1}/{date.getDate()}</span>
                      </div>
                      {isToday && <span className="text-[10px] text-brand">今天</span>}
                    </div>
                    <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                      {dayScripts.map((script) => {
                        const schedule = schedules[script.id];
                        return (
                          <article
                            key={script.id}
                            draggable
                            onDragStart={(event) => handleDragStart(event, script.id)}
                            className={`cursor-grab rounded border bg-white px-2 py-1.5 ${schedule.status === 'shot' ? 'border-emerald-200 bg-emerald-50/60' : 'border-line'}`}
                          >
                            <button type="button" onClick={() => onOpenScript(script.id)} className="line-clamp-2 w-full text-left text-[11px] font-medium leading-4 text-ink hover:text-brand" title={scriptTitle(script)}>
                              {schedule.status === 'shot' ? '✓ ' : ''}{scriptTitle(script)}
                            </button>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] text-muted">
                              <button type="button" className="hover:text-brand" onClick={() => toggleShot(script)}>{statusNames[schedule.status]}</button>
                              <button type="button" className="hover:text-red-600" onClick={() => onSchedule(script.id, null)} aria-label="移出排期">×</button>
                            </div>
                          </article>
                        );
                      })}
                      {dayScripts.length === 0 && <p className="py-7 text-center text-[11px] text-muted">拖到这里排期</p>}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>

          <div className="rounded-md border border-line bg-[#fafafa] p-3">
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
                  const dayScripts = scriptsByDate.get(dateKey) ?? [];
                  const inMonth = day.getMonth() === monthCursor.getMonth();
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
                        {dayScripts.slice(0, 3).map((script) => {
                          const schedule = schedules[script.id];
                          return (
                            <button
                              key={script.id}
                              type="button"
                              draggable
                              onDragStart={(event) => handleDragStart(event, script.id)}
                              onClick={() => onOpenScript(script.id)}
                              title={`${scriptTitle(script)} · ${statusNames[schedule.status]}`}
                              className={`block w-full cursor-grab truncate rounded px-1 py-0.5 text-left text-[10px] ${schedule.status === 'shot' ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-[#f2f4f7] text-ink hover:text-brand'}`}
                            >
                              {schedule.status === 'shot' ? '✓ ' : ''}{scriptTitle(script)}
                            </button>
                          );
                        })}
                        {dayScripts.length > 3 && <div className="pl-1 text-[9px] text-muted">还有 {dayScripts.length - 3} 个</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
          </div>
          <aside className="flex w-full shrink-0 flex-col lg:w-[236px]">{pendingPanel}</aside>
        </div>
      </div>
    </section>
  );
}
