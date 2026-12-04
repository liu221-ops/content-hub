import { useEffect, useMemo, useRef, useState } from 'react';
import type { Decision, DecisionStatus, HotWord, WorkCard } from '../data/entities';
import type { ContentFormat } from '../lib/intent';
import { candidateToTopic } from '../lib/score';
import type { Candidate } from '../lib/score';
import type { Template, TemplateId } from '../types';
import { CandidateCard } from '../components/CandidateCard';
import { TemplatePicker } from '../components/TemplatePicker';
import { hotWordSeeds, TODAY, workShowcase } from '../data/mock';
import { workCovers } from '../data/covers';

type TodayProps = {
  candidates: Candidate[];
  blockedCandidates: Candidate[];
  clusterCount: number;
  ideaCandidates: Candidate[];
  decisions: Decision[];
  works: WorkCard[];
  templates: Template[];
  intent: string;
  submittedIntent: string;
  contentFormat: ContentFormat;
  onFormatChange: (value: ContentFormat) => void;
  onIntentChange: (value: string) => void;
  onSubmitIntent: (value: string) => void;
  onAdopt: (candidate: Candidate, templateId: TemplateId) => void;
  onAdoptWork: (work: WorkCard, templateId: TemplateId) => void;
  onDecision: (candidate: Candidate, status: DecisionStatus, reason: string) => void;
  onRestore: (id: string) => void;
  onGoTopics: () => void;
  onCreateHotWordTopic: (word: HotWord) => void;
};

const examples = [
  '我想做一条 AI 会议纪要工具的实测视频',
  '想讲 AI 视频生成，给新手一个选择建议',
  '我想把最近的 AI 产品新闻讲得有意思',
];
const filters = ['全部', '工具实测', '教程方法', '行业事件', '零拍摄'] as const;
const timeRanges = ['全部', '近7天', '近30天'] as const;

/** 返回距离观察日的天数；日期缺失时返回 null，不参与时间筛选 */
function daysSincePublished(publishedAt: string): number | null {
  const match = /^(\d{2})-(\d{2})$/.exec(publishedAt);
  if (!match) return null;
  const [year, month, day] = TODAY.split('-').map(Number);
  const date = new Date(year, Number(match[1]) - 1, Number(match[2]));
  const today = new Date(year, month - 1, day);
  return Math.round((today.getTime() - date.getTime()) / 86400000);
}

/** 缺失指标保留为空，不用 0 冒充 */
const metricText = (value?: string) => value && value.trim() ? value : '—';

/** 从抖音链接里取作品 ID，用于请求原片封面 */
function douyinIdOf(url: string): string {
  return /\/video\/(\d{15,})/.exec(url)?.[1] ?? /[?&]modal_id=(\d{15,})/.exec(url)?.[1] ?? '';
}

const BASE_CARD_WIDTH = 220;
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 1.5;
const statusText: Record<DecisionStatus, string> = { shoot: '已采用', skip: '已跳过', off: '不符合' };
const statusTone: Record<DecisionStatus, string> = { shoot: 'text-[#7ce3b4]', skip: 'text-[#9eb3ff]', off: 'text-amber-200' };

