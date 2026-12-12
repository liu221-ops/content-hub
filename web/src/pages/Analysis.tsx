import { useEffect, useMemo, useState } from 'react';
import {
  listItems, listReports, analyzeItem, hubHealth, artifactUrl, previewUrl,
  listAccounts, addManualItem, getMediaCache, saveMediaQuota, clearMediaCache,
} from '../lib/hub';
import { StructureBank, useScore } from './StructureBank';

/* 字段名与 crawler 返回保持一致（camelCase） */
type Metrics = { like?: number | null; comment?: number | null; collect?: number | null; share?: number | null };

type HubItem = {
  id: number;
  platform: string;
  platformId: string;
  accountId: number;
  accountName: string;
  title: string;
  url: string;
  publishedAt: string | null;
  isTop: boolean;
  isHot?: boolean;
  lifecycle?: string | null;
  monitorState?: string | null;
  monitorDaysLeft?: number | null;
  cacheState?: string | null;
  analysisState?: string | null;
  detailFetchedAt?: string | null;
  relativeHeat?: number | null;
  artifacts?: string[] | null;
  metrics?: Metrics | null;
};

type HubItemPage = { items: HubItem[]; total: number };
type Account = { id: number; name: string };
type Cache = { bytes: number; files: number; quotaBytes: number; quotaGb: number; queue?: { queued: number; working: boolean } };

type Segment = { label: string; start: number; end: number; note?: string };
type ReportBody = {
  summary?: string; structure?: string; hooks?: string[]; reversals?: string[];
  cta?: string; reusablePatterns?: string[]; adaptationSuggestions?: string[]; risks?: string[];
};
type AnalysisReport = {
  id: number; itemId: number; version: number; layers: string; status: string;
  createdAt: string; segments?: Segment[]; report?: ReportBody; degraded?: unknown[];
};
type ReportsResponse = { reports: AnalysisReport[]; latest: AnalysisReport | null };

const CACHE_LABEL: Record<string, string> = {
  cached: '已缓存', downloading: '下载中', queued: '排队中', failed: '下载失败', none: '未缓存',
};
const ANALYSIS_LABEL: Record<string, string> = {
  done: '已分析', running: '分析中', queued: '排队中', failed: '失败', none: '未分析',
};

