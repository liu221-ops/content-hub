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

export function MethodLibrary() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyMulti, setOnlyMulti] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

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
    const list = data?.cards ?? [];
    return onlyMulti ? list.filter((c) => c.sampleCount >= 2) : list;
  }, [data, onlyMulti]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">方法库</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            从已拆解的{videoOrReport(data?.sourceReports)}归纳出可复用的方法。
            同一结构特征的多条视频归到一张卡，样本越多检验等级越高。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            <input type="checkbox" checked={onlyMulti} onChange={(e) => setOnlyMulti(e.target.checked)} />
            只看多样本
          </label>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void rebuild()}>
            {busy ? '归纳中…' : '重新归纳'}
          </button>
        </div>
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
                      </div>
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

function videoOrReport(n?: number) {
  return n ? `${n} 份拆解报告` : '拆解报告';
}