export function Today({
  candidates,
  blockedCandidates,
  clusterCount,
  ideaCandidates,
  decisions,
  works,
  templates,
  intent,
  submittedIntent,
  contentFormat,
  onFormatChange,
  onIntentChange,
  onSubmitIntent,
  onAdopt,
  onAdoptWork,
  onDecision,
  onRestore,
  onGoTopics,
  onCreateHotWordTopic,
}: TodayProps) {
  const [picking, setPicking] = useState<Candidate | null>(null);
  const [pickingWork, setPickingWork] = useState<WorkCard | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('single_feature_test');
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部');
  const [timeRange, setTimeRange] = useState<(typeof timeRanges)[number]>('全部');
  const [expandedWorkId, setExpandedWorkId] = useState<string | null>(null);
  const [activeHotWordId, setActiveHotWordId] = useState<string | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [coversLoading, setCoversLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const poolRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = poolRef.current;
    if (!node) return;
    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current - event.deltaY * 0.0015)));
    }
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const ids = [...new Set(works.filter((work) => !work.demo && !workCovers[work.id]).map((work) => douyinIdOf(work.url)).filter(Boolean))];
    if (ids.length === 0) return;
    let alive = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 120000);
    setCoversLoading(true);
    fetch(`/api/covers?ids=${ids.join(',')}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => { if (alive && payload?.covers) setCovers(payload.covers); })
      .catch(() => {})
      .finally(() => { if (alive) setCoversLoading(false); window.clearTimeout(timer); });
    return () => { alive = false; controller.abort(); window.clearTimeout(timer); };
  }, [works]);

  const cardWidth = Math.round(BASE_CARD_WIDTH * zoom);
  const cardScale = cardWidth / BASE_CARD_WIDTH;

  const visibleWorks = useMemo(() => {
    const maxAge = timeRange === '近7天' ? 7 : timeRange === '近30天' ? 30 : null;
    return [...works]
      .filter((work) => filter === '全部' || (filter === '零拍摄' ? work.zeroShot : work.motif === filter))
      .filter((work) => {
        if (maxAge === null) return true;
        const age = daysSincePublished(workShowcase[work.id]?.publishedAt ?? '');
        return age !== null && age >= 0 && age <= maxAge;
      })
      .sort((a, b) => (workShowcase[b.id]?.heat ?? 0) - (workShowcase[a.id]?.heat ?? 0));
  }, [works, filter, timeRange]);
  const expandedWork = works.find((work) => work.id === expandedWorkId) ?? null;

  function pick(candidate: Candidate) {
    setPicking(candidate);
    setSelectedTemplate(candidate.suggestedTemplate);
  }

  function pickWork(work: WorkCard) {
    if (!work.templateId) return;
    setPickingWork(work);
    setSelectedTemplate(work.templateId);
  }

  function submit() {
    const value = intent.trim();
    if (!value || working) return;
    setWorking(true);
    window.setTimeout(() => { onSubmitIntent(value); setWorking(false); }, 650);
  }

  function changeZoom(step: number) {
    setZoom((current) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((current + step) * 100) / 100)));
  }

  const noIdeaSource = ideaCandidates.length > 0 && ideaCandidates.every((candidate) => candidate.sources.length === 0);
  const activeHotWord = hotWordSeeds.find((word) => word.id === activeHotWordId) ?? null;

  function useHotWord(word: HotWord) {
    onIntentChange(`我想做一条关于${word.word}的口播视频`);
  }

  return <section className="mx-auto max-w-[1680px]">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="mb-2 text-[11px] tracking-[0.16em] text-[#8290a4]">VIRAL REFERENCES · 爆款参考池</div>
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">今天，从哪条爆款开始？</h1>
        <p className="mt-2 text-[13px] text-[#9eabba]">先看已经验证过的内容，再借用结构做一条属于你的原创脚本。</p>
      </div>
      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-[#8998a9]">作品池 {works.length} 条：{works.filter((work) => !work.demo).length} 条真实拆解 + {works.filter((work) => work.demo).length} 条演示样本</span>
    </div>

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_268px]">
      <div className="min-w-0">
        <div className="overflow-hidden rounded-[16px] border border-white/10 bg-[#151b24]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="flex flex-wrap gap-1.5">{filters.map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-3 py-1 text-[12px] ${filter === item ? 'border-[#7895ff] bg-[#263450] text-white' : 'border-white/10 bg-white/5 text-[#9eabba] hover:text-white'}`}>{item}</button>)}</div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] text-[#738094]">按演示热度 · {visibleWorks.length} 条{coversLoading ? ' · 封面同步中…' : ''}</span>
              <div className="flex rounded-full border border-white/10 bg-white/5 p-0.5 text-[11px]">
                {timeRanges.map((item) => <button key={item} type="button" aria-pressed={timeRange === item} onClick={() => setTimeRange(item)} className={`rounded-full px-2.5 py-1 ${timeRange === item ? 'bg-[#303a49] text-white' : 'text-[#8998a9] hover:text-white'}`}>{item}</button>)}
              </div>
              <div className="flex rounded-full border border-white/10 bg-white/5 p-0.5 text-[11px]">
                <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${view === 'grid' ? 'bg-[#303a49] text-white' : 'text-[#8998a9] hover:text-white'}`}><span aria-hidden="true">▦</span>网格</button>
                <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${view === 'list' ? 'bg-[#303a49] text-white' : 'text-[#8998a9] hover:text-white'}`}><span aria-hidden="true">☰</span>列表</button>
              </div>
              {view === 'grid' && <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-white/5 p-0.5">
                <button type="button" aria-label="缩小卡片" title="缩小卡片" onClick={() => changeZoom(-0.1)} disabled={zoom <= MIN_ZOOM} className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] leading-none text-[#a9b6c6] hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30">−</button>
                <button type="button" onClick={() => setZoom(1)} title="恢复默认大小" className="num h-6 w-11 rounded-full text-[11px] text-[#c3ccd8] hover:bg-white/10 hover:text-white">{Math.round(zoom * 100)}%</button>
                <button type="button" aria-label="放大卡片" title="放大卡片" onClick={() => changeZoom(0.1)} disabled={zoom >= MAX_ZOOM} className="flex h-6 w-6 items-center justify-center rounded-full text-[13px] leading-none text-[#a9b6c6] hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30">+</button>
              </div>}
            </div>
          </div>

          {expandedWork && <div className="border-b border-[#3b4d6c] bg-[#19212d] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[11px] text-[#8ea5d4]">作品拆解 · {expandedWork.account}</div><h2 className="mt-1 text-[17px] font-semibold">{expandedWork.title}</h2></div><button className="text-[#8998a9] hover:text-white" onClick={() => setExpandedWorkId(null)} aria-label="关闭拆解">×</button></div>
            <p className="mt-3 text-[13px] leading-6 text-[#c3ccd8]">{expandedWork.summary}</p>
            <div className="mt-4 grid gap-3 text-[12px] text-[#9eabba] sm:grid-cols-4"><span>钩子<br /><b className="font-medium text-white">{expandedWork.hookType}</b></span><span>节奏<br /><b className="font-medium text-white">{expandedWork.pacing} · {expandedWork.cutsPerMin} 切镜/分</b></span><span>中位镜头<br /><b className="font-medium text-white">{expandedWork.medianShotS}s</b></span><span>建议模板<br /><b className="font-medium text-white">{templates.find((item) => item.id === expandedWork.templateId)?.name ?? '暂不复用'}</b></span></div>
            <div className="mt-4 flex flex-wrap gap-3"><a className="text-[12px] text-[#a1b9ff] hover:underline" href={expandedWork.url} target="_blank" rel="noreferrer">{expandedWork.demo ? '搜索相关视频 ↗' : '打开原片 ↗'}</a>{expandedWork.demo && <span className="text-[11px] text-[#738094]">演示样本，无原片链接</span>}{expandedWork.templateId && <button className="text-[12px] text-[#a1b9ff] hover:underline" onClick={() => pickWork(expandedWork)}>选择模板并开始写 →</button>}</div>
          </div>}

          <div ref={poolRef} className="pool-scroll overflow-y-auto overscroll-contain p-4" style={{ height: 'clamp(420px, 66vh, 760px)' }}>
            {visibleWorks.length === 0 ? <div className="rounded-[14px] border border-dashed border-white/15 p-10 text-center text-[12px] text-[#97a2b0]">这个分类暂时没有作品，切换分类看看。</div> : view === 'grid' ? (
              <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(0, ${cardWidth}px))`, justifyContent: 'start' }}>
                {visibleWorks.map((work) => {
                  const meta = workShowcase[work.id] ?? { likes: '—', comments: '—', publishedAt: '—', heat: 60, coverText: work.motif, color: '#354052' };
                  const cover = work.demo ? '' : workCovers[work.id] ?? covers[douyinIdOf(work.url)];
                  return <article key={work.id} className="group relative overflow-hidden rounded-[14px] border border-white/10 bg-[#181e27]">
                    <div className="relative aspect-[16/9] w-full" style={{ backgroundColor: meta.color }}>
                      {cover && <img src={cover} alt={`${work.title}视频封面`} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/10" />
                      <a className="absolute inset-0 z-10" href={work.url} target="_blank" rel="noreferrer" aria-label={work.demo ? `在抖音搜索${work.title}` : `打开抖音原片：${work.title}`} title={work.demo ? '演示样本，打开抖音搜索' : '打开抖音原片'} />
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 transition-opacity duration-150 group-hover:opacity-0">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] ${work.demo ? 'bg-black/45 text-white/75' : 'bg-black/25 text-white/70'}`}>抖音 · {work.demo ? '演示样本' : '原片'} · {work.motif}</span>
                        <span className="rounded-full bg-[#dbe5ff] px-2 py-0.5 text-[11px] font-medium text-[#1b2b4d]">热度 {meta.heat}</span>
                      </div>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 transition-opacity duration-150 group-hover:opacity-0">
                        <div className="line-clamp-1 font-semibold tracking-tight text-white" style={{ fontSize: `${Math.round(18 * cardScale)}px` }}>{meta.coverText}</div>
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-white/75">{work.title}</div>
                        <div className="mt-0.5 truncate text-[10px] text-white/50">{work.account} · {work.followers} 粉丝 · {metricText(meta.publishedAt)}{!meta.likes?.trim() && <span className="ml-1 rounded border border-amber-300/40 px-1 text-[9px] text-amber-200">指标待回填</span>}<span className="ml-1 text-white/45">{work.demo ? '搜索 ↗' : '原片 ↗'}</span></div>
                      </div>
                      <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end bg-[#0c1118]/95 p-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                        <div className="text-[11px] text-white/80">赞 {metricText(meta.likes)} · 评 {metricText(meta.comments)} · {work.durationS}s · 可迁移 {work.transferability}/5</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-white/60"><span>{work.hookType}</span><span>·</span><span>{work.layer}</span>{work.zeroShot && <span className="rounded border border-emerald-300/25 px-1 text-[#91d9b6]">零拍摄</span>}{work.demo && <span className="rounded border border-white/20 px-1">演示</span>}</div>
                        <div className="mt-2 flex gap-2"><button type="button" className="pointer-events-auto flex-1 rounded-md border border-white/25 px-2 py-1 text-[11px] text-white hover:bg-white/10" onClick={() => setExpandedWorkId(expandedWorkId === work.id ? null : work.id)}>{expandedWorkId === work.id ? '收起拆解' : '看拆解'}</button><button type="button" className="pointer-events-auto flex-1 rounded-md bg-[#dbe5ff] px-2 py-1 text-[11px] font-medium text-[#1b2b4d] hover:bg-white disabled:cursor-not-allowed disabled:opacity-35" disabled={!work.templateId} title={!work.templateId ? '该作品结构暂不建议复用' : undefined} onClick={() => pickWork(work)}>用这个结构</button></div>
                      </div>
                    </div>
                  </article>;
                })}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-[12px]">
                  <thead className="text-left text-[#8e9aab]">
                    <tr>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">热度</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">账号</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">标题</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">时长</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">切镜/分</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">钩子</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">母题 · 层级</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-left font-medium">商单</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-right font-medium">可迁移</th>
                      <th className="sticky top-0 z-10 bg-[#1c2430] px-3 py-2 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleWorks.map((work) => {
                      const meta = workShowcase[work.id] ?? { likes: '—', comments: '—', publishedAt: '—', heat: 60, coverText: work.motif, color: '#354052' };
                      return <tr key={work.id} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                        <td className="num px-3 py-2 font-medium text-[#9eb3ff]">{meta.heat}</td>
                        <td className="whitespace-nowrap px-3 py-2"><span className="text-[#d5deec]">{work.account}</span><span className="ml-1.5 text-[10px] text-[#738094]">{work.followers}</span></td>
                        <td className="px-3 py-2 text-[#e8edf4]"><a href={work.url} target="_blank" rel="noreferrer" className="hover:text-[#a1b9ff] hover:underline" onClick={(event) => event.stopPropagation()}>{work.title} <span className="text-[#7f8ea3]">↗</span></a>{work.demo && <span className="ml-1.5 rounded border border-white/15 px-1 py-0.5 text-[10px] text-[#8e9aab]">演示</span>}{work.zeroShot && <span className="ml-1.5 rounded border border-emerald-300/20 bg-emerald-300/10 px-1 py-0.5 text-[10px] text-[#91d9b6]">零拍摄</span>}{!meta.likes?.trim() && <span className="ml-1.5 rounded border border-amber-300/30 px-1 py-0.5 text-[10px] text-amber-200">指标待回填</span>}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-[#8e9aab]">{work.durationS}s</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-[#8e9aab]">{work.cutsPerMin}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#8e9aab]">{work.hookType}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#8e9aab]">{work.motif} · {work.layer}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#8e9aab]">{work.sponsored === 'no' ? '否' : work.sponsored === 'yes' ? `是 · ${work.sponsor ?? '品牌'}` : '存疑'}</td>
                        <td className={`num px-3 py-2 text-right font-semibold ${work.transferability >= 4 ? 'text-[#7ce3b4]' : 'text-[#a9b6c6]'}`}>{work.transferability}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right"><button className="text-[#a1b9ff] hover:underline" onClick={() => setExpandedWorkId(expandedWorkId === work.id ? null : work.id)}>{expandedWorkId === work.id ? '收起' : '看拆解'}</button><button className="ml-3 text-[#dbe5ff] hover:underline disabled:cursor-not-allowed disabled:text-[#5b6676]" disabled={!work.templateId} title={!work.templateId ? '该作品结构暂不建议复用' : undefined} onClick={() => pickWork(work)}>用结构</button></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-2 text-[10px] text-[#667487]">
            <span>{view === 'grid' ? '点卡片打开抖音原片 · 悬停可看拆解/用结构 · Ctrl / ⌘ + 滚轮缩放' : '点标题打开抖音原片 · 可纵向对比时长、切镜、钩子与可迁移性'}</span>
            <span className="num">{view === 'grid' ? `缩放范围 ${Math.round(MIN_ZOOM * 100)}%–${Math.round(MAX_ZOOM * 100)}% · 封面为抖音原片封面` : '演示样本跳转抖音搜索'}</span>
          </div>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="rounded-[14px] border border-[#3b4552] bg-[#202732] p-4">
          <div className="text-[12px] font-medium text-[#d5deec]">没有满意的参考？</div>
          <p className="mt-1 text-[11px] leading-5 text-[#8998a9]">用一句话补充你的主题，生成另外 3 个切口。</p>
          <textarea aria-label="描述你想创作的内容" value={intent} onChange={(event) => onIntentChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } }} placeholder="例如：给产品经理实测一款 AI 会议纪要工具…" className="mt-3 min-h-[92px] w-full resize-none rounded-md border border-white/10 bg-[#151b24] p-3 text-[13px] leading-6 text-white outline-none placeholder:text-[#667487] focus:border-[#7895ff]" />
          <div className="mt-2 flex items-center justify-between gap-2"><select aria-label="内容形态" className="rounded-full border border-white/10 bg-[#27303c] px-2.5 py-1 text-[11px] text-[#d5deec] outline-none" value={contentFormat} onChange={(event) => onFormatChange(event.target.value as ContentFormat)}><option value="口播视频">口播视频</option><option value="图文">图文</option></select><button className="rounded-full bg-[#ecf1ff] px-4 py-1.5 text-[12px] font-semibold text-[#1b2b4d] hover:bg-white disabled:opacity-40" onClick={submit} disabled={!intent.trim() || working}>{working ? '整理中…' : '生成切口 ↗'}</button></div>
          <div className="mt-3 flex flex-wrap gap-1.5">{examples.slice(0, 2).map((example, index) => <button key={example} onClick={() => onIntentChange(example)} className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-[#9eabba] hover:text-white">{index === 0 ? '工具实测' : '新手选择建议'}</button>)}</div>
        </div>
        <div className="rounded-[14px] border border-white/10 bg-[#181e27] p-4">
          <div className="text-[12px] font-medium text-[#d5deec]">热词辅助</div>
          <p className="mt-1 text-[11px] text-[#738094]">只提供方向，不替代已验证的爆款参考。点词可查看出处与观察时间。</p>
          <div className="mt-3 flex flex-wrap gap-2">{hotWordSeeds.map((word) => <button key={word.id} onClick={() => setActiveHotWordId(activeHotWordId === word.id ? null : word.id)} aria-pressed={activeHotWordId === word.id} className={`rounded-full px-2.5 py-1 text-[11px] ${activeHotWordId === word.id ? 'bg-[#33415a] text-white' : 'bg-white/5 text-[#a9b6c6] hover:bg-white/10 hover:text-white'}`}>#{word.word}</button>)}</div>
          {activeHotWord && <div className="mt-3 rounded-md border border-white/10 bg-[#151b24] p-3 text-[11px] leading-5 text-[#a9b6c6]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-white">#{activeHotWord.word}</span>
              <span className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-[#9eb3ff]">{activeHotWord.sourceType}</span>
            </div>
            <div className="mt-1 text-[#738094]">{activeHotWord.platform} · 观察于 {activeHotWord.observedAt}{activeHotWord.rank ? ` · 第 ${activeHotWord.rank} 位` : ''}{activeHotWord.heat ? ` · ${activeHotWord.heat}` : ''}</div>
            <p className="mt-2 text-[#cfd7e2]">依据：{activeHotWord.basis}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <a className="text-[#a1b9ff] hover:underline" href={activeHotWord.url} target="_blank" rel="noreferrer">查看出处 ↗</a>
              <button className="text-[#dbe5ff] hover:underline" onClick={() => useHotWord(activeHotWord)}>带入输入框 →</button>
              <button className="text-[#9eb3ff] hover:underline" onClick={() => onCreateHotWordTopic(activeHotWord)}>先建话题（暂无样本）→</button>
            </div>
          </div>}
        </div>
        <div className="rounded-[14px] border border-white/10 p-4 text-[11px] leading-5 text-[#738094]">推荐逻辑：先看内容是否已经验证，再看结构能否迁移。最终稿由你编辑，产品不保证成片相似度或播放表现。</div>
      </aside>
    </div>

    {submittedIntent && <div className="mt-8 rounded-[18px] border border-[#39475b] bg-[#19212d] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><div className="text-[12px] text-[#8ea5d4]">辅助路径 · {contentFormat} · 本地规则模拟</div><h2 className="mt-1 text-[18px] font-semibold">给你 3 个可继续打磨的切口</h2><p className="mt-1 text-[12px] text-[#95a0af]">输入：{submittedIntent}</p></div></div>
      <div className="space-y-2.5">{ideaCandidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {ideaCandidates.length === 0 && <p className="py-4 text-center text-[12px] text-[#9ca9b8]">这些切口都已处理。改一下描述，再生成新的方向。</p>}
      {noIdeaSource && <div className="mt-4 rounded-[12px] border border-[#5b4a2c] bg-[#2a2419] px-4 py-3 text-[12px] text-[#d8bd8d]">这些切口还没有匹配到素材库里的真实参考，请补充来源后再核查。</div>}
    </div>}

    <details className="mt-8 rounded-[14px] border border-white/10 bg-[#151b24] p-4">
      <summary className="cursor-pointer text-[13px] text-[#aeb9c7]">查看按素材评分的候选与处理记录 <span className="text-[#738094]">（{candidates.length} 条候选）</span></summary>
      <div className="mt-4 space-y-2.5">{candidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {candidates.length === 0 && blockedCandidates.length === 0 && <div className="rounded-[14px] border border-dashed border-white/15 p-6 text-center text-[#97a2b0]"><p>{clusterCount === 0 ? '还没有可评估的话题分组。' : '现有话题都已处理。'}</p><button className="mt-3 rounded-md border border-white/20 px-3 py-1.5 text-[12px] text-white" onClick={onGoTopics}>去建话题 →</button></div>}
      {blockedCandidates.length > 0 && <div className="mt-4 text-[12px] text-[#d8bd8d]">另有 {blockedCandidates.length} 条被账号策略过滤，不参与排序。</div>}
      {decisions.length > 0 && <ul className="mt-4 space-y-2 border-t border-white/10 pt-3">{decisions.map((decision) => <li key={decision.id} className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#9da9b7]"><span><span className={`${statusTone[decision.status]} mr-1`}>{statusText[decision.status]}</span><span className="text-[#cfd7e2]">{decision.title}</span><span className="mx-1 text-[#4f5c6d]">·</span>{decision.reason}</span><button className="text-[#a1b9ff] hover:underline" onClick={() => onRestore(decision.id)}>撤销</button></li>)}</ul>}
    </details>

    {picking && <TemplatePicker templates={templates} topic={candidateToTopic(picking)} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPicking(null)} onConfirm={() => { onAdopt(picking, selectedTemplate); setPicking(null); }} />}
    {pickingWork && <TemplatePicker templates={templates} topic={{ title: `参考：${pickingWork.title}` }} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPickingWork(null)} onConfirm={() => { onAdoptWork(pickingWork, selectedTemplate); setPickingWork(null); }} />}
  </section>;
}
