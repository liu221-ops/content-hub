import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  submittedIntent: string;
  contentFormat: ContentFormat;
  onIntentChange: (value: string) => void;
  onAdopt: (candidate: Candidate, templateId: TemplateId) => void;
  onAdoptWork: (work: WorkCard, templateId: TemplateId) => void;
  onOpenWork: (work: WorkCard) => void;
  onDecision: (candidate: Candidate, status: DecisionStatus, reason: string) => void;
  onRestore: (id: string) => void;
  onGoTopics: () => void;
  onCreateHotWordTopic: (word: HotWord) => void;
  light: boolean;
};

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

/** 演示热度映射成 1–5 级，阈值对齐现有 52–97 的分布 */
function heatLevel(heat: number): number {
  if (heat >= 95) return 5;
  if (heat >= 85) return 4;
  if (heat >= 75) return 3;
  if (heat >= 65) return 2;
  return 1;
}

function HeatFlames({ heat }: { heat: number }) {
  const level = heatLevel(heat);
  return (
    <span className="inline-flex items-center gap-[1px]" role="img" aria-label={`热度 ${level} 级`} title={`热度 ${level} 级`}>
      {Array.from({ length: level }, (_, index) => (
        <svg key={index} viewBox="0 0 24 24" className="h-3 w-3 text-orange-500" fill="currentColor" aria-hidden="true">
          <path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z" />
        </svg>
      ))}
    </span>
  );
}

const HOT_WORDS_PER_BATCH = 6;
const HOT_BATCH_COUNT = Math.max(1, Math.ceil(hotWordSeeds.length / HOT_WORDS_PER_BATCH));
/** 稳定哈希：同一组热词每次得到同一条演示预测，选择变化时结果随之变化 */
function hashText(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 用种子生成 7 天演示热度，模拟 AI 预测接口的返回结构 */
function seededSeries(seed: number): number[] {
  let state = seed || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  let value = 34 + next() * 28;
  return Array.from({ length: 7 }, (_, index) => {
    if (index > 0) value = Math.max(8, Math.min(96, value + (next() - 0.44) * 16));
    return Math.round(value);
  });
}

/** 7 天热度折线，选中的热词组合变化时实时重算 */
function TrendChart({ series, light }: { series: number[]; light: boolean }) {
  const width = 240;
  const height = 72;
  const pad = 6;
  const step = (width - pad * 2) / Math.max(1, series.length - 1);
  const points = series.map((value, index) => ({
    x: pad + index * step,
    y: height - pad - (Math.max(0, Math.min(100, value)) / 100) * (height - pad * 2),
  }));
  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const area = `M${pad},${height - pad} L${points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' L')} L${width - pad},${height - pad} Z`;
  const last = points[points.length - 1];
  const gridY = (value: number) => height - pad - (value / 100) * (height - pad * 2);
  return (
    <div className={light ? 'text-brand' : 'text-brand-soft'}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[72px] w-full" role="img" aria-label={`未来 7 天热度预测：${series.join('、')}`}>
        {[25, 50, 75].map((value) => <line key={value} x1={pad} x2={width - pad} y1={gridY(value)} y2={gridY(value)} stroke="currentColor" strokeWidth="0.5" opacity={light ? 0.14 : 0.18} />)}
        <path d={area} fill="currentColor" opacity={light ? 0.1 : 0.16} />
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last.x} cy={last.y} r="2.6" fill="currentColor" />
      </svg>
    </div>
  );
}

/** 从抖音链接里取作品 ID，用于请求原片封面 */
function douyinIdOf(url: string): string {
  return /\/video\/(\d{15,})/.exec(url)?.[1] ?? /[?&]modal_id=(\d{15,})/.exec(url)?.[1] ?? '';
}

const BASE_CARD_WIDTH = 220;
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 1.5;
const statusText: Record<DecisionStatus, string> = { shoot: '已采用', skip: '已跳过', off: '不符合' };
const statusTone: Record<DecisionStatus, string> = { shoot: 'text-[#7ce3b4]', skip: 'text-brand-soft', off: 'text-amber-200' };

