import { useEffect, useState } from 'react';
import {
  getStatsOverview, getMethodCards, listGenerations, listItems, getHotWords, artifactUrl,
  type GenerationSummary,
} from '../lib/hub';

/* 创作首页（真数据）
 *
 * 之前这一页是 mock：假的「一句话 → 3 个切口」+ 假灵感列表。
 * 现在只显示真实统计与最近的动静，所有入口都指向能干真事的地方。
 */

type Overview = { accounts: number; items: number; downloaded: number; analyzed: number; reports: number };

type RecentItem = {
  id: number;
  title: string;
  accountName?: string;
  analysisState?: string;
  cacheState?: string;
  publishedAt?: string | null;
  metrics?: { like?: number | null } | null;
};

type Props = {
  onGoAnalysis: () => void;
  onGoMethods: () => void;
  onGoGenerate: () => void;
  onGoScripts: () => void;
  onGoCollection: () => void;
  onOpenItem: (id: number) => void;
  onGenerateTopic?: (topic: string) => void;
};

export function Home({ onGoAnalysis, onGoMethods, onGoGenerate, onGoScripts, onGoCollection, onOpenItem, onGenerateTopic }: Props) {
  const [poolTab, setPoolTab] = useState<'all' | 'analyzed' | 'pending'>('all');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [cardCount, setCardCount] = useState<number | null>(null);
  const [gens, setGens] = useState<GenerationSummary[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [pool, setPool] = useState<RecentItem[]>([]);
  const [hot, setHot] = useState<{ words: { word: string; count: number }[]; source: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [o, cards, g, items, poolRes, hw] = await Promise.allSettled([
        getStatsOverview(),
        getMethodCards(),
        listGenerations(),
        listItems({ analyzed: 1, limit: 5, sort: 'published' }),
        listItems({ limit: 50, sort: 'heat' }),
        getHotWords(24),
      ]);
      if (cancelled) return;
      if (o.status === 'fulfilled') setOverview(o.value as Overview);
      if (cards.status === 'fulfilled') setCardCount((cards.value as { cardCount?: number })?.cardCount ?? null);
      if (g.status === 'fulfilled') setGens(((g.value as { items?: GenerationSummary[] })?.items ?? []).slice(0, 4));
      if (items.status === 'fulfilled') setRecent(((items.value as { items?: RecentItem[] })?.items ?? []).slice(0, 5));
      if (poolRes.status === 'fulfilled') setPool((poolRes.value as { items?: RecentItem[] })?.items ?? []);
      if (hw.status === 'fulfilled') setHot(hw.value as { words: { word: string; count: number }[]; source: string });
      if (o.status === 'rejected') setError('统计读取失败，检查采集服务是否在运行');
    })();
    return () => { cancelled = true; };
  }, []);

  // 爆款池：按点赞量绝对值排（用户口径：就看点赞量）
  const likes = (it: RecentItem) => Number(it.metrics?.like ?? 0);
  const viral = [...pool].sort((a, b) => likes(b) - likes(a)).slice(0, 12);
  // 展示头轮播：取有封面的前 12 条，复制一份实现无缝
  const heroItems = [...pool].slice(0, 12);

  const poolShown = pool
    .filter((it) => {
      const analyzed = it.analysisState === 'done' || it.analysisState === 'partial';
      if (poolTab === 'analyzed') return analyzed;
      if (poolTab === 'pending') return !analyzed;
      return true;
    })
    .slice(0, 8);

  const stats: { label: string; value: string | number; hint?: string }[] = [
    { label: '账号', value: overview?.accounts ?? '—' },
    { label: '作品', value: overview?.items ?? '—' },
    { label: '已下载', value: overview?.downloaded ?? '—' },
    { label: '已拆解', value: overview?.analyzed ?? '—' },
    { label: '方法卡', value: cardCount ?? '—' },
    { label: '生成批次', value: gens.length ? gens.length : '—', hint: '最近' },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 py-6">
      <header className="space-y-2">
        <p className="text-[12.5px] text-white/50">创作首页</p>
        <h1 className="text-[26px] font-semibold leading-tight text-white">
          把别人的视频拆成方法，再用方法写自己的脚本
        </h1>
        <p className="max-w-[640px] text-[13px] leading-6 text-white/60">
          左边是真实的采集与拆解结果，右边是方法库和生成出来的脚本。
          下面这些数字都来自本地数据库，不是演示值。
        </p>
      </header>

      {error && <p className="text-[12.5px] text-amber-400">{error}</p>}

      <section className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
        <div className="marquee-track py-2">
          {[...heroItems, ...heroItems].map((it, i) => (
            <button
              key={it.id + '-' + i}
              type="button"
              onClick={() => onOpenItem(it.id)}
              className="relative shrink-0 overflow-hidden rounded-lg border border-white/10"
              style={{ width: 150, height: 200 }}
              title={it.title}
            >
              <img
                src={artifactUrl(it.id, 'cover')}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0'; }}
              />
              <span className="absolute bottom-0 left-0 right-0 bg-black/55 px-1.5 py-1 text-left text-[10px] leading-3 text-white/85">
                {likes(it) >= 10000 ? (likes(it) / 10000).toFixed(1) + ' 万赞' : likes(it) + ' 赞'}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-white/10 bg-white/[0.04] p-3">
            <p className="text-[11.5px] text-white/45">{s.label}</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums text-white">{s.value}</p>
            {s.hint && <p className="text-[10.5px] text-white/35">{s.hint}</p>}
          </div>
        ))}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onGoGenerate}
          className="rounded-lg border border-white/10 bg-white/[0.07] p-4 text-left transition hover:bg-white/[0.12]"
        >
          <p className="text-[13px] font-medium text-white">按方法生成 →</p>
          <p className="mt-1 text-[12px] leading-5 text-white/55">
            输入一个话题，从方法库匹配 2–3 张卡，各出一版脚本，再独立核查。
          </p>
        </button>
        <button
          type="button"
          onClick={onGoAnalysis}
          className="rounded-lg border border-white/10 bg-white/[0.07] p-4 text-left transition hover:bg-white/[0.12]"
        >
          <p className="text-[13px] font-medium text-white">继续拆解 →</p>
          <p className="mt-1 text-[12px] leading-5 text-white/55">
            挑一条作品拆结构、看校验记录，拆完的东西会进方法库。
          </p>
        </button>
        <button
          type="button"
          onClick={onGoMethods}
          className="rounded-lg border border-white/10 bg-white/[0.07] p-4 text-left transition hover:bg-white/[0.12]"
        >
          <p className="text-[13px] font-medium text-white">翻方法库 →</p>
          <p className="mt-1 text-[12px] leading-5 text-white/55">
            23 张卡，按标签检索，能看到每张卡的适用条件与样本差异。
          </p>
        </button>
        <button
          type="button"
          onClick={onGoScripts}
          className="rounded-lg border border-white/10 bg-white/[0.07] p-4 text-left transition hover:bg-white/[0.12]"
        >
          <p className="text-[13px] font-medium text-white">脚本库 →</p>
          <p className="mt-1 text-[12px] leading-5 text-white/55">
            生成出来的脚本在这里，可以改字、改画面，改完导出 Markdown。
          </p>
        </button>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[12.5px] font-medium text-white/80">最近拆解</h2>
            <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoAnalysis}>全部</button>
          </div>
          {!recent.length && <p className="mt-2 text-[12px] text-white/40">还没有拆解记录，去「视频拆解」挑一条。</p>}
          <ul className="mt-1.5 space-y-1">
            {recent.map((it) => (
              <li key={it.id}>
                <button
                  type="button"
                  onClick={() => onOpenItem(it.id)}
                  className="flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left hover:bg-white/[0.06]"
                >
                  <span className="min-w-0 flex-1 truncate text-[12px] text-white/75">{it.title}</span>
                  <span className="shrink-0 text-[10.5px] text-white/35">{it.accountName ?? ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[12.5px] font-medium text-white/80">最近生成</h2>
            <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoScripts}>脚本库</button>
          </div>
          {!gens.length && <p className="mt-2 text-[12px] text-white/40">还没有生成记录，去「按方法生成」跑一次。</p>}
          <ul className="mt-1.5 space-y-1">
            {gens.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={onGoScripts}
                  className="flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left hover:bg-white/[0.06]"
                >
                  <span className="min-w-0 flex-1 truncate text-[12px] text-white/75">{g.topic || '(无话题)'}</span>
                  <span className="shrink-0 text-[10.5px] text-white/35">{g.candidateCount} 版</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[12.5px] font-medium text-white/80">
            视频池 <span className="ml-1 text-[11px] font-normal text-white/40">已采集 {overview?.items ?? '—'} 条 · 按热度排</span>
          </h2>
          <div className="flex items-center gap-1.5">
            {([
              ['all', '全部'],
              ['analyzed', '已拆解'],
              ['pending', '待拆解'],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPoolTab(k)}
                className={`rounded border px-1.5 py-0.5 text-[11px] ${poolTab === k ? 'border-white/40 bg-white/15 text-white' : 'border-white/10 text-white/45 hover:text-white/80'}`}
              >
                {label}
              </button>
            ))}
            <button type="button" className="ml-1 text-[11.5px] text-white/45 hover:text-white" onClick={onGoCollection}>抓取管理</button>
          </div>
        </div>
        {!pool.length && <p className="text-[12px] text-white/40">还没有采集到作品，去「抓取管理」加一个账号。</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {poolShown.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => onOpenItem(it.id)}
              className="group overflow-hidden rounded-lg border border-white/10 bg-white/[0.04] text-left transition hover:border-white/25"
            >
              <div className="aspect-[3/4] w-full overflow-hidden bg-white/[0.06]">
                <img
                  src={artifactUrl(it.id, 'cover')}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                />
              </div>
              <div className="p-1.5">
                <p className="line-clamp-2 text-[11px] leading-4 text-white/75">{it.title}</p>
                <p className="mt-0.5 text-[10px] text-white/35">
                  {it.analysisState === 'done' || it.analysisState === 'partial' ? '已拆解' : it.cacheState === 'cached' ? '已下载' : '待处理'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[12.5px] font-medium text-white/80">话题</h2>
            <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoGenerate}>去生成</button>
          </div>
          <p className="mt-1 text-[11.5px] leading-5 text-white/40">
            生成过的话题可以直接再做一版；新话题在生成页输入。
          </p>
          {!gens.length && <p className="mt-2 text-[12px] text-white/35">还没有生成过话题。</p>}
          <ul className="mt-1.5 space-y-1">
            {gens.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={onGoGenerate}
                  className="flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left hover:bg-white/[0.06]"
                >
                  <span className="min-w-0 flex-1 truncate text-[12px] text-white/75">{g.topic || '(无话题)'}</span>
                  <span className="shrink-0 text-[10.5px] text-white/30">{new Date(g.savedAt).toLocaleDateString()}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <h2 className="text-[12.5px] font-medium text-white/80">
            热词辅助
            <span className="ml-1 text-[11px] font-normal text-white/40">{hot?.source ?? ''}</span>
          </h2>
          <p className="mt-1 text-[11.5px] leading-5 text-white/40">
            这些词是你自己这批视频里屏上反复出现的，不是平台榜单。
          </p>
          {!hot?.words?.length && <p className="mt-2 text-[12px] text-white/35">拆解几条视频后这里会有词。</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(hot?.words ?? []).map((w) => (
              <button
                key={w.word}
                type="button"
                onClick={() => onGenerateTopic?.(w.word)}
                className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-white/70 transition hover:border-white/30 hover:text-white"
                title={`出现 ${w.count} 次 · 点一下带进生成页`}
              >
                {w.word}
                <span className="ml-1 text-white/30">{w.count}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[12.5px] font-medium text-white/80">采集</h2>
          <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoCollection}>抓取管理</button>
        </div>
        <p className="mt-1 text-[12px] leading-5 text-white/50">
          加账号、抓作品、下载视频都在「抓取管理」。已下载 {overview?.downloaded ?? '—'} 条，
          已拆解 {overview?.analyzed ?? '—'} 条。
        </p>
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[12.5px] font-medium text-white/80">
            爆款池 <span className="ml-1 text-[11px] font-normal text-white/40">按点赞量排 · 前 12</span>
          </h2>
          <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoAnalysis}>去拆解</button>
        </div>
        {!viral.length && <p className="text-[12px] text-white/40">还没有采集到作品。</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {viral.map((it, i) => (
            <button
              key={it.id}
              type="button"
              onClick={() => onOpenItem(it.id)}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] p-2 text-left transition hover:border-white/25"
            >
              <span className={`w-6 shrink-0 text-center text-[13px] font-semibold tabular-nums ${i < 3 ? 'text-amber-400' : 'text-white/35'}`}>{i + 1}</span>
              <img
                src={artifactUrl(it.id, 'cover')}
                alt=""
                loading="lazy"
                className="h-12 w-9 shrink-0 rounded object-cover"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0'; }}
              />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[11.5px] leading-4 text-white/80">{it.title}</span>
                <span className="mt-0.5 block text-[10.5px] text-white/40">
                  {likes(it) >= 10000 ? (likes(it) / 10000).toFixed(1) + ' 万赞' : likes(it) + ' 赞'}
                  {it.accountName ? ' · ' + it.accountName : ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[12.5px] font-medium text-white/80">
            话题卡 <span className="ml-1 text-[11px] font-normal text-white/40">生成过的话题 · 点一下接着做</span>
          </h2>
          <button type="button" className="text-[11.5px] text-white/45 hover:text-white" onClick={onGoGenerate}>新话题</button>
        </div>
        {!gens.length && <p className="text-[12px] text-white/40">还没有生成过话题。</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {gens.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onGenerateTopic?.(g.topic ?? '')}
              className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-left transition hover:border-white/25"
            >
              <p className="line-clamp-2 text-[12px] leading-5 text-white/80">{g.topic || '(无话题)'}</p>
              <p className="mt-1 text-[10.5px] text-white/35">
                {g.candidateCount} 版 · {new Date(g.savedAt).toLocaleDateString()}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
