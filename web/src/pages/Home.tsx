import { useEffect, useState } from 'react';
import {
  getStatsOverview, getMethodCards, listGenerations, listItems, getHotWords, artifactUrl, suggestByAi,
  type GenerationSummary, type AiSuggestion,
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
  relativeHeat?: number | null;
  metrics?: { like?: number | null; comment?: number | null; collect?: number | null } | null;
};

type Props = {
  onGoAnalysis: () => void;
  onGoGenerate: () => void;
  onGoScripts: () => void;
  onGoCollection: () => void;
  onOpenItem: (id: number) => void;
  onGenerateTopic?: (topic: string) => void;
  onFindSimilar?: (query: string) => void;
  onGoSettings?: () => void;
};

export function Home({ onGoAnalysis, onGoGenerate, onGoScripts, onGoCollection, onOpenItem, onGenerateTopic, onFindSimilar, onGoSettings }: Props) {
  const [poolTab, setPoolTab] = useState<'all' | 'analyzed' | 'pending' | 'viral'>('all');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [cardCount, setCardCount] = useState<number | null>(null);
  const [gens, setGens] = useState<GenerationSummary[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [pool, setPool] = useState<RecentItem[]>([]);
  const [hot, setHot] = useState<{ words: { word: string; count: number }[]; source: string } | null>(null);
  const [intent, setIntent] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [stepOpen, setStepOpen] = useState(false);
  const [aiPlan, setAiPlan] = useState<AiSuggestion | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [pickedTopic, setPickedTopic] = useState<string | null>(null);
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

  const compact = (n: number) => (n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n));

  // 热词 → 一句完整的话（用户不用自己把词拼成话题）
  const topicIdeas = (hot?.words ?? []).slice(0, 3).map((w, i) => {
    const lines = [
      `${w.word}实测：我拿它做完一件真事，结果和宣传的不一样`,
      `${w.word}到底值不值？跟了三天，说三个结论`,
      `别急着上${w.word}，先把这三个坑讲清楚`,
    ];
    return lines[i % lines.length];
  });

  /** 整句话直接搜会搜不到，取热词或首个短句当关键词（不按空格切，避免只剩下「AI」这种泛词） */
  const similarQuery = (text: string) => {
    const t = text.trim();
    // 纯英文短词（AI、PPT）太泛，至少 4 个字母才当关键词
    const usable = (w: string) => (/^[A-Za-z0-9]+$/.test(w) ? w.length >= 4 : w.length >= 2);
    const hit = (hot?.words ?? []).find((w) => usable(w.word) && t.includes(w.word));
    if (hit) return hit.word;
    const head = t.split(/[，,。.：:！!？?、]/).map((s) => s.trim()).filter(Boolean)[0] ?? t;
    return head.length > 14 ? head.slice(0, 14) : head;
  };

  /** 真的调模型：一句话 → 选题 / 相似爆款检索词 / 目标账号方向 */
  const runSuggest = async (text: string) => {
    setAiBusy(true);
    setAiError(null);
    setAiPlan(null);
    setPickedTopic(null);
    try {
      const plan = await suggestByAi(text, (hot?.words ?? []).map((w) => w.word).slice(0, 16));
      setAiPlan(plan);
      setPickedTopic(plan.topics[0]?.title ?? null);
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      setAiError(raw.includes('no_llm_config')
        ? '还没有可用的模型，先去「设置 → AI 接入」配一个；下面是本地兜底。'
        : `模型没返回结果（${raw}），下面是本地兜底。`);
    } finally {
      setAiBusy(false);
    }
  };

  const poolShown = poolTab === 'viral'
    ? [...pool].sort((a, b) => likes(b) - likes(a)).slice(0, 16)
    : pool
      .filter((it) => {
        const analyzed = it.analysisState === 'done' || it.analysisState === 'partial';
        if (poolTab === 'analyzed') return analyzed;
        if (poolTab === 'pending') return !analyzed;
        return true;
      })
      .slice(0, 16);

  // 左侧池子排两行滚动；池子太短时第二行复用第一行，避免空行
  const poolHalf = Math.ceil(poolShown.length / 2);
  const poolRows = [
    poolShown.slice(0, poolHalf),
    poolShown.slice(poolHalf).length ? poolShown.slice(poolHalf) : poolShown.slice(0, poolHalf),
  ];

  const stats: { label: string; value: string | number; hint?: string }[] = [
    { label: '账号', value: overview?.accounts ?? '—' },
    { label: '作品', value: overview?.items ?? '—' },
    { label: '已下载', value: overview?.downloaded ?? '—' },
    { label: '已拆解', value: overview?.analyzed ?? '—' },
    { label: '方法卡', value: cardCount ?? '—' },
    { label: '生成批次', value: gens.length ? gens.length : '—', hint: '最近' },
  ];

  return (
    <div className="home-scope mx-auto max-w-[1200px] space-y-6 py-6">
      <header className="relative flex flex-col items-center pt-1">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = intent.trim();
            if (!text) return;
            setSuggestOpen(false);
            setStepOpen(true);
            void runSuggest(text);
          }}
          className="relative w-full max-w-[760px]"
        >
          <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 transition focus-within:border-white/30">
            <span className="text-[14px] text-white/35" aria-hidden="true">✎</span>
            <input
              value={intent}
              onChange={(event) => {
                setIntent(event.target.value);
                setAiPlan(null);
                setAiError(null);
                setPickedTopic(null);
                if (!event.target.value.trim()) setStepOpen(false);
              }}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => window.setTimeout(() => setSuggestOpen(false), 140)}
              onKeyDown={(event) => { if (event.key === 'Escape') setSuggestOpen(false); }}
              placeholder="一句话说清你想做什么，例如：AI 会议纪要工具实测"
              aria-label="一句话创作入口"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/35"
            />
            <button
              type="submit"
              disabled={!intent.trim()}
              className="shrink-0 rounded-md bg-brand px-3.5 py-1.5 text-[12.5px] font-medium text-white transition disabled:opacity-40"
            >
              下一步
            </button>
          </div>
          {suggestOpen && (hot?.words?.length ?? 0) > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-white/10 bg-[#171d26] p-2 shadow-xl">
              <p className="px-1 text-[10.5px] text-white/40">拆解样本里的热词，点一下插入输入框，可继续补成完整话题</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {(hot?.words ?? []).slice(0, 10).map((w) => (
                  <button
                    key={w.word}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setIntent((previous) => previous.trim() ? `${previous.trim()} ${w.word}` : w.word);
                      setSuggestOpen(false);
                    }}
                    className="rounded border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[11.5px] text-white/75 transition hover:text-white"
                  >
                    {w.word}
                  </button>
                ))}
              </div>
              {topicIdeas.length > 0 && (
                <>
                  <p className="mt-2 px-1 text-[10.5px] text-white/40">或者直接用一句完整的话</p>
                  <ul className="mt-1 space-y-0.5">
                    {topicIdeas.map((idea, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setIntent(idea);
                            setSuggestOpen(false);
                            setStepOpen(true);
                          }}
                          className="w-full rounded px-1.5 py-1 text-left text-[12px] leading-5 text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          {idea}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </form>

        {stepOpen && intent.trim() && (
          <div className="absolute left-1/2 top-full z-30 mt-1 w-full max-w-[760px] -translate-x-1/2 rounded-xl border border-white/15 bg-[#171d26] p-3 shadow-2xl">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[10.5px] text-white/40">这句话接下来怎么用？</p>
              <span className="text-[10.5px] text-white/35">
                {aiBusy ? 'AI 正在读这句话…' : aiPlan ? `AI 建议 · ${aiPlan.model ?? ''}` : aiError ? '本地兜底建议' : ''}
              </span>
            </div>
            <p className="mt-1 text-[13px] leading-5 text-white/90">{intent.trim()}</p>

            {aiError && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] leading-4 text-amber-400">
                <span>{aiError}</span>
                {onGoSettings && (
                  <button type="button" onClick={onGoSettings} className="underline hover:text-amber-300">去配置模型</button>
                )}
              </div>
            )}

            {aiBusy && (
              <p className="mt-2 text-[11.5px] text-white/45">正在拆切口、找检索词，几秒就好…</p>
            )}

            {(aiPlan?.topics?.length ?? 0) > 0 && (
              <div className="mt-2">
                <p className="text-[10.5px] text-white/40">推荐选题（点一个换成它，再决定下一步）</p>
                <ul className="mt-1 space-y-1">
                  {(aiPlan?.topics ?? []).map((t) => {
                    const active = pickedTopic === t.title;
                    return (
                      <li key={t.title}>
                        <button
                          type="button"
                          onClick={() => setPickedTopic(t.title)}
                          className={`w-full rounded border px-2 py-1 text-left transition ${active ? 'border-brand/60 bg-white/[0.12]' : 'border-white/10 bg-white/[0.04] hover:border-white/25'}`}
                        >
                          <span className="block text-[12px] leading-5 text-white/85">{t.title}</span>
                          {t.angle && <span className="block text-[10.5px] leading-4 text-white/40">{t.angle}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {!aiPlan && !aiBusy && (
              <div className="mt-2">
                <p className="text-[10.5px] text-white/40">或者直接用一句完整的话</p>
                <ul className="mt-1 space-y-0.5">
                  {topicIdeas.map((idea) => (
                    <li key={idea}>
                      <button
                        type="button"
                        onClick={() => { setIntent(idea); setPickedTopic(idea); }}
                        className="w-full rounded px-1.5 py-1 text-left text-[12px] leading-5 text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        {idea}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(aiPlan?.keywords?.length ?? 0) > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-white/40">相似爆款检索词</span>
                {(aiPlan?.keywords ?? []).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onFindSimilar?.(k)}
                    className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-white/70 transition hover:border-white/30 hover:text-white"
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}

            {aiPlan?.accountHint && (
              <p className="mt-1.5 text-[11px] leading-4 text-white/45">目标账号：{aiPlan.accountHint}</p>
            )}

            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onGenerateTopic?.(pickedTopic ?? intent.trim())}
                className="rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left transition hover:border-white/30 hover:bg-white/[0.12]"
              >
                <span className="text-[12px] font-medium text-white">生成话题 / 选题 →</span>
                <span className="mt-0.5 block text-[10.5px] leading-4 text-white/50">用选中的选题进生成，再挑方法卡</span>
              </button>
              <button
                type="button"
                onClick={() => onFindSimilar?.(aiPlan?.similarQuery ?? aiPlan?.keywords?.[0] ?? similarQuery(intent))}
                className="rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left transition hover:border-white/30 hover:bg-white/[0.12]"
              >
                <span className="text-[12px] font-medium text-white">查看相似爆款 →</span>
                <span className="mt-0.5 block text-[10.5px] leading-4 text-white/50">
                  按「{aiPlan?.similarQuery ?? aiPlan?.keywords?.[0] ?? similarQuery(intent)}」去作品库搜
                </span>
              </button>
              <button
                type="button"
                onClick={onGoCollection}
                className="rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left transition hover:border-white/30 hover:bg-white/[0.12]"
              >
                <span className="text-[12px] font-medium text-white">查看目标账号 →</span>
                <span className="mt-0.5 block text-[10.5px] leading-4 text-white/50">去账号库看谁在做这类内容，加对标、开采集</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {error && <p className="text-[12.5px] text-amber-400">{error}</p>}

      {/* 左：爆款视频池（自动滚动两行）；右：数据统计 + 任务与消息 */}
      <div className="grid items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_332px]">
        <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-[13px] font-medium text-white">爆款视频池</h2>
              <span className="text-[10.5px] text-white/35">
                已采集 {overview?.items ?? '—'} 条 · 卡片自动滚动，悬停暂停
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {([
                ['all', '全部'],
                ['analyzed', '已拆解'],
                ['pending', '待拆解'],
                ['viral', '按点赞'],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPoolTab(k)}
                  className={`rounded border px-2 py-0.5 text-[11px] transition ${poolTab === k ? 'border-white/40 bg-white/15 text-white' : 'border-white/10 text-white/45 hover:text-white/80'}`}
                >
                  {label}
                </button>
              ))}
              <button type="button" className="ml-1 text-[11.5px] text-white/45 hover:text-white" onClick={onGoCollection}>抓取管理</button>
            </div>
          </div>
          {!pool.length && <p className="px-3 py-6 text-[12px] text-white/40">还没有采集到作品，去「抓取管理」加一个账号。</p>}
          {[
            { items: poolRows[0], reverse: false, duration: '52s' },
            { items: poolRows[1], reverse: true, duration: '68s' },
          ].map((row, rowIndex) => (
            <div
              key={rowIndex}
              className="marquee-track py-2"
              style={{ animationDirection: row.reverse ? 'reverse' : 'normal', animationDuration: row.duration }}
            >
              {[...row.items, ...row.items].map((it, i) => (
                <button
                  key={it.id + '-' + i}
                  type="button"
                  onClick={() => onOpenItem(it.id)}
                  className="group w-[150px] shrink-0 text-left"
                  title={it.title}
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-white/10 bg-white/[0.06]">
                    <img
                      src={artifactUrl(it.id, 'cover')}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0'; }}
                    />
                    <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 text-[10px] leading-4 text-white/90">
                      ♥ {likes(it) ? compact(likes(it)) : '—'}
                    </span>
                    {it.relativeHeat != null && it.relativeHeat >= 1.5 && (
                      <span className="absolute right-1 top-1 rounded bg-black/55 px-1 text-[9.5px] leading-4 text-amber-300">
                        {it.relativeHeat.toFixed(1)}×
                      </span>
                    )}
                    {(it.analysisState === 'done' || it.analysisState === 'partial') && (
                      <span className="absolute left-1 top-1 rounded bg-black/55 px-1 text-[9.5px] leading-4 text-white/90">已拆解</span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-white/85">{it.title}</p>
                  <p className="mt-0.5 truncate text-[10px] text-white/40">
                    {it.accountName ?? '未知账号'}
                    {Number(it.metrics?.collect ?? 0) > 0 ? ` · 藏 ${compact(Number(it.metrics?.collect ?? 0))}` : ''}
                  </p>
                </button>
              ))}
            </div>
          ))}
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <section className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[13px] font-medium text-white">数据统计</h2>
              <span className="text-[10.5px] text-white/35">本地采集库</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2">
                  <p className="text-[10.5px] text-white/40">{s.label}</p>
                  <p className="mt-0.5 text-[19px] font-semibold leading-6 tabular-nums text-white">{s.value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
              <h2 className="text-[13px] font-medium text-white">任务与消息</h2>
              <span className="text-[10.5px] text-white/35">最近 {recent.length + gens.length} 条</span>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-[10.5px] text-white/35">最近拆解</p>
              <button type="button" className="text-[10.5px] text-white/40 hover:text-white" onClick={onGoAnalysis}>全部</button>
            </div>
            {!recent.length && <p className="mt-1 text-[11.5px] text-white/35">还没有拆解记录。</p>}
            <ul className="mt-1 space-y-0.5">
              {recent.slice(0, 3).map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    onClick={() => onOpenItem(it.id)}
                    className="flex w-full items-baseline gap-1.5 rounded px-1 py-1 text-left hover:bg-white/[0.06]"
                  >
                    <span className="shrink-0 rounded border border-white/10 bg-white/[0.06] px-1 text-[9.5px] leading-4 text-white/55">拆解</span>
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/75">{it.title}</span>
                    <span className="shrink-0 text-[10px] text-white/30">{it.accountName ?? ''}</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-[10.5px] text-white/35">最近生成</p>
              <button type="button" className="text-[10.5px] text-white/40 hover:text-white" onClick={onGoScripts}>脚本库</button>
            </div>
            {!gens.length && <p className="mt-1 text-[11.5px] text-white/35">还没有生成记录。</p>}
            <ul className="mt-1 space-y-0.5">
              {gens.slice(0, 3).map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onGenerateTopic?.(g.topic ?? '')}
                    title="点一下把这个话题带回生成页"
                    className="flex w-full items-baseline gap-1.5 rounded px-1 py-1 text-left hover:bg-white/[0.06]"
                  >
                    <span className="shrink-0 rounded border border-white/10 bg-white/[0.06] px-1 text-[9.5px] leading-4 text-white/55">生成</span>
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/75">{g.topic || '(无话题)'}</span>
                    <span className="shrink-0 text-[10px] text-white/30">{g.candidateCount} 版</span>
                  </button>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onGoGenerate}
              className="mt-auto w-full rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1.5 text-left text-[11.5px] text-white/70 transition hover:border-white/30 hover:text-white"
            >
              + 新任务：按方法生成一版脚本
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