export function Today({
  candidates,
  blockedCandidates,
  clusterCount,
  ideaCandidates,
  decisions,
  works,
  templates,
  submittedIntent,
  contentFormat,
  onIntentChange,
  onAdopt,
  onAdoptWork,
  onOpenWork,
  onDecision,
  onRestore,
  onGoTopics,
  onCreateHotWordTopic,
  light,
}: TodayProps) {
  const panelClass = light ? 'border-line bg-white' : 'border-white/10 bg-[#151b24]';
  const dividerClass = light ? 'border-line' : 'border-white/10';
  const bodyClass = light ? 'text-muted' : 'text-[#9eabba]';
  const faintClass = light ? 'text-muted' : 'text-[#738094]';
  const chipClass = light ? 'border-line bg-white text-muted hover:text-ink' : 'border-white/10 bg-white/5 text-[#9eabba] hover:text-white';
  const segmentClass = light ? 'border-line bg-white' : 'border-white/10 bg-white/5';
  const segmentActiveClass = light ? 'bg-brand/10 text-brand' : 'bg-brand/25 text-white';
  const segmentIdleClass = light ? 'text-muted hover:text-ink' : 'text-[#8998a9] hover:text-white';
  const linkClass = light ? 'text-brand hover:underline' : 'text-brand-soft hover:underline';
  const zoomButtonClass = light ? 'text-muted hover:bg-[#f2f4f7] hover:text-ink' : 'text-[#a9b6c6] hover:bg-white/10 hover:text-white';
  const zoomValueClass = light ? 'text-ink hover:bg-[#f2f4f7]' : 'text-[#c3ccd8] hover:bg-white/10 hover:text-white';
  const thClass = `sticky top-0 z-10 px-3 py-2 text-left font-medium ${light ? 'bg-[#f2f4f7] text-muted' : 'bg-[#1c2430] text-[#8e9aab]'}`;
  const thRightClass = `sticky top-0 z-10 px-3 py-2 text-right font-medium ${light ? 'bg-[#f2f4f7] text-muted' : 'bg-[#1c2430] text-[#8e9aab]'}`;
  const rowClass = light ? 'border-line hover:bg-gray-50' : 'border-white/5 hover:bg-white/5';
  const cellMutedClass = light ? 'text-muted' : 'text-[#8e9aab]';
  const cellStrongClass = light ? 'text-ink' : 'text-[#d5deec]';
  const cellTitleClass = light ? 'text-ink' : 'text-[#e8edf4]';
  const [picking, setPicking] = useState<Candidate | null>(null);
  const [pickingWork, setPickingWork] = useState<WorkCard | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('single_feature_test');
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部');
  const [timeRange, setTimeRange] = useState<(typeof timeRanges)[number]>('全部');
  const [breakdown, setBreakdown] = useState<{ workId: string; left: number; top: number } | null>(null);
  const breakdownTimer = useRef<number | null>(null);
  const breakdownOpenTimer = useRef<number | null>(null);
  const [activeHotWordIds, setActiveHotWordIds] = useState<string[]>(() => hotWordSeeds.slice(0, 2).map((word) => word.id));
  const [previewHotWordId, setPreviewHotWordId] = useState<string | null>(null);
  const [hotBatch, setHotBatch] = useState(0);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [coversLoading, setCoversLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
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
    if (!breakdown) return;
    const close = () => setBreakdown(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [breakdown]);

  useEffect(() => () => {
    if (breakdownTimer.current) window.clearTimeout(breakdownTimer.current);
    if (breakdownOpenTimer.current) window.clearTimeout(breakdownOpenTimer.current);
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

  const heroWorks = useMemo(
    () => works.filter((work) => !work.demo && (workCovers[work.id] || covers[douyinIdOf(work.url)])),
    [works, covers],
  );
  const HERO_TILES = 4;
  const heroGroups = useMemo(() => {
    if (!heroWorks.length) return [];
    return Array.from({ length: Math.ceil(heroWorks.length / HERO_TILES) }, (_, groupIndex) =>
      Array.from({ length: HERO_TILES }, (_, tileIndex) => heroWorks[(groupIndex * HERO_TILES + tileIndex) % heroWorks.length]),
    );
  }, [heroWorks]);
  const heroCover = (work: WorkCard) => workCovers[work.id] ?? covers[douyinIdOf(work.url)] ?? '';

  useEffect(() => {
    if (heroGroups.length < 2 || heroPaused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setHeroIndex((current) => (current + 1) % heroGroups.length), 5000);
    return () => window.clearInterval(timer);
  }, [heroGroups.length, heroPaused]);

  useEffect(() => {
    if (heroGroups.length > 0 && heroIndex >= heroGroups.length) setHeroIndex(0);
  }, [heroGroups.length, heroIndex]);

  const cardWidth = Math.round(BASE_CARD_WIDTH * zoom);
  const cardScale = cardWidth / BASE_CARD_WIDTH;
  // 固定展示两行卡片，剩余内容在池内滚动；高度随缩放同步变化
  const poolHeight = (Math.round((cardWidth * 9) / 16) + 80) * 2 + 48;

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
  const breakdownWork = breakdown ? works.find((work) => work.id === breakdown.workId) ?? null : null;

  function pick(candidate: Candidate) {
    setPicking(candidate);
    setSelectedTemplate(candidate.suggestedTemplate);
  }

  function pickWork(work: WorkCard) {
    if (!work.templateId) return;
    setPickingWork(work);
    setSelectedTemplate(work.templateId);
  }

  function openBreakdown(work: WorkCard, trigger: HTMLElement) {
    cancelBreakdownClose();
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(380, vw - 24);
    const height = 236;
    const gap = 8;
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
    const clampLeft = (value: number) => clamp(value, 12, vw - width - 12);
    const clampTop = (value: number) => clamp(value, 12, vh - height - 12);
    const rawCenteredLeft = rect.left + rect.width / 2 - width / 2;
    const centeredLeft = rawCenteredLeft < 12 || rawCenteredLeft + width > vw - 12 ? clampLeft(rect.left) : rawCenteredLeft;
    const centeredTop = clampTop(rect.top + rect.height / 2 - height / 2);
    const below = rect.bottom + gap;
    const above = rect.top - gap - height;
    let left = centeredLeft;
    let top = below;
    // 优先下方，其次上方，上下都放不下再尝试右侧/左侧
    if (below + height > vh - 12) {
      if (above >= 12) {
        top = above;
      } else if (rect.right + gap + width <= vw - 12) {
        left = rect.right + gap;
        top = centeredTop;
      } else if (rect.left - gap - width >= 12) {
        left = rect.left - gap - width;
        top = centeredTop;
      } else {
        top = clampTop(below);
      }
    }
    setBreakdown({ workId: work.id, left: clampLeft(left), top: clampTop(top) });
  }

  function scheduleBreakdownOpen(work: WorkCard, trigger: HTMLElement) {
    cancelBreakdownClose();
    if (breakdownOpenTimer.current) window.clearTimeout(breakdownOpenTimer.current);
    breakdownOpenTimer.current = window.setTimeout(() => {
      openBreakdown(work, trigger);
      breakdownOpenTimer.current = null;
    }, 200);
  }

  function cancelBreakdownOpen() {
    if (!breakdownOpenTimer.current) return;
    window.clearTimeout(breakdownOpenTimer.current);
    breakdownOpenTimer.current = null;
  }

  function scheduleBreakdownClose() {
    if (breakdownTimer.current) window.clearTimeout(breakdownTimer.current);
    breakdownTimer.current = window.setTimeout(() => { setBreakdown(null); breakdownTimer.current = null; }, 160);
  }

  function cancelBreakdownClose() {
    if (!breakdownTimer.current) return;
    window.clearTimeout(breakdownTimer.current);
    breakdownTimer.current = null;
  }

  function changeZoom(step: number) {
    setZoom((current) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((current + step) * 100) / 100)));
  }

  const noIdeaSource = ideaCandidates.length > 0 && ideaCandidates.every((candidate) => candidate.sources.length === 0);
  const visibleHotWords = useMemo(() => {
    const start = (hotBatch * HOT_WORDS_PER_BATCH) % hotWordSeeds.length;
    return Array.from({ length: Math.min(HOT_WORDS_PER_BATCH, hotWordSeeds.length) }, (_, index) => hotWordSeeds[(start + index) % hotWordSeeds.length]);
  }, [hotBatch]);
  const activeHotWords = useMemo(
    () => activeHotWordIds
      .map((id) => hotWordSeeds.find((word) => word.id === id))
      .filter((word): word is HotWord => Boolean(word)),
    [activeHotWordIds],
  );
  // 趋势和推荐指数按已选热词组合计算
  const prediction = useMemo(() => {
    if (activeHotWords.length === 0) return null;
    const seed = hashText(activeHotWords.map((word) => word.id).sort().join('|'));
    const series = seededSeries(seed);
    const change = series[series.length - 1] - series[0];
    const score = Math.max(38, Math.min(96, Math.round(58 + (seed % 36) + change * 0.35)));
    return {
      series,
      change,
      score,
      label: score >= 85 ? '强烈推荐' : score >= 72 ? '值得关注' : score >= 60 ? '可以观察' : '建议暂缓',
    };
  }, [activeHotWords]);

  function toggleHotWord(id: string) {
    setActiveHotWordIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function refreshHotWords() {
    const nextBatch = (hotBatch + 1) % HOT_BATCH_COUNT;
    const start = (nextBatch * HOT_WORDS_PER_BATCH) % hotWordSeeds.length;
    setHotBatch(nextBatch);
    setActiveHotWordIds([hotWordSeeds[start], hotWordSeeds[(start + 1) % hotWordSeeds.length]].filter(Boolean).map((word) => word.id));
    setPreviewHotWordId(null);
  }

  function useHotWord(word: HotWord) {
    onIntentChange(`我想做一条关于${word.word}的口播视频`);
  }

  return <section className="mx-auto max-w-[1680px]">
    <div
      className={`relative mb-3 overflow-hidden rounded-[18px] ${light ? 'bg-[#f2f4f7]' : 'bg-[#151b24]'} lg:-mt-[53px]`}
      onMouseEnter={() => setHeroPaused(true)}
      onMouseLeave={() => setHeroPaused(false)}
    >
      {heroGroups.length > 0 && (
        <div className="absolute inset-0">
          {heroGroups.map((group, groupIndex) => (
            <div
              key={groupIndex}
              className={`absolute inset-0 grid grid-cols-2 transition-opacity duration-1000 sm:grid-cols-4 ${groupIndex === heroIndex ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
              aria-hidden={groupIndex !== heroIndex}
            >
              {group.map((work, tileIndex) => (
                <button
                  key={`${groupIndex}-${tileIndex}-${work.id}`}
                  type="button"
                  tabIndex={groupIndex === heroIndex ? 0 : -1}
                  onClick={() => onOpenWork(work)}
                  aria-label={`在作品卡库查看《${work.title}》对应作品`}
                  className="group relative h-full w-full overflow-hidden"
                >
                  <img src={heroCover(work)} alt="" draggable={false} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6 text-left text-[10px] leading-4 text-white/85 opacity-0 transition group-hover:opacity-100">{work.account}《{work.title}》</span>
                </button>
              ))}
              <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${light ? 'from-white via-white/55 to-transparent' : 'from-[#10141b] via-[#10141b]/60 to-transparent'}`} />
              <div className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${light ? 'from-white/95 via-white/45 to-transparent' : 'from-[#10141b]/95 via-[#10141b]/45 to-transparent'}`} />
            </div>
          ))}
        </div>
      )}

      <div className={`pointer-events-none absolute inset-x-0 top-0 z-[5] h-12 bg-gradient-to-b ${light ? 'from-white via-white/55 to-transparent' : 'from-[#10141b] via-[#10141b]/55 to-transparent'}`} />

      <div className="pointer-events-none relative z-10 flex min-h-[108px] flex-wrap items-end justify-between gap-3 px-5 pb-8 pt-4 sm:min-h-[118px] sm:px-7 sm:pb-9 sm:pt-5 lg:min-h-[171px]">
        <div>
          <h1 className={`text-[24px] font-semibold tracking-tight sm:text-[28px] ${light ? 'text-ink' : ''}`}>今天，从哪条爆款开始？</h1>
        </div>
        <span className={`rounded-full border px-3 py-1 text-[11px] backdrop-blur ${light ? 'border-line bg-white/80 text-ink' : 'border-white/10 bg-black/30 text-[#c3ccd8]'}`}>爆款参考 {works.length} 条：{works.filter((work) => !work.demo).length} 条真实拆解 + {works.filter((work) => work.demo).length} 条演示样本</span>
      </div>

      {heroGroups.length > 0 && (
        <>
          <div className="pointer-events-none absolute bottom-4 left-5 z-30 flex max-w-[75%] items-center gap-2 sm:left-7">
            <span className="pointer-events-auto flex items-center gap-1.5">
              {heroGroups.map((_, groupIndex) => (
                <button
                  key={groupIndex}
                  type="button"
                  onClick={() => setHeroIndex(groupIndex)}
                  aria-label={`切换到第 ${groupIndex + 1} 组封面`}
                  aria-pressed={groupIndex === heroIndex}
                  className={`h-1.5 rounded-full transition-all ${groupIndex === heroIndex ? (light ? 'w-6 bg-brand' : 'w-6 bg-white') : (light ? 'w-1.5 bg-black/20 hover:bg-black/40' : 'w-1.5 bg-white/40 hover:bg-white/70')}`}
                />
              ))}
            </span>
            <span className={`truncate text-[11px] ${light ? 'text-muted' : 'text-white/55'}`}>点击任意封面 · 查看对应作品</span>
          </div>
          <span className={`pointer-events-none absolute bottom-4 right-5 z-30 hidden text-[11px] sm:inline ${light ? 'text-muted' : 'text-white/55'}`}>自动轮播 · 悬停暂停</span>
        </>
      )}
    </div>

    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_268px]">
      <div className="min-w-0">
        <div className={`overflow-hidden rounded-[16px] border ${panelClass}`}>
          <div className={`flex flex-wrap items-center justify-between gap-2 border-b ${dividerClass} px-4 py-2.5`}>
            <div className="flex flex-wrap gap-1.5">{filters.map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-3 py-1 text-[12px] ${filter === item ? (light ? 'border-brand bg-brand/10 text-brand' : 'border-brand bg-brand/20 text-white') : chipClass}`}>{item}</button>)}</div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`text-[11px] ${faintClass}`}>按演示热度 · {visibleWorks.length} 条{coversLoading ? ' · 封面同步中…' : ''}</span>
              <div className={`flex rounded-full border ${segmentClass} p-0.5 text-[11px]`}>
                {timeRanges.map((item) => <button key={item} type="button" aria-pressed={timeRange === item} onClick={() => setTimeRange(item)} className={`rounded-full px-2.5 py-1 ${timeRange === item ? segmentActiveClass : segmentIdleClass}`}>{item}</button>)}
              </div>
              <div className={`flex rounded-full border ${segmentClass} p-0.5 text-[11px]`}>
                <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${view === 'grid' ? segmentActiveClass : segmentIdleClass}`}><span aria-hidden="true">▦</span>网格</button>
                <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${view === 'list' ? segmentActiveClass : segmentIdleClass}`}><span aria-hidden="true">☰</span>列表</button>
              </div>
              {view === 'grid' && <div className={`flex items-center gap-0.5 rounded-full border ${segmentClass} p-0.5`}>
                <button type="button" aria-label="缩小卡片" title="缩小卡片" onClick={() => changeZoom(-0.1)} disabled={zoom <= MIN_ZOOM} className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] leading-none disabled:cursor-not-allowed disabled:opacity-30 ${zoomButtonClass}`}>−</button>
                <button type="button" onClick={() => setZoom(1)} title="恢复默认大小" className={`num h-6 w-11 rounded-full text-[11px] ${zoomValueClass}`}>{Math.round(zoom * 100)}%</button>
                <button type="button" aria-label="放大卡片" title="放大卡片" onClick={() => changeZoom(0.1)} disabled={zoom >= MAX_ZOOM} className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] leading-none disabled:cursor-not-allowed disabled:opacity-30 ${zoomButtonClass}`}>+</button>
              </div>}
            </div>
          </div>

          <div ref={poolRef} className="pool-scroll overflow-y-auto overscroll-contain p-4" style={{ height: `${poolHeight}px` }}>
            {visibleWorks.length === 0 ? <div className={`rounded-[14px] border border-dashed p-10 text-center text-[12px] ${light ? 'border-line text-muted' : 'border-white/15 text-[#97a2b0]'}`}>这个分类暂时没有作品，切换分类看看。</div> : view === 'grid' ? (
              <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(0, ${cardWidth}px))`, justifyContent: 'start' }}>
                {visibleWorks.map((work) => {
                  const meta = workShowcase[work.id] ?? { likes: '—', comments: '—', publishedAt: '—', heat: 60, coverText: work.motif, color: '#354052' };
                  const cover = work.demo ? '' : workCovers[work.id] ?? covers[douyinIdOf(work.url)];
                  return <article key={work.id} className={`group overflow-hidden rounded-[14px] border transition hover:shadow-lg ${light ? 'border-line bg-white hover:border-brand/40' : 'border-white/10 bg-[#181e27] hover:border-brand/40'}`}>
                    <div className="relative aspect-[16/9] w-full" style={{ backgroundColor: meta.color }}>
                      {cover && <img src={cover} alt={`${work.title}视频封面`} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />}
                      <a className="absolute inset-0 z-10" href={work.url} target="_blank" rel="noreferrer" aria-label={work.demo ? `在抖音搜索${work.title}` : `打开抖音原片：${work.title}`} title={work.demo ? '演示样本，打开抖音搜索' : '打开抖音原片'} />
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2.5">
                        <span className="min-w-0 truncate rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90 backdrop-blur">抖音 · {work.demo ? '演示样本' : '原片'} · {work.motif}</span>
                        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#ffffff] px-1.5 py-0.5 text-[10px] font-semibold text-[#111] shadow-sm ring-1 ring-black/10">
                          <HeatFlames heat={meta.heat} />
                          <span className="num font-bold">{meta.heat}</span>
                        </span>
                      </div>
                      <span className="pointer-events-none absolute bottom-2 right-2 z-20 whitespace-nowrap rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white transition-opacity group-hover:opacity-0">{work.durationS}s</span>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <button type="button" className="pointer-events-auto rounded bg-white/90 px-2 py-1 text-[10px] font-medium text-[#111] hover:bg-[#f2f4f7]" onMouseEnter={(event) => scheduleBreakdownOpen(work, event.currentTarget)} onMouseLeave={() => { cancelBreakdownOpen(); scheduleBreakdownClose(); }} onFocus={(event) => openBreakdown(work, event.currentTarget)} onBlur={scheduleBreakdownClose} onClick={(event) => openBreakdown(work, event.currentTarget)}>看拆解</button>
                        <button type="button" className="pointer-events-auto rounded bg-brand px-2 py-1 text-[10px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40" disabled={!work.templateId} title={!work.templateId ? '该作品结构暂不建议复用' : undefined} onClick={() => pickWork(work)}>用这个结构</button>
                      </div>
                    </div>
                    <div className="p-2.5">
                      <a href={work.url} target="_blank" rel="noreferrer" className={`line-clamp-2 font-medium leading-5 ${light ? 'text-ink hover:text-brand' : 'text-white hover:text-brand-soft'}`} style={{ fontSize: `${Math.round(12 * cardScale)}px` }}>{work.title}</a>
                      <div className={`mt-1 flex flex-wrap items-center gap-x-1 text-[10px] ${light ? 'text-muted' : 'text-white/45'}`}><span>{work.account}</span><span>·</span><span>{work.followers} 粉丝</span><span>·</span><span>赞 {metricText(meta.likes)}</span><span>·</span><span>{metricText(meta.publishedAt)}</span>{!meta.likes?.trim() && <span className={`rounded border px-1 text-[9px] ${light ? 'border-amber-300/60 text-amber-700' : 'border-amber-300/40 text-amber-200'}`}>指标待回填</span>}</div>
                    </div>
                  </article>;
                })}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-[12px]">
                  <thead className={light ? 'text-left text-muted' : 'text-left text-[#8e9aab]'}>
                    <tr>
                      <th className={thClass}>热度</th>
                      <th className={thClass}>账号</th>
                      <th className={thClass}>标题</th>
                      <th className={thClass}>时长</th>
                      <th className={thClass}>切镜/分</th>
                      <th className={thClass}>钩子</th>
                      <th className={thClass}>母题 · 层级</th>
                      <th className={thClass}>商单</th>
                      <th className={thRightClass}>可迁移</th>
                      <th className={thRightClass}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleWorks.map((work) => {
                      const meta = workShowcase[work.id] ?? { likes: '—', comments: '—', publishedAt: '—', heat: 60, coverText: work.motif, color: '#354052' };
                      return <tr key={work.id} className={`border-b last:border-0 ${rowClass}`}>
                        <td className={`px-3 py-2 font-medium ${light ? 'text-ink' : 'text-white'}`}>
                          <span className="flex items-center gap-1.5">
                            <HeatFlames heat={meta.heat} />
                            <span className="num font-semibold">{meta.heat}</span>
                          </span>
                          <span className={`mt-0.5 block pl-0.5 text-[10px] ${cellMutedClass}`}>赞 {metricText(meta.likes)}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2"><span className={cellStrongClass}>{work.account}</span><span className={`ml-1.5 text-[10px] ${faintClass}`}>{work.followers}</span></td>
                        <td className={`px-3 py-2 ${cellTitleClass}`}><a href={work.url} target="_blank" rel="noreferrer" className={`${light ? 'hover:text-brand' : 'hover:text-brand-soft'} hover:underline`} onClick={(event) => event.stopPropagation()}>{work.title} <span className={faintClass}>↗</span></a>{work.demo && <span className={`ml-1.5 rounded border px-1 py-0.5 text-[10px] ${light ? 'border-line text-muted' : 'border-white/15 text-[#8e9aab]'}`}>演示</span>}{work.zeroShot && <span className={`ml-1.5 rounded border px-1 py-0.5 text-[10px] ${light ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-emerald-300/20 bg-emerald-300/10 text-[#91d9b6]'}`}>零拍摄</span>}{!meta.likes?.trim() && <span className={`ml-1.5 rounded border px-1 py-0.5 text-[10px] ${light ? 'border-amber-200 text-amber-700' : 'border-amber-300/30 text-amber-200'}`}>指标待回填</span>}</td>
                        <td className={`num whitespace-nowrap px-3 py-2 ${cellMutedClass}`}>{work.durationS}s</td>
                        <td className={`num whitespace-nowrap px-3 py-2 ${cellMutedClass}`}>{work.cutsPerMin}</td>
                        <td className={`whitespace-nowrap px-3 py-2 ${cellMutedClass}`}>{work.hookType}</td>
                        <td className={`whitespace-nowrap px-3 py-2 ${cellMutedClass}`}>{work.motif} · {work.layer}</td>
                        <td className={`whitespace-nowrap px-3 py-2 ${cellMutedClass}`}>{work.sponsored === 'no' ? '否' : work.sponsored === 'yes' ? `是 · ${work.sponsor ?? '品牌'}` : '存疑'}</td>
                        <td className={`num px-3 py-2 text-right font-semibold ${work.transferability >= 4 ? (light ? 'text-emerald-700' : 'text-[#7ce3b4]') : cellMutedClass}`}>{work.transferability}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right"><button className={linkClass} onMouseEnter={(event) => scheduleBreakdownOpen(work, event.currentTarget)} onMouseLeave={() => { cancelBreakdownOpen(); scheduleBreakdownClose(); }} onFocus={(event) => openBreakdown(work, event.currentTarget)} onBlur={scheduleBreakdownClose} onClick={(event) => openBreakdown(work, event.currentTarget)}>看拆解</button><button className={`ml-3 ${linkClass} disabled:cursor-not-allowed ${light ? 'disabled:text-muted' : 'disabled:text-[#5b6676]'}`} disabled={!work.templateId} title={!work.templateId ? '该作品结构暂不建议复用' : undefined} onClick={() => pickWork(work)}>用结构</button></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-2 border-t ${dividerClass} px-4 py-2 text-[10px] ${faintClass}`}>
            <span>{view === 'grid' ? '点卡片打开抖音原片 · 悬停可看拆解/用结构 · Ctrl / ⌘ + 滚轮缩放' : '点标题打开抖音原片 · 可纵向对比时长、切镜、钩子与可迁移性'}</span>
            <span className="num">{view === 'grid' ? `缩放范围 ${Math.round(MIN_ZOOM * 100)}%–${Math.round(MAX_ZOOM * 100)}% · 封面为抖音原片封面` : '演示样本跳转抖音搜索'}</span>
          </div>
        </div>
      </div>

      <aside className="flex min-h-0 flex-col gap-4">
        <div className={`rounded-[14px] border p-4 ${light ? 'border-line bg-white' : 'border-white/10 bg-[#181e27]'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className={`text-[12px] font-medium ${light ? 'text-ink' : 'text-[#d5deec]'}`}>热词辅助</div>
            <button type="button" onClick={refreshHotWords} title="换一批演示热词" className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${chipClass}`}>↻ 刷新一批</button>
          </div>
          <p className={`mt-1 text-[11px] ${faintClass}`}>可多选，点词查看出处与观察时间 · 第 {hotBatch + 1}/{HOT_BATCH_COUNT} 批。</p>
          <div className="mt-3 flex flex-wrap gap-2">{visibleHotWords.map((word) => {
            const active = activeHotWordIds.includes(word.id);
            const preview = previewHotWordId === word.id;
            return <span
              key={word.id}
              className="relative inline-flex"
              onMouseEnter={() => setPreviewHotWordId(word.id)}
              onMouseLeave={() => setPreviewHotWordId((current) => current === word.id ? null : current)}
              onFocus={() => setPreviewHotWordId(word.id)}
              onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPreviewHotWordId((current) => current === word.id ? null : current); }}
            >
              <button onClick={() => toggleHotWord(word.id)} aria-pressed={active} className={`rounded-full px-2.5 py-1 text-[11px] ${active ? (light ? 'bg-brand/10 text-brand' : 'bg-brand/25 text-white') : light ? 'bg-[#f2f4f7] text-muted hover:bg-gray-200 hover:text-ink' : 'bg-white/5 text-[#a9b6c6] hover:bg-white/10 hover:text-white'}`}>#{word.word}</button>
              {preview && <div className="absolute right-0 top-full z-30 w-[252px] pt-1.5">
                <div className={`rounded-md border p-3 text-left text-[11px] leading-5 shadow-xl ${light ? 'border-line bg-white text-muted' : 'border-white/15 bg-[#1b232e] text-[#a9b6c6]'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`text-[12px] font-medium ${light ? 'text-ink' : 'text-white'}`}>#{word.word}</span>
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] ${light ? 'border-line text-brand' : 'border-white/15 text-brand-soft'}`}>{word.sourceType}</span>
                  </div>
                  <div className={`mt-0.5 ${faintClass}`}>{word.platform} · 观察于 {word.observedAt}{word.rank ? ` · 第 ${word.rank} 位` : ''}</div>
                  {word.heat && <div className={`mt-0.5 text-[11px] ${light ? 'text-ink' : 'text-white'}`}>热度 <b className="num font-semibold">{word.heat}</b></div>}
                  <p className={`mt-1 line-clamp-3 ${light ? 'text-ink' : 'text-[#cfd7e2]'}`}>依据：{word.basis}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a className={linkClass} href={word.url} target="_blank" rel="noreferrer">出处 ↗</a>
                    <button className={linkClass} onClick={() => useHotWord(word)}>带入输入框 →</button>
                    <button className={linkClass} onClick={() => onCreateHotWordTopic(word)}>建话题 →</button>
                  </div>
                </div>
              </div>}
            </span>;
          })}</div>
          {activeHotWordIds.length > 0 && <div className={`mt-2 flex items-center justify-between gap-2 text-[10px] ${faintClass}`}>
            <span>已选 {activeHotWordIds.length} 个{activeHotWordIds.length > 1 ? ' · 按组合计算' : ''}</span>
            <button className={linkClass} onClick={() => setActiveHotWordIds([])}>清空</button>
          </div>}
        </div>

        <div className={`rounded-[14px] border p-3 ${light ? 'border-line bg-white' : 'border-white/10 bg-[#181e27]'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-medium ${light ? 'text-ink' : 'text-[#d5deec]'}`}>趋势与推荐</span>
            <span className={`rounded-full border px-1.5 py-0.5 text-[9px] ${light ? 'border-line text-muted' : 'border-white/15 text-[#8e9aab]'}`}>AI 预测 · 占位</span>
          </div>
          {prediction ? <>
            <div className="mt-2 flex items-baseline justify-between text-[11px]">
              <span className={faintClass}>未来 7 天热度</span>
              <span className={`num font-medium ${prediction.change >= 0 ? (light ? 'text-emerald-600' : 'text-[#7ce3b4]') : 'text-rose-500'}`}>{prediction.change >= 0 ? '+' : ''}{prediction.change}%</span>
            </div>
            <TrendChart series={prediction.series} light={light} />
            <div className={`flex justify-between text-[10px] ${faintClass}`}><span>今天</span><span>第 4 天</span><span>第 7 天</span></div>
            <div className={`mt-3 border-t pt-2 ${dividerClass}`}>
              <div className="flex items-end justify-between">
                <span className={`text-[11px] ${faintClass}`}>推荐指数</span>
                <span className="num"><span className={`text-[18px] font-semibold ${light ? 'text-ink' : 'text-white'}`}>{prediction.score}</span><span className={`text-[10px] ${faintClass}`}>/100</span></span>
              </div>
              <div className={`mt-1.5 h-1.5 overflow-hidden rounded-full ${light ? 'bg-gray-100' : 'bg-white/10'}`}>
                <div className={`h-full rounded-full ${prediction.score >= 72 ? 'bg-brand' : 'bg-orange-400'}`} style={{ width: `${prediction.score}%` }} />
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
                <span className={`font-medium ${light ? 'text-brand' : 'text-brand-soft'}`}>{prediction.label}</span>
                <span className={faintClass}>基于已选 {activeHotWords.length} 个热词</span>
              </div>
            </div>
          </> : <p className={`mt-2 rounded-md border border-dashed px-2.5 py-3 text-[11px] leading-5 ${light ? 'border-line text-muted' : 'border-white/10 text-[#738094]'}`}>勾选上方热词后，这里会实时生成 7 天热度曲线与推荐指数。</p>}
        </div>

        <p className={`mt-auto pt-4 text-[11px] leading-5 ${light ? 'text-muted' : 'text-[#738094]'}`}>推荐逻辑：先看内容是否已经验证，再看结构能否迁移。最终稿由你编辑。</p>
      </aside>
    </div>

    {submittedIntent && <div className={`mt-8 rounded-[18px] border p-4 sm:p-5 ${light ? 'border-line bg-white' : 'border-[#39475b] bg-[#19212d]'}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><div className={`text-[12px] ${light ? 'text-brand' : 'text-brand-soft'}`}>辅助路径 · {contentFormat} · 本地规则模拟</div><h2 className={`mt-1 text-[18px] font-semibold ${light ? 'text-ink' : ''}`}>给你 3 个可继续打磨的切口</h2><p className={`mt-1 text-[12px] ${light ? 'text-muted' : 'text-[#95a0af]'}`}>输入：{submittedIntent}</p></div></div>
      <div className="grid gap-2.5 md:grid-cols-2">{ideaCandidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} light={light} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {ideaCandidates.length === 0 && <p className={`py-4 text-center text-[12px] ${light ? 'text-muted' : 'text-[#9ca9b8]'}`}>这些切口都已处理。改一下描述，再生成新的方向。</p>}
      {noIdeaSource && <div className={`mt-4 rounded-[12px] border px-4 py-3 text-[12px] ${light ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-[#5b4a2c] bg-[#2a2419] text-[#d8bd8d]'}`}>这些切口还没有匹配到素材库里的真实参考，请补充来源后再核查。</div>}
    </div>}

    <details className={`mt-8 rounded-[14px] border p-4 ${light ? 'border-line bg-white' : 'border-white/10 bg-[#151b24]'}`}>
      <summary className={`cursor-pointer text-[13px] ${light ? 'text-ink' : 'text-[#aeb9c7]'}`}>查看按素材评分的候选与处理记录 <span className={faintClass}>（{candidates.length} 条候选）</span></summary>
      <p className={`mt-2 text-[11px] leading-5 ${faintClass}`}>候选来自素材库话题，按热度、时效、适配度打分；素材或话题变化时实时重算，不会每天自动新增。新候选只会在热词建话题或素材归类后出现。可用评分因子不足 2 条时显示「待评估」，不按 0 分计算。</p>
      <div className="mt-3 grid gap-2.5 md:grid-cols-2">{candidates.map((candidate) => {
        const decision = decisions.find((item) => item.clusterId === candidate.clusterId);
        return <CandidateCard key={candidate.clusterId} candidate={candidate} light={light} decision={decision ? { id: decision.id, status: decision.status, reason: decision.reason } : undefined} onRestore={onRestore} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />;
      })}</div>
      {candidates.length === 0 && blockedCandidates.length === 0 && <div className={`rounded-[14px] border border-dashed p-6 text-center ${light ? 'border-line text-muted' : 'border-white/15 text-[#97a2b0]'}`}><p>{clusterCount === 0 ? '还没有可评估的话题分组。' : '现有话题都已处理。'}</p><button className={`mt-3 rounded-md border px-3 py-1.5 text-[12px] ${light ? 'border-line text-ink hover:bg-gray-50' : 'border-white/20 text-white'}`} onClick={onGoTopics}>去建话题 →</button></div>}
      {blockedCandidates.length > 0 && <div className={`mt-4 text-[12px] ${light ? 'text-amber-700' : 'text-[#d8bd8d]'}`}>另有 {blockedCandidates.length} 条被账号策略过滤，不参与排序。</div>}
      {decisions.length > 0 && <ul className={`mt-4 space-y-2 border-t pt-3 ${dividerClass}`}>{decisions.map((decision) => <li key={decision.id} className={`flex flex-wrap items-center justify-between gap-2 text-[12px] ${light ? 'text-muted' : 'text-[#9da9b7]'}`}><span><span className={`${statusTone[decision.status]} mr-1`}>{statusText[decision.status]}</span><span className={light ? 'text-ink' : 'text-[#cfd7e2]'}>{decision.title}</span><span className={`mx-1 ${light ? 'text-muted' : 'text-[#4f5c6d]'}`}>·</span>{decision.reason}</span><button className={linkClass} onClick={() => onRestore(decision.id)}>撤销</button></li>)}</ul>}
    </details>

    {breakdown && breakdownWork && createPortal(
      <div
        role="dialog"
        aria-label={`作品拆解：${breakdownWork.title}`}
        onMouseEnter={cancelBreakdownClose}
        onMouseLeave={scheduleBreakdownClose}
        className={`fixed z-[60] w-[380px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[14px] border p-4 shadow-2xl ${light ? 'border-line bg-white' : 'border-white/15 bg-[#1b232e]'}`}
        style={{ left: breakdown.left, top: breakdown.top, maxHeight: `calc(100vh - ${breakdown.top + 12}px)` }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className={`text-[10px] ${light ? 'text-brand' : 'text-brand-soft'}`}>作品拆解 · {breakdownWork.account}</div>
            <h3 className={`mt-0.5 text-[14px] font-semibold leading-5 ${light ? 'text-ink' : 'text-white'}`}>{breakdownWork.title}</h3>
          </div>
          <button className={`shrink-0 text-[13px] ${light ? 'text-muted hover:text-ink' : 'text-[#8998a9] hover:text-white'}`} onClick={() => setBreakdown(null)} aria-label="关闭拆解">×</button>
        </div>
        <p className={`mt-2 line-clamp-3 text-[12px] leading-5 ${light ? 'text-ink' : 'text-[#c3ccd8]'}`}><span className={`font-medium ${light ? 'text-muted' : 'text-[#8998a9]'}`}>入选依据 · </span>{breakdownWork.summary}</p>
        <div className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] ${faintClass}`}>
          <span>数据观察 {TODAY}</span>
          <span>·</span>
          <span>赞 {metricText(workShowcase[breakdownWork.id]?.likes)}</span>
          <span>·</span>
          <span>评 {metricText(workShowcase[breakdownWork.id]?.comments)}</span>
          <span>·</span>
          <span>来源：抖音原片页</span>
        </div>
        <div className={`mt-2.5 grid grid-cols-2 gap-2 text-[11px] ${bodyClass}`}>
          <span>钩子<br /><b className={`font-medium ${light ? 'text-ink' : 'text-white'}`}>{breakdownWork.hookType}</b></span>
          <span>节奏<br /><b className={`font-medium ${light ? 'text-ink' : 'text-white'}`}>{breakdownWork.pacing} · {breakdownWork.cutsPerMin} 切镜/分</b></span>
          <span>中位镜头<br /><b className={`font-medium ${light ? 'text-ink' : 'text-white'}`}>{breakdownWork.medianShotS}s</b></span>
          <span>建议模板<br /><b className={`font-medium ${light ? 'text-ink' : 'text-white'}`}>{templates.find((item) => item.id === breakdownWork.templateId)?.name ?? '暂不复用'}</b></span>
        </div>
        <div className={`mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-[11px] ${dividerClass}`}>
          <a className={linkClass} href={breakdownWork.url} target="_blank" rel="noreferrer">{breakdownWork.demo ? '搜索相关视频 ↗' : '打开原片 ↗'}</a>
          {breakdownWork.templateId && <button className={linkClass} onClick={() => { setBreakdown(null); pickWork(breakdownWork); }}>选择模板开始写 →</button>}
        </div>
      </div>,
      document.body,
    )}

    {picking && <TemplatePicker templates={templates} topic={candidateToTopic(picking)} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPicking(null)} onConfirm={() => { onAdopt(picking, selectedTemplate); setPicking(null); }} />}
    {pickingWork && <TemplatePicker templates={templates} topic={{ title: `参考：${pickingWork.title}` }} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPickingWork(null)} onConfirm={() => { onAdoptWork(pickingWork, selectedTemplate); setPickingWork(null); }} />}
  </section>;
}
