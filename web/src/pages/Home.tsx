import { useEffect, useState } from 'react';
import {
  getStatsOverview, getMethodCards, listGenerations, listItems,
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
  publishedAt?: string | null;
};

type Props = {
  onGoAnalysis: () => void;
  onGoMethods: () => void;
  onGoGenerate: () => void;
  onGoScripts: () => void;
  onGoCollection: () => void;
  onOpenItem: (id: number) => void;
};

export function Home({ onGoAnalysis, onGoMethods, onGoGenerate, onGoScripts, onGoCollection, onOpenItem }: Props) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [cardCount, setCardCount] = useState<number | null>(null);
  const [gens, setGens] = useState<GenerationSummary[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [o, cards, g, items] = await Promise.allSettled([
        getStatsOverview(),
        getMethodCards(),
        listGenerations(),
        listItems({ analyzed: 1, limit: 5, sort: 'published' }),
      ]);
      if (cancelled) return;
      if (o.status === 'fulfilled') setOverview(o.value as Overview);
      if (cards.status === 'fulfilled') setCardCount((cards.value as { cardCount?: number })?.cardCount ?? null);
      if (g.status === 'fulfilled') setGens(((g.value as { items?: GenerationSummary[] })?.items ?? []).slice(0, 4));
      if (items.status === 'fulfilled') setRecent(((items.value as { items?: RecentItem[] })?.items ?? []).slice(0, 5));
      if (o.status === 'rejected') setError('统计读取失败，检查采集服务是否在运行');
    })();
    return () => { cancelled = true; };
  }, []);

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
    </div>
  );
}