function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'red' | 'blue' | 'amber' }) {
  const cls = {
    gray: 'border-line bg-[#f4f6f9] text-muted',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-600',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
    blue: 'border-brand/30 bg-brand/10 text-brand',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

const num = (n?: number | null) => (n == null ? '—' : n >= 10000 ? `${(n / 10000).toFixed(1)}w` : String(n));
const shortTime = (s?: string | null) => {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s).slice(0, 16);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(2);

function Block({ title, tone, items, text }: { title: string; tone?: 'amber'; items?: string[]; text?: string }) {
  const hasItems = Array.isArray(items) && items.length > 0;
  if (!hasItems && !text) return null;
  return (
    <section>
      <h3 className={`text-[13px] font-medium ${tone === 'amber' ? 'text-amber-700' : ''}`}>{title}</h3>
      {text && <p className="mt-1 text-[12.5px] leading-6 text-ink/85">{text}</p>}
      {hasItems && (
        <ul className="mt-1 list-disc space-y-1 pl-4 text-[12.5px] leading-6 text-ink/85">
          {items!.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </section>
  );
}

export function Analysis() {
  const [view, setView] = useState<'list' | 'bank'>('list');
  const [online, setOnline] = useState<boolean | null>(null);

  const [items, setItems] = useState<HubItem[]>([]);
  const [total, setTotal] = useState(0);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cache, setCache] = useState<Cache | null>(null);

  const [tab, setTab] = useState<'hot' | 'all' | 'analyzed'>('all');
  const [accountId, setAccountId] = useState('');
  const [monitor, setMonitor] = useState('');
  const [sort, setSort] = useState<'published' | 'heat'>('published');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaDraft, setQuotaDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [active, setActive] = useState<HubItem | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [playing, setPlaying] = useState<HubItem | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) { setItems([]); setTotal(0); return; }
      const params: Record<string, string | number> = { limit: 200, sort };
      if (tab === 'hot') params.hot = '1';
      if (tab === 'analyzed') params.analyzed = '1';
      if (accountId) params.accountId = accountId;
      if (monitor) params.monitor = monitor;
      if (appliedKeyword) params.q = appliedKeyword;

      const [page, acc, c] = await Promise.all([
        listItems(params) as Promise<HubItemPage>,
        listAccounts() as Promise<Account[]>,
        getMediaCache() as Promise<Cache>,
      ]);
      setItems(page.items ?? []);
      setTotal(page.total ?? (page.items ?? []).length);
      setAccounts(acc ?? []);
      setCache(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab, accountId, monitor, sort, appliedKeyword]);

  const openDetail = async (item: HubItem) => {
    setActive(item);
    setReport(null);
    setReportLoading(true);
    try {
      const data = await listReports(item.id) as ReportsResponse;
      setReport(data?.latest ?? null);
    } catch { setReport(null); }
    finally { setReportLoading(false); }
  };

  const body = report?.report;
  const segments = report?.segments ?? [];
  const score = useScore(active?.id ?? null);

  const quotaUsedPct = useMemo(
    () => (cache && cache.quotaBytes ? Math.min((cache.bytes / cache.quotaBytes) * 100, 100) : 0),
    [cache],
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">视频拆解</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            真实采集库 · 数据来自本地 crawler 服务
            {online === false && <span className="ml-2 text-red-600">（服务未启动）</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setAppliedKeyword(keyword.trim()); }}
            placeholder="搜索标题 / 账号"
            className="h-8 w-44 rounded-md border border-line bg-white px-2.5 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <button type="button" className="btn-secondary" onClick={() => void load()}>{loading ? '刷新中…' : '刷新'}</button>
        </div>
      </div>

      <div className="flex rounded-md border border-line bg-white p-0.5 w-fit">
        {([['list', '作品库'], ['bank', '结构银行']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setView(k)}
            className={`rounded px-3 py-1 text-[12.5px] ${view === k ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}
          >{label}</button>
        ))}
      </div>

      {view === 'bank' && <StructureBank />}

      {view === 'list' && (
        <>
          {/* 媒体缓存 */}
          {cache && (
            <div className="section-panel">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-[13.5px] font-semibold">媒体缓存</h2>
                <span className="rounded-full border border-line bg-[#f4f6f9] px-2 py-0.5 text-[11.5px] text-muted">
                  {gb(cache.bytes)} GB / {cache.quotaGb} GB · {cache.files} 个文件
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#eef1f5]">
                <div className="h-full rounded-full bg-brand" style={{ width: `${quotaUsedPct}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  value={quotaDraft}
                  onChange={(e) => setQuotaDraft(e.target.value)}
                  placeholder={String(cache.quotaGb)}
                  className="h-8 w-24 rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!quotaDraft.trim()}
                  onClick={async () => {
                    const g = Number(quotaDraft);
                    if (!g) return;
                    try { const c = await saveMediaQuota(g) as Cache; setCache(c); setQuotaDraft(''); }
                    catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
                  }}
                >保存配额</button>
                <button
                  type="button"
                  className="ml-auto text-[12px] text-red-600 hover:underline"
                  onClick={async () => {
                    if (!window.confirm('清空全部缓存视频？已生成的报告不受影响。')) return;
                    try { const c = await clearMediaCache() as Cache; setCache(c); await load(); }
                    catch (e) { setError(e instanceof Error ? e.message : '清空失败'); }
                  }}
                >一键清空</button>
              </div>
              <p className="mt-1.5 text-[11.5px] text-muted">缓存仅供本机分析参考，不可用于发布；超出配额按最近最少使用淘汰，补分析时未命中会重新下载。</p>
            </div>
          )}

          {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

          {/* 视图 + 筛选 */}
          <div className="section-panel flex flex-wrap items-center gap-2">
            <div className="flex gap-0.5 border-b-[1.5px] border-transparent">
              {([['hot', '爆款作品'], ['all', '全部作品'], ['analyzed', '已分析']] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`border-b-2 px-2.5 py-1.5 text-[12.5px] ${tab === k ? 'border-brand font-medium text-brand' : 'border-transparent text-muted hover:text-ink'}`}
                >{label}</button>
              ))}
            </div>

            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="">账号</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>

            <select value={monitor} onChange={(e) => setMonitor(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="">监控状态</option>
              <option value="monitoring">监控中</option>
              <option value="removed">已移除</option>
            </select>

            <select value={sort} onChange={(e) => setSort(e.target.value as 'published' | 'heat')} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="published">发布时间</option>
              <option value="heat">热度</option>
            </select>

            <span className="text-[12px] text-muted">共 {total} 条</span>

            <button
              type="button"
              className="btn-primary ml-auto"
              disabled={busy === 'add-manual'}
              onClick={async () => {
                const url = window.prompt('粘贴视频链接');
                if (!url?.trim()) return;
                setBusy('add-manual');
                try { await addManualItem(url.trim()); await load(); }
                catch (e) { setError(e instanceof Error ? e.message : '添加失败'); }
                finally { setBusy(null); }
              }}
            >{busy === 'add-manual' ? '添加中…' : '添加视频'}</button>
          </div>

          {/* 表格 */}
          <div className="section-panel overflow-x-auto p-0">
            <table className="w-full min-w-[1180px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="px-3 py-2 font-medium">作品</th>
                  <th className="px-3 py-2 font-medium">账号</th>
                  <th className="px-3 py-2 font-medium">发布时间</th>
                  <th className="px-3 py-2 font-medium">赞/评/藏/转</th>
                  <th className="px-3 py-2 font-medium">相对热度</th>
                  <th className="px-3 py-2 font-medium">详情抓取</th>
                  <th className="px-3 py-2 font-medium">监控</th>
                  <th className="px-3 py-2 font-medium">分析状态</th>
                  <th className="px-3 py-2 font-medium">缓存</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-line/60 last:border-0 hover:bg-[#fafbfc]">
                    <td className="max-w-[300px] px-3 py-2">
                      <a href={item.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-brand hover:underline" title={item.title}>
                        {item.title || '(无标题)'}
                      </a>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {item.isHot && <Badge tone="amber">热门</Badge>}
                        {item.isTop && <Badge tone="blue">置顶</Badge>}
                        {item.lifecycle && item.lifecycle !== 'normal' && <Badge>{item.lifecycle}</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted">{item.accountName || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted">{shortTime(item.publishedAt)}</td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                      {num(item.metrics?.like)}/{num(item.metrics?.comment)}/{num(item.metrics?.collect)}/{num(item.metrics?.share)}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {item.relativeHeat == null ? '—' : (
                        <span className={item.relativeHeat >= 3 ? 'font-medium text-amber-600' : item.relativeHeat >= 1.5 ? 'text-emerald-600' : 'text-muted'}>
                          {item.relativeHeat.toFixed(1)}×
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted">{shortTime(item.detailFetchedAt)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {item.monitorState === 'monitoring'
                        ? <Badge tone="green">{`监控中${item.monitorDaysLeft != null ? ` · 剩余 ${item.monitorDaysLeft} 天` : ''}`}</Badge>
                        : item.monitorState === 'removed'
                          ? <Badge>已移除</Badge>
                          : <span className="text-muted">—</span>}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={item.analysisState === 'done' ? 'green' : item.analysisState === 'failed' ? 'red' : 'gray'}>
                        {ANALYSIS_LABEL[item.analysisState || 'none'] || item.analysisState}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={item.cacheState === 'cached' ? 'green' : item.cacheState === 'failed' ? 'red' : 'gray'}>
                        {CACHE_LABEL[item.cacheState || 'none'] || item.cacheState}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11.5px]">
                        <button type="button" className="text-brand hover:underline" disabled={item.cacheState !== 'cached'} onClick={() => setPlaying(item)}>播放</button>
                        {(item.artifacts ?? []).includes('cover') && (
                          <a href={artifactUrl(item.id, 'cover')} target="_blank" rel="noreferrer" className="text-brand hover:underline">封面</a>
                        )}
                        {(item.artifacts ?? []).includes('first10s') && (
                          <a href={artifactUrl(item.id, 'first10s')} target="_blank" rel="noreferrer" className="text-brand hover:underline">前10秒</a>
                        )}
                        <button type="button" className="text-brand hover:underline" onClick={() => void openDetail(item)}>看报告</button>
                        <button
                          type="button"
                          className="text-muted hover:text-ink"
                          disabled={busy === 'an-' + item.id || item.cacheState !== 'cached'}
                          onClick={async () => {
                            setBusy('an-' + item.id);
                            try { await analyzeItem(item.id); await load(); }
                            catch (e) { setError(e instanceof Error ? e.message : '触发失败'); }
                            finally { setBusy(null); }
                          }}
                        >{busy === 'an-' + item.id ? '触发中' : '分析'}</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!items.length && !loading && (
                  <tr><td colSpan={10} className="px-3 py-10 text-center text-muted">
                    {online === false ? 'crawler 服务未启动' : '没有符合条件的作品'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* 播放 */}
      {playing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setPlaying(null)}>
          <div className="w-full max-w-[420px]" onClick={(e) => e.stopPropagation()}>
            <video src={previewUrl(playing.id)} controls autoPlay className="w-full rounded-lg bg-black" />
            <div className="mt-2 flex items-center justify-between text-[12px] text-white/80">
              <span className="line-clamp-1">{playing.title}</span>
              <button type="button" className="shrink-0 rounded border border-white/30 px-2 py-0.5" onClick={() => setPlaying(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {/* 报告抽屉 */}
      {active && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setActive(null)}>
          <div className="h-full w-full max-w-[600px] overflow-y-auto bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[15px] font-semibold leading-6">{active.title}</h2>
              <button type="button" className="btn-secondary shrink-0" onClick={() => setActive(null)}>关闭</button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
              <span>{active.accountName}</span>
              <span>赞 {num(active.metrics?.like)} / 评 {num(active.metrics?.comment)} / 藏 {num(active.metrics?.collect)}</span>
              {report && <Badge tone="blue">{report.layers}</Badge>}
            </div>

            {score && (
              <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
                <span className={`rounded border px-2 py-0.5 ${
                  score.heat == null ? 'border-line bg-[#f4f6f9] text-muted'
                    : score.heat >= 3 ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : score.heat >= 1.5 ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-line bg-[#f4f6f9] text-muted'
                }`}>
                  {score.heat == null ? '热度：缺数据' : `热度 ${score.heat}× · ${score.heatNote}`}
                </span>
                <span className="rounded border border-line bg-[#fafafa] px-2 py-0.5 text-muted">
                  {score.segments} 段{score.segPerMin ? ` · ${score.segPerMin} 段/分` : ''}
                </span>
                <span className="rounded border border-line bg-[#fafafa] px-2 py-0.5 text-muted">
                  套路 {score.patterns} 条{score.risks ? ` · 待复核 ${score.risks}` : ''}
                </span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {active.cacheState === 'cached' && (
                <button type="button" className="btn-secondary" onClick={() => { setActive(null); setPlaying(active); }}>播放</button>
              )}
              {(active.artifacts ?? []).includes('cover') && (
                <a href={artifactUrl(active.id, 'cover')} target="_blank" rel="noreferrer" className="btn-secondary">封面</a>
              )}
              {(active.artifacts ?? []).includes('first10s') && (
                <a href={artifactUrl(active.id, 'first10s')} target="_blank" rel="noreferrer" className="btn-secondary">前10秒</a>
              )}
              <a href={active.url} target="_blank" rel="noreferrer" className="btn-secondary">原视频</a>
            </div>

            {reportLoading && <p className="mt-4 text-[12.5px] text-muted">读取报告…</p>}

            {!reportLoading && !report && (
              <div className="mt-4 text-[12.5px] text-muted">
                这条还没有分析报告。
                {active.cacheState !== 'cached' && <span className="ml-1 text-amber-700">（需要先缓存视频）</span>}
              </div>
            )}

            {!reportLoading && report && (
              <div className="mt-4 space-y-4">
                <Block title="一句话结论" text={body?.summary} />
                <Block title="结构脉络" text={body?.structure} />
                {segments.length > 0 && (
                  <section>
                    <h3 className="text-[13px] font-medium">结构分段</h3>
                    <ul className="mt-1.5 space-y-1.5">
                      {segments.map((s, i) => (
                        <li key={i} className="flex flex-wrap items-baseline gap-2 text-[12.5px]">
                          <span className="w-[72px] shrink-0 tabular-nums text-muted">{Math.round(s.start)}–{Math.round(s.end)}s</span>
                          <Badge tone="blue">{s.label}</Badge>
                          <span className="min-w-0 flex-1 text-ink/80">{s.note}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <Block title="开头钩子" items={body?.hooks} />
                <Block title="反转点" items={body?.reversals} />
                <Block title="收尾与引导" text={body?.cta} />
                <Block title="可复用套路" items={body?.reusablePatterns} />
                <Block title="换选题怎么用" items={body?.adaptationSuggestions} />
                <Block title="待复核" tone="amber" items={body?.risks} />
                <p className="pt-1 text-[11.5px] text-muted">
                  {report.layers} · v{report.version} · {report.status}
                  {report.degraded?.length ? ` · 降级 ${report.degraded.length} 项` : ''}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
