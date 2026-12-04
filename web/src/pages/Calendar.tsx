import { useMemo, useState } from 'react';
import type { ScriptProject } from '../data/entities';
import type { Template } from '../types';

type CalendarProps = {
  projects: ScriptProject[];
  templates: Template[];
  onOpen: (project: ScriptProject) => void;
  onChange: (project: ScriptProject) => void;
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

function ProjectCard({ project, templateName, onOpen, onChange }: { project: ScriptProject; templateName: string } & Pick<CalendarProps, 'onOpen' | 'onChange'>) {
  const title = getProjectTitle(project);
  const isShot = project.status === 'shot';

  function changeDate(value: string) {
    onChange({
      ...project,
      scheduledDate: value || undefined,
      status: isShot ? 'shot' : value ? 'scheduled' : 'draft',
      updatedAt: new Date().toISOString(),
    });
  }

  function toggleShot() {
    onChange({
      ...project,
      status: isShot ? (project.scheduledDate ? 'scheduled' : 'draft') : 'shot',
      updatedAt: new Date().toISOString(),
    });
  }

  function changeLikes(raw: string) {
    onChange({
      ...project,
      likes: raw === '' ? undefined : Math.max(0, Math.floor(Number(raw) || 0)),
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <article className={`min-w-0 rounded-md border p-3 ${isShot ? 'border-emerald-200 bg-emerald-50/40' : 'border-line bg-white'}`}>
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          className="min-w-0 text-left text-[13px] font-medium leading-5 text-ink hover:text-brand hover:underline"
          onClick={() => onOpen(project)}
          title={title}
        >
          {title}
        </button>
        <span className={`shrink-0 text-[11px] ${isShot ? 'text-emerald-700' : 'text-muted'}`}>
          {statusNames[project.status]}
        </span>
      </div>
      <div className="mt-1 text-[11px] text-muted">{templateName}</div>
      <label className="mt-3 block">
        <span className="mb-1 block text-[11px] text-muted">拍摄日期</span>
        <input
          type="date"
          className="input h-8 w-full min-w-0"
          value={project.scheduledDate ?? ''}
          onChange={(event) => changeDate(event.target.value)}
          aria-label={`${title}的拍摄日期`}
        />
      </label>
      <label className="mt-2 block">
        <span className="mb-1 block text-[11px] text-muted">点赞数回填 <span className="text-muted/70">（发布后填写，留空为未回填）</span></span>
        <input
          type="number"
          min={0}
          inputMode="numeric"
          className="input h-8 w-full min-w-0"
          value={project.likes === undefined ? '' : String(project.likes)}
          onChange={(event) => changeLikes(event.target.value)}
          placeholder="未回填"
          aria-label={`${title}的点赞数`}
        />
      </label>
      <button type="button" className="btn-secondary mt-2 w-full" onClick={toggleShot}>
        {isShot ? '恢复待拍' : '标记已拍'}
      </button>
    </article>
  );
}

export function Calendar({ projects, templates, onOpen, onChange }: CalendarProps) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const weekDays = useMemo(() => weekDayNames.map((name, index) => ({ name, date: addDays(weekStart, index) })), [weekStart]);
  const projectsByDate = useMemo(() => {
    const grouped = new Map<string, ScriptProject[]>();
    for (const project of projects) {
      if (!project.scheduledDate) continue;
      const dayProjects = grouped.get(project.scheduledDate) ?? [];
      dayProjects.push(project);
      grouped.set(project.scheduledDate, dayProjects);
    }
    return grouped;
  }, [projects]);
  const unscheduled = useMemo(() => projects.filter((project) => !project.scheduledDate), [projects]);
  const todayKey = toDateKey(new Date());

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">拍摄日历</h1>
          <p className="mt-1 text-[13px] text-muted">按周安排脚本拍摄，点击标题可继续编辑。</p>
        </div>
        <span className="text-[12px] text-muted">共 {projects.length} 个脚本</span>
      </div>

      <div className="section-panel mb-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-heading num">{formatWeekRange(weekStart, addDays(weekStart, 6))}</h2>
            <p className="mt-0.5 text-[11px] text-muted">周一至周日 · 日期按本地时间计算</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => setWeekStart((current) => addDays(current, -7))}>上一周</button>
            <button type="button" className="btn-secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>本周</button>
            <button type="button" className="btn-secondary" onClick={() => setWeekStart((current) => addDays(current, 7))}>下一周</button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[1080px] grid-cols-7 gap-2">
            {weekDays.map(({ name, date }) => {
              const dateKey = toDateKey(date);
              const dayProjects = projectsByDate.get(dateKey) ?? [];
              const isToday = dateKey === todayKey;
              return (
                <section
                  key={dateKey}
                  aria-label={`${name} ${date.getMonth() + 1}月${date.getDate()}日`}
                  className={`min-h-[250px] rounded-md border p-2.5 ${isToday ? 'border-blue-200 bg-blue-50/40' : 'border-line bg-[#fafafa]'}`}
                >
                  <div className="mb-3 flex items-center justify-between gap-1 border-b border-line pb-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-[12px] font-medium ${isToday ? 'text-brand' : 'text-ink'}`}>{name}</span>
                      <span className="num text-[11px] text-muted">{date.getMonth() + 1}/{date.getDate()}</span>
                    </div>
                    {isToday && <span className="text-[10px] text-brand">今天</span>}
                  </div>
                  <div className="space-y-2">
                    {dayProjects.map((project) => (
                      <ProjectCard key={project.id} project={project} templateName={getTemplateName(project, templates)} onOpen={onOpen} onChange={onChange} />
                    ))}
                    {dayProjects.length === 0 && <p className="py-7 text-center text-[11px] text-muted">暂无安排</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>

      <div className="section-panel">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
          <h2 className="section-heading">待排期</h2>
          <span className="text-[12px] text-muted">{unscheduled.length} 个脚本</span>
        </div>
        {unscheduled.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {unscheduled.map((project) => (
              <ProjectCard key={project.id} project={project} templateName={getTemplateName(project, templates)} onOpen={onOpen} onChange={onChange} />
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-line bg-[#fafafa] px-6 py-8 text-center text-[13px] text-muted">
            {projects.length === 0
              ? '还没有脚本项目。完成选题与初稿后，就能在这里安排拍摄。'
              : '所有脚本都已安排拍摄日期，可在上方周视图中查看。'}
          </div>
        )}
      </div>
    </section>
  );
}
