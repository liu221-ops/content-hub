import { useEffect, useState } from 'react';
import {
  generateScript, getMethodCards, listFeedback, addFeedback, listGenerations, getGeneration, deleteGeneration,
  repeatGeneration,
  type FeedbackItem, type GenerationSummary,
} from '../lib/hub';
import type { Material, Profile, TopicCluster } from '../data/entities';

type MethodCardLite = {
  id: string;
  title: string;
  sampleCount?: number;
  checkStatus?: string;
  avgTransferability?: number;
  topicTags?: string[];
  framework?: string[];
};

type Setting = {
  topicType: string; audience: string; coreProblem: string;
  deliverable: string; neededMaterial: string[];
};

type Block = { label: string; targetChars: number | null; text: string; shot: string; chars: number; ratio: number };

type ReviewIssue = { dimension: string; problem: string; fix: string };

type Candidate = {
  cardId: string;
  cardTitle: string;
  framework?: string[];
  matchReason: string;
  sampleCount?: number;
  checkStatus?: string;
  /** 生成后自查：命中了设置里的哪些禁忌词 */
  bannedHits?: string[];
  script?: { blocks: Block[]; totalChars: number; missingMaterial: string[] };
  review?: { verdict: string; issues: ReviewIssue[] };
  error?: string;
};

type Result = {
  id?: string;
  savedAt?: string;
  generatedAt: string;
  model: string;
  input: { topic: string; audience: string | null; lengthWords: number; want: number };
  setting: Setting;
  matchFallback: boolean;
  candidates: Candidate[];
};

