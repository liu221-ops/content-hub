import { useEffect, useState } from 'react';
import { listItems, listReports, analyzeItem, hubHealth, artifactUrl } from '../lib/hub';

type HubItem = {
  id: number;
  platform: string;
  platform_id: string;
  title: string;
  url: string;
  published_at: string | null;
  is_top: boolean;
  lifecycle: string | null;
  cache_state: string | null;
  analysis_state: string | null;
  monitor_state?: string | null;
};

type HubItemPage = { items: HubItem[]; total: number };

type Report = {
  id: number;
  item_id: number;
  version: number;
  layers: string;
  status: string;
  report_json?: string;
  segments_json?: string;
};

const STATE_LABEL: Record<string, string> = {
  cached: '已下载',
  failed: '下载失败',
  none: '未下载',
  downloading: '下载中',
  queued: '排队中',
};

function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'red' | 'blue' }) {
  const cls = {
    gray: 'border-line bg-[#f4f6f9] text-muted',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-600',
    blue: 'border-brand/30 bg-brand/10 text-brand',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

export function Analysis() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [items, setItems] = useState<HubItem[]>([]);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<'all' | 'analyzed' | 'downloaded'>('all');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [active, setActive] = useState<HubItem | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportLoading, setReportLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) { setItems([]); setTotal(0); return; }
      const params: Record<string, string | number> = { limit: 60 };
      if (filter === 'analyzed') params.analyzed = '1';
      if (keyword.trim()) params.q = keyword.trim();
      if (filter === 'downloaded') params.monitor = 'all';
      const page = await listItems(params) as HubItemPage;
      let list = page.items ?? [];
      if (filter === 'downloaded') list = list.filter(i => i.cache_state === 'cached');
      setItems(list);
      setTotal(page.total ?? list.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [filter]);

  const openDetail = async (item: HubItem) => {
    setActive(item);
    setReports([]);
    setReportLoading(true);
    try {
      const list = await listReports(item.id) as Report[];
      setReports(list ?? []);
    } catch {
      setReports([]);
    } finally {
      setReportLoading(false);
    }
  };

  const latest = reports[0];
  let reportContent: Record<string, unknown> | null = null;
  let segments: { label: string; start: number; end: number; note?: string }[] = [];
  if (latest?.report_json) { try { reportContent = JSON.parse(latest.report_json); } catch { } }
  if (latest?.segments_json) { try { segments = JSON.parse(latest.segments_json); } catch { } }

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
        {([['all', '全部'], ['analyzed', '已拆解'], ['downloaded', '已下载']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={filter === k ? 'btn-primary' : 'btn-secondary'}
          >{label}</button>
        ))}
        <span className="ml-1 text-[12px] text-muted">
          {loading ? '加载中…' : `共 ${total} 条，当前显示 ${items.length} 条`}
        </span>
      </div>

      {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

      <div className="section-panel overflow-x-auto p-0">
        <table className="w-full min-w-[720px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th className="px-3 py-2 font-medium">标题</th>
              <th className="px-3 py-2 font-medium">发布时间</th>
              <th className="px-3 py-2 font-medium">下载</th>
              <th className="px-3 py-2 font-medium">拆解</th>
              <th className="px-3 py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-line/60 last:border-0 hover:bg-[#fafbfc]">
                <td className="max-w-[380px] px-3 py-2">
                  <div className="truncate" title={item.title}>{item.title || '(无标题)'}</div>
                  {item.is_top && <Badge tone="blue">置顶</Badge>}
                </td>
                <td className="px-3 py-2 text-muted">{item.published_at ? item.published_at.slice(0, 10) : '—'}</td>
                <td className="px-3 py-2">
                  {item.cache_state === 'cached'
                    ? <Badge tone="green">已下载</Badge>
                    : <Badge tone={item.cache_state === 'failed' ? 'red' : 'gray'}>{STATE_LABEL[item.cache_state || 'none'] || item.cache_state || '—'}</Badge>}
                </td>
                <td className="px-3 py-2">
                  {item.analysis_state === 'done'
                    ? <Badge tone="green">已拆解</Badge>
                    : item.analysis_state === 'failed'
                      ? <Badge tone="red">失败</Badge>
                      : <Badge>{item.analysis_state === 'queued' ? '排队中' : '未拆解'}</Badge>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-secondary" onClick={() => void openDetail(item)}>看报告</button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={async () => { try { await analyzeItem(item.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : '触发失败'); } }}
                    >拆解</button>
                  </div>
                </td>
              </tr>
            ))}
            {!items.length && !loading && (
              <tr><td colSpan={5} className="px-3 py-8 text-center text-muted">
                {online === false ? 'crawler 服务未启动' : '没有数据，先去「抓取管理」加一个账号'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {active && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setActive(null)}>
          <div className="h-full w-full max-w-[560px] overflow-y-auto bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[15px] font-semibold leading-6">{active.title}</h2>
              <button type="button" className="btn-secondary" onClick={() => setActive(null)}>关闭</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[11.5px] text-muted">
              <span>{active.platform} · {active.platform_id}</span>
              {active.published_at && <span>发布 {active.published_at.slice(0, 10)}</span>}
              {latest && <Badge tone="blue">{latest.layers}</Badge>}
            </div>

            {active.cache_state === 'cached' && (
              <img src={artifactUrl(active.id, 'cover')} alt="封面" className="mt-3 w-full rounded border border-line" />
            )}

            {reportLoading && <p className="mt-4 text-[12.5px] text-muted">读取报告…</p>}

            {!reportLoading && !latest && (
              <p className="mt-4 text-[12.5px] text-muted">这条还没有拆解报告。点列表里的「拆解」触发。</p>
            )}

            {latest && (
              <div className="mt-4 space-y-3">
                {typeof reportContent?.summary === 'string' && (
                  <div>
                    <h3 className="text-[13px] font-medium">一句话结论</h3>
                    <p className="mt-1 text-[12.5px] leading-6 text-ink/85">{reportContent.summary}</p>
                  </div>
                )}

                {segments.length > 0 && (
                  <div>
                    <h3 className="text-[13px] font-medium">结构分段</h3>
                    <ul className="mt-1 space-y-1">
                      {segments.map((s, i) => (
                        <li key={i} className="flex gap-2 text-[12.5px]">
                          <span className="w-[76px] shrink-0 text-muted">{Math.round(s.start)}–{Math.round(s.end)}s</span>
                          <Badge tone="blue">{s.label}</Badge>
                          <span className="text-ink/80">{s.note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(reportContent?.hooks) && (reportContent!.hooks as string[]).length > 0 && (
                  <div>
                    <h3 className="text-[13px] font-medium">开头钩子</h3>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-6 text-ink/85">
                      {(reportContent!.hooks as string[]).map((h, i) => <li key={i}>{h}</li>)}
                    </ul>
                  </div>
                )}

                {Array.isArray(reportContent?.reusablePatterns) && (reportContent!.reusablePatterns as string[]).length > 0 && (
                  <div>
                    <h3 className="text-[13px] font-medium">可复用套路</h3>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-6 text-ink/85">
                      {(reportContent!.reusablePatterns as string[]).map((h, i) => <li key={i}>{h}</li>)}
                    </ul>
                  </div>
                )}

                {Array.isArray(reportContent?.risks) && (reportContent!.risks as string[]).length > 0 && (
                  <div>
                    <h3 className="text-[13px] font-medium text-amber-700">待复核</h3>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-6 text-ink/80">
                      {(reportContent!.risks as string[]).map((h, i) => <li key={i}>{h}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
