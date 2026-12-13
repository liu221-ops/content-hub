import { useEffect, useMemo, useState } from 'react';
import { getMethodCards, buildMethodCards } from '../lib/hub';

type BlockWriting = { label: string; medianRatio: number; representative: string[] };

type CardSource = {
  itemId: number;
  title: string;
  account: string;
  transferability: number | null;
  commercial: string | null;
};

type MethodCard = {
  id: string;
  title: string;
  signature: string;
  sampleCount: number;
  checkStatus: '单样本观察' | '双样本' | '跨样本归纳';
  framework: string[];
  dominantLabel: string;
  shareBucket: string;
  hasReversal: boolean;
  hasPain: boolean;
  blockWritings: BlockWriting[];
  hookSamples: string[];
  reusablePatterns: string[];
  sources: CardSource[];
  avgTransferability: number | null;
  builtAt: string;
  // 适用标签与条件（补的字段）
  topicTags?: string[];
  expressionTask?: '教会做法' | '展示经历' | '解释原理';
  conditions?: string[];
  blockShots?: { label: string; shot: string }[];
  differences?: string[];
  screenStats?: { cutsPerMin: number; blocks: { label: string; cutsPerMin: number; ocr: string[] }[]; topOcr: string[] };
};

type Payload = {
  generatedAt: string | null;
  sourceReports: number;
  cardCount: number;
  cards: MethodCard[];
};

const STATUS_TONE: Record<string, string> = {
  跨样本归纳: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  双样本: 'border-amber-200 bg-amber-50 text-amber-700',
  单样本观察: 'border-line bg-[#f4f6f9] text-muted',
};