export function Generator({ initialTopic, embedded = false, clusters = [], materials = [], profile }: {
  initialTopic?: string;
  embedded?: boolean;
  clusters?: TopicCluster[];
  materials?: Material[];
  profile?: Profile;
} = {}) {
  const [topic, setTopic] = useState(initialTopic ?? '');
  const [clusterId, setClusterId] = useState('');
  const [audience, setAudience] = useState(profile?.audience ?? '');
  const [lengthWords, setLengthWords] = useState('600');
  const [cards, setCards] = useState<MethodCardLite[]>([]);
  const [cardsState, setCardsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [openIdx, setOpenIdx] = useState(0);

  // 话题 → 素材：选中话题后把该话题下的素材作为唯一可引用的事实来源传给模型
  const activeCluster = clusters.find((item) => item.id === clusterId) ?? null;
  const clusterMaterials = activeCluster
    ? activeCluster.materialIds
        .map((id) => materials.find((material) => material.id === id))
        .filter((material): material is Material => Boolean(material))
        .map((material) => ({ title: material.title || material.url, platform: material.platform, note: material.note ?? '' }))
    : [];

  // 反馈标注
  const [feedbackByCard, setFeedbackByCard] = useState<Record<string, FeedbackItem[]>>({});
  const [annotating, setAnnotating] = useState<string | null>(null);
  const [annotateVerdict, setAnnotateVerdict] = useState<'好' | '不好' | '待改'>('不好');
  const [annotateText, setAnnotateText] = useState('');
  const [annotateBusy, setAnnotateBusy] = useState(false);

  // 历史生成
  const [history, setHistory] = useState<GenerationSummary[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  // 同条件重复生成对比
  type RepeatResult = {
    cardTitle: string;
    runs: { run: number; totalChars: number; blocks: number; verdict: string | null; issueCount: number }[];
    totalIssues: number;
    recurring: { dimension: string; problem: string; count: number; runs: number[] }[];
  };
  const [repeat, setRepeat] = useState<RepeatResult | null>(null);
  const [repeatBusy, setRepeatBusy] = useState(false);

  const runRepeat = async () => {
    if (!result?.id) return;
    setRepeatBusy(true);
    setError(null);
    setRepeat(null);
    try {
      const r = await repeatGeneration(result.id, 2) as RepeatResult;
      setRepeat(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : '重复生成失败');
    } finally {
      setRepeatBusy(false);
    }
  };
  const loadHistory = async () => {
    try {
      const r = await listGenerations() as { items: GenerationSummary[] };
      setHistory(r.items ?? []);
    } catch { setHistory([]); }
  };

  useEffect(() => { void loadHistory(); }, []);

  useEffect(() => {
    let alive = true;
    getMethodCards()
      .then((result) => {
        if (!alive) return;
        setCards((result as { cards?: MethodCardLite[] }).cards ?? []);
        setCardsState('ready');
      })
      .catch(() => { if (alive) setCardsState('error'); });
    return () => { alive = false; };
  }, []);

  function toggleCard(id: string) {
    setSelectedCards((previous) => {
      if (previous.includes(id)) return previous.filter((item) => item !== id);
      if (previous.length >= 3) { setError('最多选 3 张方法卡'); return previous; }
      setError(null);
      return [...previous, id];
    });
  }

  const reopen = async (id: string) => {
    setError(null);
    try {
      const g = await getGeneration(id) as Result;
      setResult(g);
      setOpenIdx(0);
      setHistoryOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    }
  };

  const removeHistory = async (id: string) => {    if (!window.confirm('删除这次生成记录？会移到回收站，标注保留。')) return;
    try {
      await deleteGeneration(id);
      await loadHistory();
      if (result?.id === id) setResult(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    }
  };

  const cardKey = (cardId: string, label: string) => `${cardId}::${label}`;

  const loadFeedbackFor = async (cardIds: string[]) => {
    const next: Record<string, FeedbackItem[]> = {};
    for (const id of cardIds) {
      try {
        const r = await listFeedback({ cardId: id }) as { items: FeedbackItem[] };
        next[id] = r.items ?? [];
      } catch { next[id] = []; }
    }
    setFeedbackByCard(next);
  };

  useEffect(() => {
    if (!result) return;
    const ids = result.candidates.map((c) => c.cardId).filter(Boolean);
    if (ids.length) void loadFeedbackFor([...new Set(ids)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const submitAnnotation = async (c: Candidate) => {
    if (!annotateText.trim()) return;
    setAnnotateBusy(true);
    try {
      const item = await addFeedback({
        targetType: 'script',
        targetId: result?.id ?? result?.generatedAt ?? null,
        cardId: c.cardId,
        blockLabel: annotating,
        verdict: annotateVerdict,
        comment: annotateText.trim(),
      }) as FeedbackItem;
      setFeedbackByCard((prev) => ({ ...prev, [c.cardId]: [item, ...(prev[c.cardId] ?? [])] }));
      setAnnotating(null);
      setAnnotateText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setAnnotateBusy(false);
    }
  };

  useEffect(() => { if (initialTopic) setTopic(initialTopic); }, [initialTopic]);

  const run = async () => {
    if (!topic.trim()) { setError('先写一个话题'); return; }
    if (!selectedCards.length) { setError('先在下面选 1–3 张方法卡'); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await generateScript({
        topic: topic.trim(),
        audience: audience.trim() || undefined,
        lengthWords: Number(lengthWords) || 600,
        cardIds: selectedCards,
        materials: clusterMaterials.length ? clusterMaterials : undefined,
        profile: profile ? {
          domain: profile.domain,
          audience: profile.audience,
          tone: profile.tone,
          platforms: profile.platforms,
          defaultDuration: profile.defaultDuration,
          speakingRate: profile.speakingRate,
          cadence: profile.cadence,
          cta: profile.cta,
          banned: profile.banned,
        } : undefined,
      }) as Result;
      setResult(r);
      setOpenIdx(0);
      void loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      {!embedded && (
        <div>
          <h1 className="section-heading">按方法生成</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            话题 → 内容设定 → 选 1–3 张方法卡 → 逐项约束写脚本 → 独立核查。一次约 1–2 分钟。
          </p>
        </div>
      )}

      <div className="section-panel space-y-3">
        {clusters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="shrink-0 text-muted">从话题库带素材</span>
            <select
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand"
              value={clusterId}
              onChange={(e) => {
                const id = e.target.value;
                setClusterId(id);
                const picked = clusters.find((item) => item.id === id);
                if (picked) setTopic(picked.title);
              }}
            >
              <option value="">不选（只按话题文字生成）</option>
              {clusters.map((item) => (
                <option key={item.id} value={item.id}>{item.title}（{item.materialIds.length} 条素材）</option>
              ))}
            </select>
          </div>
        )}
        {activeCluster && (
          <div className="rounded-md border border-line bg-[#fafbfc] px-2.5 py-2 text-[11.5px] leading-5 text-muted">
            {activeCluster.note && <p>说明：{activeCluster.note}</p>}
            {clusterMaterials.length ? (
              <p>将参考 {clusterMaterials.length} 条素材：{clusterMaterials.map((item) => item.title).join('；').slice(0, 180)}</p>
            ) : (
              <p className="text-amber-700">这个话题下还没有素材，模型只能按话题文字写，内容容易空泛。</p>
            )}
          </div>
        )}
        <label className="block text-[12px] text-muted">话题
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            rows={2}
            placeholder="例如：怎么用 AI 把一周的选题一次性排完"
            className="mt-1 w-full rounded-md border border-line bg-white px-2.5 py-2 text-[13px] leading-6 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-[12px] text-muted">目标受众（选填）
            <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="例如：日更的科技博主"
              className="mt-1 h-8 w-full rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand" />
          </label>
          <label className="text-[12px] text-muted">目标字数
            <input value={lengthWords} onChange={(e) => setLengthWords(e.target.value)} type="number" min={150} max={2000}
              className="mt-1 h-8 w-full rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand" />
          </label>
        </div>

        {profile && (
          <div className="rounded-md border border-line bg-[#fafbfc] px-2.5 py-2 text-[11.5px] leading-5 text-muted">
            按账号定位生成：{profile.domain || '未填领域'} · {profile.tone || '未填语气'}
            {profile.banned.length > 0 && <> · 禁忌词 {profile.banned.length} 个</>}
            {profile.defaultDuration && <> · {profile.defaultDuration}</>}
            {profile.platforms.length > 0 && <> · {profile.platforms.join('/')}</>}
          </div>
        )}

        <div className="rounded-md border border-line p-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[12.5px] font-medium">选方法卡 <span className="font-normal text-muted">（1–3 张，每张写一版）</span></h3>
            <span className="text-[11px] text-muted">已选 {selectedCards.length}/3 · 方法库共 {cards.length} 张</span>
          </div>
          {cardsState === 'loading' && <p className="mt-2 text-[12px] text-muted">读取方法库…</p>}
          {cardsState === 'error' && <p className="mt-2 text-[12px] text-red-600">方法库读取失败，检查本地服务是否在运行。</p>}
          {cardsState === 'ready' && cards.length === 0 && (
            <p className="mt-2 text-[12px] text-muted">方法库还没有卡片：先去「视频拆解」分析作品并生成方法卡，再回来生成。</p>
          )}
          {cards.length > 0 && (
            <div className="mt-2 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
              {cards.map((card) => {
                const active = selectedCards.includes(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCard(card.id)}
                    className={`flex w-full items-start gap-2.5 rounded-md border px-2.5 py-2 text-left transition ${active ? 'border-brand bg-brand/5' : 'border-line hover:border-brand/40'}`}
                  >
                    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${active ? 'border-brand bg-brand text-white' : 'border-line text-transparent'}`}>✓</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">{card.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted">
                        <span>样本 {card.sampleCount ?? '—'}</span>
                        {card.checkStatus && <span>· {card.checkStatus}</span>}
                        {typeof card.avgTransferability === 'number' && <span>· 可迁移 {card.avgTransferability}</span>}
                        {(card.topicTags ?? []).slice(0, 3).map((tag) => (
                          <span key={tag} className="rounded bg-[#f4f6f9] px-1 py-0.5">{tag}</span>
                        ))}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" disabled={busy || !selectedCards.length} onClick={() => void run()}>
            {busy ? '生成中…（约 1–2 分钟）' : selectedCards.length ? `生成脚本（${selectedCards.length} 版）` : '先选方法卡'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => { setHistoryOpen((v) => !v); void loadHistory(); }}>
            历史生成{history.length ? `（${history.length}）` : ''}
          </button>
          <button type="button" className="btn-secondary" disabled={repeatBusy || !result?.id} onClick={() => void runRepeat()}>
            {repeatBusy ? '重复生成中…（约 90 秒）' : '同条件再跑 2 次'}
          </button>
          {error && <span className="text-[12px] text-red-600">{error}</span>}
        </div>

        {repeat && (
          <div className="rounded-md border border-line bg-white p-2.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="text-[12.5px] font-medium">重复生成对比</h3>
              <span className="text-[11px] text-muted">
                {repeat.cardTitle} · 共 {repeat.runs.length} 轮 · 累计 {repeat.totalIssues} 条问题
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11.5px]">
              {repeat.runs.map((r) => (
                <span key={r.run} className="rounded border border-line px-1.5 py-0.5 text-muted">
                  第 {r.run} 轮 {r.totalChars} 字 · 问题 {r.issueCount}
                </span>
              ))}
            </div>
            {repeat.recurring.length === 0 ? (
              <p className="mt-2 text-[12px] text-emerald-700">没有反复出现的问题，说明这套约束下结果比较稳定。</p>
            ) : (
              <>
                <p className="mt-2 text-[11.5px] text-muted">反复出现的问题（值得改方法卡的是这些）：</p>
                <ul className="mt-1 space-y-1.5">
                  {repeat.recurring.map((g, i) => (
                    <li key={i} className="rounded border border-line/70 p-2 text-[12px]">
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] text-amber-700">×{g.count} 轮</span>
                        <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-[10.5px] text-muted">{g.dimension}</span>
                        <span className="text-[10.5px] text-muted">第 {g.runs.join('、')} 轮</span>
                      </div>
                      <p className="mt-1 leading-5 text-ink/85">{g.problem}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {historyOpen && (
          <div className="rounded-md border border-line bg-[#fafafa] p-2">
            {!history.length && <p className="text-[12px] text-muted">还没有历史生成记录。</p>}
            <ul className="space-y-1.5">
              {history.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-2 rounded border border-line bg-white px-2 py-1.5 text-[11.5px]">
                  <span className="text-muted">{new Date(g.savedAt).toLocaleString()}</span>
                  <span className="min-w-0 flex-1 truncate text-ink/85" title={g.topic ?? ''}>{g.topic ?? '(无话题)'}</span>
                  <span className="text-muted">{g.candidateCount} 版</span>
                  {g.candidates.map((c, i) => (
                    <span key={i} className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-muted">
                      {String.fromCharCode(65 + i)}: {c.verdict ?? '—'}/{c.issueCount}
                    </span>
                  ))}
                  <button type="button" className="text-brand hover:underline" onClick={() => void reopen(g.id)}>打开</button>
                  <button type="button" className="text-muted hover:text-red-600" onClick={() => void removeHistory(g.id)}>删除</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {result && (
        <>
          <div className="section-panel">
            <h2 className="text-[13.5px] font-semibold">内容设定</h2>
            <ul className="mt-1.5 space-y-1 text-[12.5px]">
              {([
                ['话题类型', result.setting.topicType],
                ['写给谁', result.setting.audience],
                ['核心问题', result.setting.coreProblem],
                ['目标交付', result.setting.deliverable],
              ] as const).map(([k, v]) => (
                <li key={k} className="flex gap-2"><span className="w-16 shrink-0 text-muted">{k}</span><span className="min-w-0 flex-1 text-ink/85">{v || '—'}</span></li>
              ))}
            </ul>
            {result.setting.neededMaterial.length > 0 && (
              <p className="mt-2 text-[11.5px] text-muted">需要准备的素材：{result.setting.neededMaterial.join('；')}</p>
            )}
            <p className="mt-2 text-[11.5px] text-muted">
              {result.candidates.length} 个候选 · 模型 {result.model} · 生成于 {new Date(result.generatedAt).toLocaleTimeString()}
              {result.matchFallback && ' · 匹配为兜底结果（模型未给出理由）'}
            </p>
          </div>

          <div className="flex gap-1.5">
            {result.candidates.map((_, i) => (
              <button key={i} type="button" onClick={() => setOpenIdx(i)}
                className={`rounded-md border px-2.5 py-1 text-[12px] ${openIdx === i ? 'border-brand bg-brand/10 text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}>
                候选 {String.fromCharCode(65 + i)}
              </button>
            ))}
          </div>

          {result.candidates.map((c, i) => {
            if (i !== openIdx) return null;
            return (
              <div key={i} className="section-panel space-y-3">
                <div>
                  <h2 className="text-[13.5px] font-semibold">{c.cardTitle}</h2>
                  <p className="mt-1 text-[12px] leading-5 text-muted">匹配理由：{c.matchReason}</p>
                  {c.framework && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11.5px]">
                      {c.framework.map((f, k) => (
                        <span key={k} className="flex items-center gap-1">
                          {k > 0 && <span className="text-muted">→</span>}
                          <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-ink/75">{f}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {c.error && <p className="text-[12.5px] text-red-600">生成失败：{c.error}</p>}

                {c.script && (
                  <>
                    <div className="flex flex-wrap gap-2 text-[11.5px] text-muted">
                      <span>共 {c.script.totalChars} 字 · {c.script.blocks.length} 段</span>
                      {c.bannedHits && c.bannedHits.length > 0 && (
                        <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-red-600">
                          命中禁忌词：{c.bannedHits.join('、')}
                        </span>
                      )}
                      {c.review && (
                        <span className={`rounded border px-1.5 py-0.5 ${c.review.verdict === '可用' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                          核查：{c.review.verdict}（{c.review.issues.length} 个问题）
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {c.script.blocks.map((b, k) => (
                        <div key={k} className="rounded-md border border-line p-2.5">
                          <div className="flex flex-wrap items-baseline gap-2 text-[12px]">
                            <span className="font-medium">{b.label}</span>
                            <span className="tabular-nums text-ink">{b.chars} 字</span>
                            <span className="tabular-nums text-muted">{(b.ratio * 100).toFixed(1)}%</span>
                            {b.targetChars && <span className="text-[11px] text-muted">目标 {b.targetChars}</span>}
                            <button
                              type="button"
                              className="ml-auto text-[11.5px] text-brand hover:underline"
                              onClick={() => {
                                const key = cardKey(c.cardId, b.label);
                                setAnnotating(annotating === key ? null : key);
                                setAnnotateText('');
                                setAnnotateVerdict('不好');
                              }}
                            >{annotating === cardKey(c.cardId, b.label) ? '取消' : '标注'}</button>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-6 text-ink/85">{b.text}</p>
                          {b.shot && <p className="mt-1 text-[11.5px] text-muted">画面：{b.shot}</p>}

                          {/* 该块已有的标注 */}
                          {(feedbackByCard[c.cardId] ?? []).filter((f) => f.blockLabel === b.label).map((f) => (
                            <div key={f.id} className="mt-1.5 rounded border border-line/70 bg-[#fafafa] px-2 py-1 text-[11.5px]">
                              <span className={`mr-1.5 rounded px-1 py-0.5 text-[10.5px] ${
                                f.verdict === '好' ? 'bg-emerald-50 text-emerald-700'
                                  : f.verdict === '不好' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                              }`}>{f.verdict}</span>
                              <span className="text-ink/80">{f.comment}</span>
                            </div>
                          ))}

                          {annotating === cardKey(c.cardId, b.label) && (
                            <div className="mt-1.5 rounded border border-brand/40 bg-brand/[0.03] p-2">
                              <div className="flex items-center gap-1.5">
                                {(['好', '不好', '待改'] as const).map((v) => (
                                  <button key={v} type="button" onClick={() => setAnnotateVerdict(v)}
                                    className={`rounded border px-2 py-0.5 text-[11px] ${annotateVerdict === v ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted'}`}>
                                    {v}
                                  </button>
                                ))}
                              </div>
                              <textarea
                                value={annotateText}
                                onChange={(e) => setAnnotateText(e.target.value)}
                                rows={2}
                                placeholder="这里为什么好 / 为什么不好，应该怎么改"
                                className="mt-1.5 w-full rounded border border-line bg-white px-2 py-1.5 text-[12px] leading-5 outline-none focus:border-brand"
                              />
                              <div className="mt-1 flex items-center gap-2">
                                <button type="button" className="btn-primary" disabled={annotateBusy || !annotateText.trim()}
                                  onClick={() => void submitAnnotation(c)}>
                                  {annotateBusy ? '保存中…' : '保存标注'}
                                </button>
                                <span className="text-[10.5px] text-muted">保存后，下次用同一张卡生成会自动避开这个问题</span>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {c.script.missingMaterial.length > 0 && (
                      <p className="text-[11.5px] text-amber-700">还缺素材：{c.script.missingMaterial.join('；')}</p>
                    )}

                    {c.review && c.review.issues.length > 0 && (
                      <section>
                        <h3 className="text-[12.5px] font-medium">核查发现的问题</h3>
                        <ul className="mt-1 space-y-1.5">
                          {c.review.issues.map((x, k) => (
                            <li key={k} className="text-[12px] leading-5">
                              <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-[10.5px] text-muted">{x.dimension}</span>
                              <span className="ml-1.5 text-ink/85">{x.problem}</span>
                              {x.fix && <span className="ml-1 text-muted">→ {x.fix}</span>}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
