import { useEffect, useState } from 'react';
import { listItems, listReports, analyzeItem, hubHealth, artifactUrl } from '../lib/hub';
import { StructureBank, useScore } from './StructureBank';

/* 字段名与 crawler 返回保持一致（camelCase） */
type Metrics = { like?: number | null; comment?: number | null; collect?: number | null; share?: number | null };

type HubItem = {
  id: number;
  platform: string;
  platformId: string;
  accountName: string;
  title: string;
  url: string;
  publishedAt: string | null;
  isTop: boolean;
  isHot?: boolean;
  lifecycle?: string | null;
  cacheState?: string | null;
  analysisState?: string | null;
  metrics?: Metrics | null;
};

type HubItemPage = { items: HubItem[]; total: number };

type Segment = { label: string; start: number; end: number; note?: string };

type ReportBody = {
  summary?: string;
  structure?: string;
  hooks?: string[];
  reversals?: string[];
  cta?: string;
  reusablePatterns?: string[];
  adaptationSuggestions?: string[];
  risks?: string[];
};

type AnalysisReport = {
  id: number;
  itemId: number;
  version: number;
  layers: string;
  status: string;
  createdAt: string;
  segments?: Segment[];
  report?: ReportBody;
  degraded?: unknown[];
};

type ReportsResponse = { reports: AnalysisReport[]; latest: AnalysisReport | null };

const CACHE_LABEL: Record<string, string> = {
  cached: '已下载', downloading: '下载中', queued: '排队中', failed: '下载失败', none: '未下载',
};
const ANALYSIS_LABEL: Record<string, string> = {
  done: '已拆解', running: '拆解中', queued: '排队中', failed: '失败', none: '未拆解',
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

/** 段落：标题 + 条目列表；空内容不渲染 */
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
  const [filter, setFilter] = useState<'all' | 'analyzed' | 'hot'>('all');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [active, setActive] = useState<HubItem | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) { setItems([]); setTotal(0); return; }
      const params: Record<string, string | number> = { limit: 100, sort: 'heat' };
      if (filter === 'analyzed') params.analyzed = '1';
      if (filter === 'hot') params.hot = '1';
      if (keyword.trim()) params.q = keyword.trim();
      const page = await listItems(params) as HubItemPage;
      setItems(page.items ?? []);
      setTotal(page.total ?? (page.items ?? []).length);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [filter]);

  const openDetail = async (item: HubItem) => {
    setActive(item);
    setReport(null);
    setReportLoading(true);
    try {
      const data = await listReports(item.id) as ReportsResponse;
      setReport(data?.latest ?? null);
    } catch {
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  };

  const triggerAnalyze = async (item: HubItem) => {
    setAnalyzing(item.id);
    try {
      await analyzeItem(item.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '触发失败');
    } finally {
      setAnalyzing(null);
    }
  };

  const body = report?.report;
  const segments = report?.segments ?? [];
  const score = useScore(active?.id ?? null);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">视频拆解</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            真实采集库 · 数据来自本地 crawler 服务
            {online === false && <span className="ml-2 text-red-600">（服务未启动，先在该项目目录运行 npm start）</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void load(); }}
            placeholder="搜标题或账号"
            className="h-8 w-40 rounded-md border border-line bg-white px-2.5 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <button type="button" className="btn-secondary" onClick={() => void load()}>刷新</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="mr-2 flex rounded-md border border-line bg-white p-0.5">
          {([['list', '作品库'], ['bank', '结构银行']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              className={`rounded px-2.5 py-1 text-[12px] ${view === k ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}
            >{label}</button>
          ))}
        </div>
      </div>

      {view === 'bank' && <StructureBank />}

      {view === 'list' && (
      <>
      <div className="flex flex-wrap items-center gap-1.5">
        {([['all', '全部'], ['analyzed', '已拆解'], ['hot', '热门']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={filter === k ? 'btn-primary' : 'btn-secondary'}>{label}</button>
        ))}
        <span className="ml-1 text-[12px] text-muted">{loading ? '加载中…' : `共 ${total} 条，当前显示 ${items.length} 条`}</span>
      </div>

      {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

      <div className="section-panel overflow-x-auto p-0">
        <table className="w-full min-w-[880px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th className="px-3 py-2 font-medium">标题</th>
              <th className="px-3 py-2 font-medium">账号</th>
              <th className="px-3 py-2 font-medium">发布</th>
              <th className="px-3 py-2 font-medium">点赞</th>
              <th className="px-3 py-2 font-medium">下载</th>
              <th className="px-3 py-2 font-medium">拆解</th>
              <th className="px-3 py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-line/60 last:border-0 hover:bg-[#fafbfc]">
                <td className="max-w-[320px] px-3 py-2">
                  <div className="truncate" title={item.title}>{item.title || '(无标题)'}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {item.isTop && <Badge tone="blue">置顶</Badge>}
                    {item.isHot && <Badge tone="amber">热门</Badge>}
                    {item.lifecycle && <Badge>{item.lifecycle}</Badge>}
                  </div>
                </td>
                <td className="px-3 py-2 text-muted">{item.accountName || '—'}</td>
                <td className="px-3 py-2 text-muted">{item.publishedAt ? String(item.publishedAt).slice(0, 10) : '—'}</td>
                <td className="px-3 py-2 tabular-nums">{num(item.metrics?.like)}</td>
                <td className="px-3 py-2">
                  <Badge tone={item.cacheState === 'cached' ? 'green' : item.cacheState === 'failed' ? 'red' : 'gray'}>
                    {CACHE_LABEL[item.cacheState || 'none'] || item.cacheState}
                  </Badge>
                </td>
                <td className="px-3 py-2">
                  <Badge tone={item.analysisState === 'done' ? 'green' : item.analysisState === 'failed' ? 'red' : 'gray'}>
                    {ANALYSIS_LABEL[item.analysisState || 'none'] || item.analysisState}
                  </Badge>
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-secondary" onClick={() => void openDetail(item)}>看报告</button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={analyzing === item.id || item.cacheState !== 'cached'}
                      title={item.cacheState !== 'cached' ? '需要先下载视频' : '发起拆解'}
                      onClick={() => void triggerAnalyze(item)}
                    >{analyzing === item.id ? '触发中' : '拆解'}</button>
                  </div>
                </td>
              </tr>
            ))}
            {!items.length && !loading && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-muted">
                {online === false ? 'crawler 服务未启动' : '没有数据'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}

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

            {active.cacheState === 'cached' && (
              <img
                src={artifactUrl(active.id, 'cover')}
                alt="封面"
                className="mt-3 w-full rounded border border-line"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              />
            )}

            {reportLoading && <p className="mt-4 text-[12.5px] text-muted">读取报告…</p>}

            {!reportLoading && !report && (
              <div className="mt-4 text-[12.5px] text-muted">
                这条还没有拆解报告。
                {active.cacheState !== 'cached' && <span className="ml-1 text-amber-700">（需要先下载视频）</span>}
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