export function MethodLibrary({ embedded = false }: { embedded?: boolean } = {}) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyMulti, setOnlyMulti] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [activeTag, setActiveTag] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const p = await getMethodCards() as Payload;
      setData(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const rebuild = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await buildMethodCards() as Payload;
      setData(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : '归纳失败');
    } finally {
      setBusy(false);
    }
  };

  const cards = useMemo(() => {
    let list = data?.cards ?? [];
    if (onlyMulti) list = list.filter((c) => c.sampleCount >= 2);
    if (activeTag) list = list.filter((c) => (c.topicTags ?? []).includes(activeTag));
    const kw = keyword.trim();
    if (kw) {
      list = list.filter((c) =>
        [c.title, ...(c.topicTags ?? []), ...(c.conditions ?? []), ...c.reusablePatterns, ...c.framework]
          .join(' ').toLowerCase().includes(kw.toLowerCase()),
      );
    }
    return list;
  }, [data, onlyMulti, activeTag, keyword]);

  // 全部标签，按出现次数排
  const allTags = useMemo(() => {
    const freq = new Map<string, number>();
    for (const c of data?.cards ?? []) {
      for (const t of c.topicTags ?? []) freq.set(t, (freq.get(t) ?? 0) + 1);
    }
    return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [data]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className={embedded ? 'flex flex-wrap items-center justify-end gap-2' : 'flex flex-wrap items-end justify-between gap-3'}>
        {!embedded && (
          <div>
            <h1 className="section-heading">方法库</h1>
            <p className="mt-1 text-[12.5px] text-muted">
              从{reportCountText(data?.sourceReports)}归纳出可复用的方法。
              同一结构特征的多条视频归到一张卡，样本越多检验等级越高。
            </p>
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="flex h-8 items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={onlyMulti} onChange={(e) => setOnlyMulti(e.target.checked)} />
            只看多样本
          </label>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void rebuild()}>
            {busy ? '归纳中…' : '重新归纳'}
          </button>
        </div>
      </div>

      {/* 检索：关键词 + 标签 */}
      <div className="section-panel space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜方法：标签、条件、写法、框架里的词"
            className="h-8 w-full max-w-[320px] rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand"
          />
          {activeTag && (
            <button type="button" className="rounded border border-brand bg-brand/10 px-2 py-1 text-[11.5px] text-brand" onClick={() => setActiveTag('')}>
              标签：{activeTag} ✕
            </button>
          )}
          <span className="text-[11.5px] text-muted">共 {cards.length} 张</span>
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {allTags.map(([tag, n]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTag(activeTag === tag ? '' : tag)}
                className={`rounded border px-1.5 py-0.5 text-[11px] ${activeTag === tag ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted hover:text-ink'}`}
              >
                {tag}<span className="ml-1 opacity-60">{n}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

      {loading && <div className="section-panel text-[12.5px] text-muted">读取中…</div>}

      {!loading && data && !data.cardCount && (
        <div className="section-panel text-[12.5px] text-muted">
          还没有方法卡。先拆解几条视频，再点「重新归纳」。
        </div>
      )}

      {!loading && data && data.cardCount > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
            <span>{data.cardCount} 张卡 · 来自 {data.sourceReports} 份报告</span>
            {data.generatedAt && <span>· 归纳于 {new Date(data.generatedAt).toLocaleString()}</span>}
          </div>

          <div className="space-y-3">
            {cards.map((c) => {
              const open = openId === c.id;
              return (
                <div key={c.id} className="section-panel">
                  <button
                    type="button"
                    className="flex w-full flex-wrap items-start justify-between gap-2 text-left"
                    onClick={() => setOpenId(open ? null : c.id)}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-semibold">{c.title}</span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10.5px] ${STATUS_TONE[c.checkStatus]}`}>
                          {c.sampleCount} 条 · {c.checkStatus}
                        </span>
                        {c.avgTransferability != null && (
                          <span className="rounded border border-line bg-[#fafafa] px-1.5 py-0.5 text-[10.5px] text-muted">
                            迁移均分 {c.avgTransferability}
                          </span>
                        )}
                        {c.expressionTask && (
                          <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10.5px] text-blue-700">
                            {c.expressionTask}
                          </span>
                        )}
                      </div>
                      {(c.topicTags ?? []).length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(c.topicTags ?? []).map((t) => (
                            <span key={t} className="rounded bg-[#eef2ff] px-1.5 py-0.5 text-[10.5px] text-[#4c51bf]">{t}</span>
                          ))}
                        </div>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11.5px] text-muted">
                        {c.framework.map((f, i) => (
                          <span key={i} className="flex items-center gap-1">
                            {i > 0 && <span className="text-line">→</span>}
                            <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-ink/75">{f}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-muted">{open ? '收起' : '展开'}</span>
                  </button>

                  {/* 篇幅条：始终可见 */}
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
                    {c.blockWritings.map((b) => (
                      <span key={b.label} className="flex items-center gap-1">
                        <span className="text-ink/75">{b.label}</span>
                        <span className="tabular-nums text-muted">{(b.medianRatio * 100).toFixed(0)}%</span>
                      </span>
                    ))}
                  </div>

                  {open && (
                    <div className="mt-3 space-y-3 border-t border-line pt-3">
                      <section>
                        <h3 className="text-[12.5px] font-medium">各板块怎么写的</h3>
                        <ul className="mt-1 space-y-1.5">
                          {c.blockWritings.map((b) => (
                            <li key={b.label} className="text-[12px] leading-5">
                              <span className="font-medium">{b.label}</span>
                              <span className="ml-1 text-muted">占 {(b.medianRatio * 100).toFixed(0)}%</span>
                              {b.representative.length > 0 && (
                                <ul className="mt-0.5 list-disc pl-5 text-ink/80">
                                  {b.representative.map((r, i) => <li key={i}>{r}</li>)}
                                </ul>
                              )}
                            </li>
                          ))}
                        </ul>
                      </section>

                      {(c.conditions ?? []).length > 0 && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">使用条件（不满足就套不了）</h3>
                          <ul className="mt-1 list-disc space-y-1 pl-5 text-[12px] leading-5 text-ink/80">
                            {(c.conditions ?? []).map((x, i) => <li key={i}>{x}</li>)}
                          </ul>
                        </section>
                      )}

                      {(c.differences ?? []).length > 0 && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">样本之间的差异</h3>
                          <ul className="mt-1 list-disc space-y-1 pl-5 text-[12px] leading-5 text-ink/80">
                            {(c.differences ?? []).map((x, i) => <li key={i}>{x}</li>)}
                          </ul>
                        </section>
                      )}

                      {(c.blockShots ?? []).length > 0 && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">画面配合</h3>
                          <ul className="mt-1 space-y-1 text-[12px] leading-5">
                            {(c.blockShots ?? []).map((s, i) => (
                              <li key={i}>
                                <span className="font-medium">{s.label}</span>
                                <span className="ml-1 text-ink/80">{s.shot}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {c.screenStats && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">画面实测</h3>
                          <p className="mt-1 text-[11.5px] text-muted">
                            全片平均每分钟 {c.screenStats.cutsPerMin} 个切点 · 各板块：
                            {c.screenStats.blocks.map((b) => `${b.label} ${b.cutsPerMin}`).join(' / ')}
                          </p>
                          {c.screenStats.topOcr.length > 0 && (
                            <p className="mt-0.5 text-[11.5px] text-muted">屏上文字高频：{c.screenStats.topOcr.slice(0, 8).join('、')}</p>
                          )}
                        </section>
                      )}

                      {c.hookSamples.length > 0 && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">开头钩子样本</h3>
                          <ul className="mt-1 list-disc space-y-1 pl-5 text-[12px] leading-5 text-ink/80">
                            {c.hookSamples.map((h, i) => <li key={i}>{h}</li>)}
                          </ul>
                        </section>
                      )}

                      {c.reusablePatterns.length > 0 && (
                        <section>
                          <h3 className="text-[12.5px] font-medium">可复用套路</h3>
                          <ul className="mt-1 list-disc space-y-1 pl-5 text-[12px] leading-5 text-ink/80">
                            {c.reusablePatterns.map((p, i) => <li key={i}>{p}</li>)}
                          </ul>
                        </section>
                      )}

                      <section>
                        <h3 className="text-[12.5px] font-medium">来源（{c.sources.length} 条）</h3>
                        <ul className="mt-1 space-y-1 text-[11.5px]">
                          {c.sources.map((s) => (
                            <li key={s.itemId} className="flex flex-wrap items-baseline gap-2">
                              <span className="text-muted">#{s.itemId}</span>
                              <span className="min-w-0 flex-1 truncate text-ink/80" title={s.title}>{s.title}</span>
                              <span className="text-muted">{s.account}</span>
                              {s.transferability != null && <span className="text-muted">迁移 {s.transferability}</span>}
                              {s.commercial && <span className="text-muted">{s.commercial}</span>}
                            </li>
                          ))}
                        </ul>
                      </section>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function reportCountText(n?: number) {
  return n ? `${n} 份拆解报告` : '拆解报告';
}
