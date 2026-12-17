import { useEffect, useMemo, useState } from 'react';
import {
  listItems, listReports, analyzeItem, hubHealth, artifactUrl, previewUrl, getItem,
  listAccounts, addManualItem, getMediaCache, saveMediaQuota, clearMediaCache,
  listFeedback, addFeedback, patchTranscript, rebuildMethodCards, type FeedbackItem,
} from '../lib/hub';
import { StructureBank, useScore } from './StructureBank';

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
  /** 商单判定（来自最近一版报告） */
  commercial?: string | null;
  /** 可迁移性分数 */
  transferability?: number | null;
};

type HubItemPage = { items: HubItem[]; total: number };
type Account = { id: number; name: string };
type Cache = { bytes: number; files: number; quotaBytes: number; quotaGb: number };

type Segment = {
  label: string; start: number; end: number; note?: string;
  chars?: number; ratio?: number; quote?: string; shot?: string;
};

type CommercialVerdict = {
  verdict: '无' | '疑似' | '待确认';
  confidence: number;
  evidence: string[];
  reason: string;
};

type Transferability = {
  score: number;
  level: '低' | '中' | '高';
  reasons: string[];
  requirements: string[];
  calibrated?: boolean;
  tier?: 'A' | 'B' | 'C' | 'D';
  calibrationNote?: string;
};

type TimelineRow = {
  start: number; end: number; label: string; note: string; text: string;
  cuts: number; ocr: string[]; energyAvg: number | null; energyPeak: number | null;
};

type Timeline = {
  durationSec: number;
  signals: { transcript: number; cuts: number; ocr: number; energy: number; degraded: string[] };
  rows: TimelineRow[];
};

type ValidationEntry = {
  id: string;
  group: string;
  status: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
  evidence: string[];
};
type Validation = {
  checkedAt: string;
  items: ValidationEntry[];
  summary: { pass: number; warn: number; fail: number; skip: number };
  method?: { rules: string[]; model: string[] };
};

type ScreenTypes = {
  dominant: string;
  distribution: { type: string; count: number; share: number }[];
  samples: { timeSec: number; type: string; note: string }[];
  model?: string;
};

type ReportBody = {
  summary?: string; structure?: string; hooks?: string[]; reversals?: string[];
  cta?: string; reusablePatterns?: string[]; adaptationSuggestions?: string[]; risks?: string[];
  commercial?: CommercialVerdict | null;
  transferability?: Transferability | null;
  timeline?: Timeline | null;
  validation?: Validation | null;
  screenTypes?: ScreenTypes | null;
};
type AnalysisReport = {
  id: number; itemId: number; version: number; layers: string; status: string;
  createdAt: string; segments?: Segment[]; report?: ReportBody; degraded?: unknown[];
  /** 转写结果（人工校订改的就是这里） */
  transcript?: { segments?: { start: number; end: number; text: string }[]; editedAt?: string; editedCount?: number };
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

/** 报告板块外框：可折叠，标题行常驻，展开后才是正文 */
function Fold({ title, meta, tone, defaultOpen = true, children }: {
  title: string;
  meta?: string;
  tone?: 'amber';
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-lg border border-line/70">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-[#f5f6f8] px-2.5 py-2 text-left hover:bg-[#eef1f5]"
      >
        <span className="w-3 shrink-0 text-[10px] text-muted">{open ? '▾' : '▸'}</span>
        <span className={`text-[14px] font-semibold text-ink ${tone === 'amber' ? 'text-amber-700' : ''}`}>{title}</span>
        {meta && <span className="ml-auto shrink-0 text-[11.5px] text-muted">{meta}</span>}
      </button>
      {open && <div className="border-t border-line/60 px-2.5 py-2">{children}</div>}
    </section>
  );
}

function Block({ title, tone, items, text, defaultOpen = true }: {
  title: string; tone?: 'amber'; items?: string[]; text?: string; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const hasItems = Array.isArray(items) && items.length > 0;
  if (!hasItems && !text) return null;
  return (
    <section className="overflow-hidden rounded-lg border border-line/70">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-[#f5f6f8] px-2.5 py-2 text-left hover:bg-[#eef1f5]"
      >
        <span className="w-3 shrink-0 text-[10px] text-muted">{open ? '▾' : '▸'}</span>
        <span className={`text-[14px] font-semibold text-ink ${tone === 'amber' ? 'text-amber-700' : ''}`}>{title}</span>
        {hasItems && <span className="ml-auto shrink-0 text-[11.5px] text-muted">{items!.length} 条</span>}
      </button>
      {open && (
        <div className="border-t border-line/60 px-2.5 py-2">
          {text && <p className="text-[13px] leading-[22px] text-ink/80">{text}</p>}
          {hasItems && (
            <ul className="list-disc space-y-1.5 pl-4 text-[13px] leading-[22px] text-ink/80">{items!.map((t, i) => <li key={i}>{t}</li>)}</ul>
          )}
        </div>
      )}
    </section>
  );
}

export function Analysis({ initialItemId, initialQuery }: { initialItemId?: number | null; initialQuery?: { q: string; at: number } | null }) {
  const [view, setView] = useState<'list' | 'bank'>('list');
  const [mode, setMode] = useState<'study' | 'ops'>('study');
  const [online, setOnline] = useState<boolean | null>(null);

  const [items, setItems] = useState<HubItem[]>([]);
  const [total, setTotal] = useState(0);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cache, setCache] = useState<Cache | null>(null);

  const [tab, setTab] = useState<'hot' | 'all' | 'analyzed'>('all');
  const [accountId, setAccountId] = useState('');
  const [monitor, setMonitor] = useState('');
  const [commercial, setCommercial] = useState('');
  const [sort, setSort] = useState<'published' | 'heat'>('published');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');

  // 展示列：列表默认列太多，允许自行勾选（作品、操作两列固定保留）
  const [colsOpen, setColsOpen] = useState(false);
  const [showCols, setShowCols] = useState({
    account: true,
    published: true,
    metrics: false,
    heat: true,
    commercial: false,
    transfer: false,
    detail: false,
    monitor: false,
    analysis: true,
    cache: false,
  });
  const toggleCol = (key: keyof typeof showCols) => setShowCols((prev) => ({ ...prev, [key]: !prev[key] }));

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quotaDraft, setQuotaDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [active, setActive] = useState<HubItem | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  // 报告分段标注
  const [reportFeedback, setReportFeedback] = useState<Record<number, FeedbackItem[]>>({});
  const [annotatingSeg, setAnnotatingSeg] = useState<string | null>(null);
  const [segText, setSegText] = useState('');
  const [segVerdict, setSegVerdict] = useState<'好' | '不好' | '待改'>('不好');
  const [segBusy, setSegBusy] = useState(false);

  // 转写人工校订
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingTranscript, setSavingTranscript] = useState(false);

  // 打开某条时载入它的标注
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await listFeedback({ targetId: String(active.id) }) as { items: FeedbackItem[] };
        if (!cancelled) {
          setReportFeedback((prev) => ({ ...prev, [active.id]: (r.items ?? []).filter((x) => x.targetType === 'report') }));
        }
      } catch { /* 没标注就算了 */ }
    })();
    return () => { cancelled = true; };
  }, [active]);
  const [playing, setPlaying] = useState<HubItem | null>(null);
  const [drawerTab, setDrawerTab] = useState<'report' | 'timeline' | 'raw'>('report');
  // 报告板块折叠：null = 各板块用默认值；true/false = 全部展开/收起后强制统一
  const [foldAll, setFoldAll] = useState<boolean | null>(null);
  const [foldVersion, setFoldVersion] = useState(0);
  const setAllFolds = (open: boolean) => {
    setFoldAll(open);
    setFoldVersion((value) => value + 1);
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) { setItems([]); setTotal(0); return; }
      const params: Record<string, string | number> = { limit: 200, sort };
      if (tab === 'hot') params.hot = '1';
      if (tab === 'analyzed') params.analyzed = '1';
      if (accountId) params.accountId = accountId;
      if (monitor) params.monitor = monitor;
      if (commercial) params.commercial = commercial;
      if (appliedKeyword) params.q = appliedKeyword;

      const [found, acc, c] = await Promise.all([
        listItems(params) as Promise<HubItemPage>,
        listAccounts() as Promise<Account[]>,
        getMediaCache() as Promise<Cache>,
      ]);
      let page = found;
      // 关键词太细（比如整句话）会搜不到，退一步先把全部作品摆出来
      if (appliedKeyword && !(page.items ?? []).length) {
        const relaxed = { ...params };
        delete relaxed.q;
        const all = await listItems(relaxed) as HubItemPage;
        if ((all.items ?? []).length) {
          page = all;
          setNotice(`没有标题匹配「${appliedKeyword}」的作品，下面是库里现有的样本，可按热度排序再看。`);
        }
      }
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

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab, accountId, monitor, commercial, sort, appliedKeyword]);

  // 从首页「查看相似爆款」带关键词进来：回到作品库并按关键词筛
  useEffect(() => {
    if (!initialQuery?.q) return;
    setView('list');
    setKeyword(initialQuery.q);
    setAppliedKeyword(initialQuery.q.trim());
  }, [initialQuery]);

  const loadReport = async (item: HubItem): Promise<AnalysisReport | null> => {
    try {
      const data = await listReports(item.id) as ReportsResponse;
      return data?.latest ?? null;
    } catch { return null; }
  };

  const openDetail = async (item: HubItem) => {
    setActive(item);
    setReport(null);
    setReportLoading(true);
    setReport(await loadReport(item));
    setReportLoading(false);
  };

  // 从首页轮播 / 内容资产点进来时，自动打开对应作品的报告抽屉
  useEffect(() => {
    if (!initialItemId) return;
    let cancelled = false;
    (async () => {
      try {
        const item = await getItem(initialItemId) as HubItem;
        if (!cancelled && item) void openDetail(item);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '打开作品失败');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialItemId]);

  /** 把这条作品并入方法卡：重建会读所有最新拆解报告，单条样本会标「单样本观察」 */
  const fileToMethodCards = async (item: HubItem) => {
    setBusy('card-' + item.id);
    try {
      const result = await rebuildMethodCards() as { cards?: unknown[] };
      setError(null);
      window.alert(`已并入方法库：重建后共 ${result?.cards?.length ?? 0} 张卡。\n去「方法工作台 → 方法库」查看。`);
    } catch (e) {
      setError(e instanceof Error ? `入库失败：${e.message}` : '入库失败');
    } finally {
      setBusy(null);
    }
  };

  const body = report?.report;
  const segments = report?.segments ?? [];
  const score = useScore(active?.id ?? null);

  const quotaUsedPct = useMemo(
    () => (cache && cache.quotaBytes ? Math.min((cache.bytes / cache.quotaBytes) * 100, 100) : 0),
    [cache],
  );

  const opsOnly = mode === 'ops';

  const colOptions: { key: keyof typeof showCols; label: string }[] = [
    { key: 'account', label: '账号' },
    { key: 'published', label: '发布' },
    { key: 'heat', label: '相对热度' },
    { key: 'commercial', label: '商单' },
    { key: 'transfer', label: '迁移' },
    { key: 'analysis', label: '分析状态' },
    ...(opsOnly
      ? [
          { key: 'metrics' as const, label: '赞/评/藏/转' },
          { key: 'detail' as const, label: '详情抓取' },
          { key: 'monitor' as const, label: '监控' },
          { key: 'cache' as const, label: '缓存' },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="section-heading">
            视频拆解
            {online === false && <span className="ml-2 text-[12px] font-normal text-red-600">（服务未启动）</span>}
          </h1>

          <div className="flex h-8 w-fit rounded-md border border-line bg-white p-0.5">
            {([['list', '作品库'], ['bank', '结构银行']] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setView(k)}
                className={`h-full rounded px-3 text-[12.5px] ${view === k ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}
              >{label}</button>
            ))}
          </div>

          {view === 'list' && (
            <div className="flex h-8 w-fit rounded-md border border-line bg-white p-0.5">
              {([['study', '对标视图'], ['ops', '运维视图']] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMode(k)}
                  className={`h-full rounded px-3 text-[12.5px] ${mode === k ? 'bg-[#303847] text-white' : 'text-muted hover:text-ink'}`}
                >{label}</button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setAppliedKeyword(keyword.trim()); }}
            placeholder="搜索标题 / 账号"
            className="h-8 w-44 rounded-md border border-line bg-white px-2.5 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <button type="button" className="btn-secondary h-8" onClick={() => void load()}>{loading ? '刷新中…' : '刷新'}</button>
        </div>
      </div>

      {view === 'list' && (
        <p className="-mt-2 text-[11.5px] text-muted">
          {mode === 'study' ? '对标视图：看别人的结构，一键入库成方法卡' : '运维视图：缓存、监控、抓取状态'}
        </p>
      )}

      {view === 'bank' && <StructureBank />}

      {view === 'list' && (
        <>
          {/* 媒体缓存：只在运维视图显示 */}
          {opsOnly && cache && (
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
            </div>
          )}

          {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}
          {notice && <div className="rounded-md border border-amber-300/50 bg-amber-50 px-3 py-2 text-[12px] text-amber-700">{notice}</div>}

          <div className="section-panel flex flex-wrap items-center gap-2">
            <div className="flex gap-0.5">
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

            {opsOnly && (
              <select value={monitor} onChange={(e) => setMonitor(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
                <option value="">监控状态</option>
                <option value="monitoring">监控中</option>
                <option value="removed">已移除</option>
              </select>
            )}

            <select value={commercial} onChange={(e) => setCommercial(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="">商单</option>
              <option value="疑似">疑似</option>
              <option value="无">无</option>
              <option value="待确认">待确认</option>
              <option value="none">未判定</option>
            </select>

            <select value={sort} onChange={(e) => setSort(e.target.value as 'published' | 'heat')} className="h-8 rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="published">发布时间</option>
              <option value="heat">热度</option>
            </select>

            <span className="text-[12px] text-muted">共 {total} 条</span>

            <div className="relative">
              <button
                type="button"
                className="btn-secondary h-8 px-2 text-[12px]"
                aria-expanded={colsOpen}
                onClick={() => setColsOpen((value) => !value)}
              >
                展示列
              </button>
              {colsOpen && (
                <div className="absolute right-0 top-full z-20 mt-1 w-[180px] rounded-md border border-line bg-white p-2 shadow-lg">
                  {colOptions.map(({ key, label }) => (
                    <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-1 text-[12px] text-ink hover:bg-[#f4f6f9]">
                      <input type="checkbox" checked={showCols[key]} onChange={() => toggleCol(key)} />
                      {label}
                    </label>
                  ))}
                  <p className="mt-1 border-t border-line/70 px-1 pt-1 text-[10.5px] text-muted">作品、操作两列固定显示</p>
                </div>
              )}
            </div>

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

          <div className="section-panel overflow-x-auto p-0">
            <table className={`w-full border-collapse text-[12px] ${opsOnly ? 'min-w-[1200px]' : 'min-w-[860px]'}`}>
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="px-3 py-2 font-medium">作品</th>
                  {showCols.account && <th className="px-3 py-2 font-medium">账号</th>}
                  {showCols.published && <th className="px-3 py-2 font-medium">发布</th>}
                  {opsOnly && showCols.metrics && <th className="px-3 py-2 font-medium">赞/评/藏/转</th>}
                  {showCols.heat && <th className="px-3 py-2 font-medium">相对热度</th>}
                  {showCols.commercial && <th className="px-3 py-2 font-medium">商单</th>}
                  {showCols.transfer && <th className="px-3 py-2 font-medium">迁移</th>}
                  {opsOnly && showCols.detail && <th className="px-3 py-2 font-medium">详情抓取</th>}
                  {opsOnly && showCols.monitor && <th className="px-3 py-2 font-medium">监控</th>}
                  {showCols.analysis && <th className="px-3 py-2 font-medium">分析状态</th>}
                  {opsOnly && showCols.cache && <th className="px-3 py-2 font-medium">缓存</th>}
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-line/60 last:border-0 hover:bg-[#fafbfc]">
                    <td className="max-w-[320px] px-3 py-2">
                      <a href={item.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-brand hover:underline" title={item.title}>
                        {item.title || '(无标题)'}
                      </a>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {item.isHot && <Badge tone="amber">热门</Badge>}
                        {item.isTop && <Badge tone="blue">置顶</Badge>}
                        {item.lifecycle && item.lifecycle !== 'normal' && <Badge>{item.lifecycle}</Badge>}
                      </div>
                    </td>
                    {showCols.account && <td className="px-3 py-2 text-muted">{item.accountName || '—'}</td>}
                    {showCols.published && <td className="px-3 py-2 whitespace-nowrap text-muted">{shortTime(item.publishedAt)}</td>}
                    {opsOnly && showCols.metrics && (
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                        {num(item.metrics?.like)}/{num(item.metrics?.comment)}/{num(item.metrics?.collect)}/{num(item.metrics?.share)}
                      </td>
                    )}
                    {showCols.heat && (
                      <td className="px-3 py-2 tabular-nums">
                        {item.relativeHeat == null ? '—' : (
                          <span className={item.relativeHeat >= 3 ? 'font-medium text-amber-600' : item.relativeHeat >= 1.5 ? 'text-emerald-600' : 'text-muted'}>
                            {item.relativeHeat.toFixed(1)}×
                          </span>
                        )}
                      </td>
                    )}
                    {showCols.commercial && (
                      <td className="px-3 py-2">
                        {item.commercial ? (
                          <Badge tone={item.commercial === '疑似' ? 'amber' : item.commercial === '无' ? 'green' : 'gray'}>{item.commercial}</Badge>
                        ) : <span className="text-muted">—</span>}
                      </td>
                    )}
                    {showCols.transfer && (
                      <td className="px-3 py-2 tabular-nums">
                        {item.transferability == null ? <span className="text-muted">—</span> : (
                          <span className={item.transferability >= 70 ? 'text-emerald-600' : item.transferability < 55 ? 'text-muted' : ''}>{item.transferability}</span>
                        )}
                      </td>
                    )}
                    {opsOnly && showCols.detail && <td className="px-3 py-2 whitespace-nowrap text-muted">{shortTime(item.detailFetchedAt)}</td>}
                    {opsOnly && showCols.monitor && (
                      <td className="px-3 py-2 whitespace-nowrap">
                        {item.monitorState === 'monitoring'
                          ? <Badge tone="green">{`监控中${item.monitorDaysLeft != null ? ` · 剩余 ${item.monitorDaysLeft} 天` : ''}`}</Badge>
                          : item.monitorState === 'removed'
                            ? <Badge>已移除</Badge>
                            : <span className="text-muted">—</span>}
                      </td>
                    )}
                    {showCols.analysis && (
                      <td className="px-3 py-2">
                        <Badge tone={item.analysisState === 'done' ? 'green' : item.analysisState === 'failed' ? 'red' : 'gray'}>
                          {ANALYSIS_LABEL[item.analysisState || 'none'] || item.analysisState}
                        </Badge>
                      </td>
                    )}
                    {opsOnly && showCols.cache && (
                      <td className="px-3 py-2">
                        <Badge tone={item.cacheState === 'cached' ? 'green' : item.cacheState === 'failed' ? 'red' : 'gray'}>
                          {CACHE_LABEL[item.cacheState || 'none'] || item.cacheState}
                        </Badge>
                      </td>
                    )}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11.5px]">
                        <button type="button" className="text-brand hover:underline" onClick={() => void openDetail(item)}>看报告</button>
                        {!opsOnly && (
                          <button
                            type="button"
                            className="text-brand hover:underline disabled:text-muted"
                            disabled={busy === 'card-' + item.id || item.analysisState !== 'done'}
                            title={item.analysisState !== 'done' ? '需要先分析' : '把这条并入方法卡'}
                            onClick={() => void fileToMethodCards(item)}
                          >{busy === 'card-' + item.id ? '入库中' : '入库成方法卡'}</button>
                        )}
                        <button type="button" className="text-brand hover:underline" disabled={item.cacheState !== 'cached'} onClick={() => setPlaying(item)}>播放</button>
                        {(item.artifacts ?? []).includes('cover') && (
                          <a href={artifactUrl(item.id, 'cover')} target="_blank" rel="noreferrer" className="text-brand hover:underline">封面</a>
                        )}
                        {(item.artifacts ?? []).includes('first10s') && (
                          <a href={artifactUrl(item.id, 'first10s')} target="_blank" rel="noreferrer" className="text-brand hover:underline">前10秒</a>
                        )}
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
                  <tr><td colSpan={opsOnly ? 10 : 6} className="px-3 py-10 text-center text-muted">
                    {online === false ? 'crawler 服务未启动' : '没有符合条件的作品'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {playing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setPlaying(null)}>
          <div className="w-full max-w-[420px]" onClick={(e) => e.stopPropagation()}>
            <video src={previewUrl(playing.id)} controls autoPlay className="w-full rounded-lg bg-black" />
            <div className="mt-2 flex items-center justify-between gap-3 text-[12px] text-white/80">
              <span className="line-clamp-1">{playing.title}</span>
              <button type="button" className="shrink-0 rounded border border-white/30 px-2 py-0.5" onClick={() => setPlaying(null)}>关闭</button>
            </div>
          </div>
        </div>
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

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                disabled={!active || !report || busy === 'card-' + active.id}
                onClick={async () => {
                  if (!active) return;
                  await fileToMethodCards(active);
                }}
              >{busy === 'card-' + active.id ? '入库中…' : '入库成方法卡'}</button>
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

            {!reportLoading && report && (() => {
              const commercial = body?.commercial ?? null;
              const transfer = body?.transferability ?? null;
              const timeline = body?.timeline ?? null;
              const commercialTone = commercial?.verdict === '疑似' ? 'amber' : commercial?.verdict === '待确认' ? 'gray' : 'green';
              return (
                <div className="mt-4 space-y-4">
                  {/* 商单判定 + 可迁移性：报告头必须有 */}
                  <div className="flex flex-wrap gap-2 text-[11.5px]">
                    <span className={`rounded border px-2 py-0.5 ${
                      commercialTone === 'amber' ? 'border-amber-200 bg-amber-50 text-amber-700'
                        : commercialTone === 'green' ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-line bg-[#f4f6f9] text-muted'
                    }`}>
                      商单：{commercial ? `${commercial.verdict}（置信 ${commercial.confidence}）` : '本次未产出'}
                    </span>
                    <span className={`rounded border px-2 py-0.5 ${
                      transfer ? (transfer.level === '高' ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : transfer.level === '中' ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : 'border-line bg-[#f4f6f9] text-muted') : 'border-line bg-[#f4f6f9] text-muted'
                    }`}>
                      可迁移性：{transfer ? `${transfer.score} 分（${transfer.level}）` : '本次未产出'}
                    </span>
                    <span className="rounded border border-line bg-[#fafafa] px-2 py-0.5 text-muted">
                      {report.layers} · v{report.version}
                    </span>
                  </div>

                  {/* 三页签 */}
                  <div className="flex gap-0.5 border-b border-line">
                    {([['report', '拆解报告'], ['timeline', '时间轴信号'], ['raw', '原始物料']] as const).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setDrawerTab(k)}
                        className={`border-b-2 px-2.5 py-1.5 text-[12.5px] ${drawerTab === k ? 'border-brand font-medium text-brand' : 'border-transparent text-muted hover:text-ink'}`}
                      >{label}</button>
                    ))}
                  </div>

                  {drawerTab === 'report' && (
                    <div className="space-y-4" key={foldVersion}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-muted">每个板块可单独折叠，点标题行展开/收起。</p>
                        <div className="flex items-center gap-1.5">
                          <button type="button" className="btn-secondary h-7 px-2 text-[11px]" onClick={() => setAllFolds(true)}>全部展开</button>
                          <button type="button" className="btn-secondary h-7 px-2 text-[11px]" onClick={() => setAllFolds(false)}>全部收起</button>
                        </div>
                      </div>
                      <Block title="一句话结论" text={body?.summary} defaultOpen={foldAll ?? true} />
                      <Block title="结构脉络" text={body?.structure} defaultOpen={foldAll ?? true} />

                      {body?.screenTypes && (
                        <Fold title="画面类型" meta={`主导 ${body.screenTypes.dominant}`} defaultOpen={foldAll ?? true}>
                          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">主导：{body.screenTypes.dominant}</span>
                            {body.screenTypes.distribution.map((d) => (
                              <span key={d.type} className="rounded border border-line px-1.5 py-0.5 text-muted">
                                {d.type} {Math.round(d.share * 100)}%
                              </span>
                            ))}
                          </div>
                          <ul className="mt-1 space-y-0.5 text-[11.5px] text-muted">
                            {body.screenTypes.samples.map((s, i) => (
                              <li key={i}><span className="tabular-nums">{s.timeSec}s</span> {s.type}：{s.note}</li>
                            ))}
                          </ul>
                        </Fold>
                      )}

                      {body?.validation && (
                        <Fold
                          title="逐层校验"
                          meta={`通过 ${body.validation.summary.pass} · 提醒 ${body.validation.summary.warn}${body.validation.summary.fail > 0 ? ` · 不成立 ${body.validation.summary.fail}` : ''}${body.validation.summary.skip > 0 ? ` · 跳过 ${body.validation.summary.skip}` : ''}`}
                          defaultOpen={foldAll ?? false}
                        >
                          <ul className="space-y-1.5">
                            {body.validation.items.map((v) => (
                              <li key={v.id} className="rounded-md border border-line/70 p-2">
                                <div className="flex flex-wrap items-baseline gap-1.5 text-[12px]">
                                  <Badge tone={v.status === 'pass' ? 'green' : v.status === 'fail' ? 'red' : v.status === 'skip' ? 'gray' : 'amber'}>
                                    {v.status === 'pass' ? '通过' : v.status === 'fail' ? '不成立' : v.status === 'skip' ? '跳过' : '提醒'}
                                  </Badge>
                                  <span className="font-medium">{v.group}</span>
                                </div>
                                <p className="mt-1 text-[12px] leading-5 text-ink/80">{v.detail}</p>
                                {v.evidence.length > 0 && (
                                  <ul className="mt-1 list-disc pl-4 text-[11.5px] leading-5 text-muted">
                                    {v.evidence.map((e, k) => <li key={k}>{e}</li>)}
                                  </ul>
                                )}
                              </li>
                            ))}
                          </ul>
                        </Fold>
                      )}

                      {segments.length > 0 && (
                        <Fold title="结构分段与篇幅" meta={`${segments.length} 段`} defaultOpen={foldAll ?? false}>
                          <ul className="space-y-2">
                            {segments.map((s, i) => {
                              const key = `${active.id}::${s.label}::${i}`;
                              const notes = (reportFeedback[active.id] ?? []).filter((f) => f.blockLabel === key.split('::').slice(1).join('::'));
                              return (
                                <li key={i} className="rounded-md border border-line/70 p-2">
                                  <div className="flex flex-wrap items-baseline gap-2 text-[12.5px]">
                                    <span className="w-[70px] shrink-0 tabular-nums text-muted">{s.start.toFixed(1)}–{s.end.toFixed(1)}s</span>
                                    <Badge tone="blue">{s.label}</Badge>
                                    {s.chars != null && <span className="tabular-nums text-ink">{s.chars} 字</span>}
                                    {s.ratio != null && <span className="tabular-nums text-muted">{(s.ratio * 100).toFixed(1)}%</span>}
                                    <button
                                      type="button"
                                      className="ml-auto text-[11.5px] text-brand hover:underline"
                                      onClick={() => {
                                        setAnnotatingSeg(annotatingSeg === key ? null : key);
                                        setSegText('');
                                        setSegVerdict('不好');
                                      }}
                                    >{annotatingSeg === key ? '取消' : '标注'}</button>
                                  </div>
                                  {s.note && <p className="mt-1 text-[12px] leading-5 text-ink/80">{s.note}</p>}
                                  {s.quote && (
                                    <p className="mt-1 border-l-2 border-line pl-2 text-[11.5px] leading-5 text-muted">
                                      原话：{s.quote.slice(0, 120)}
                                    </p>
                                  )}
                                  {s.shot && (
                                    <p className="mt-1 border-l-2 border-blue-200 pl-2 text-[11.5px] leading-5 text-ink/70">
                                      画面：{s.shot}
                                    </p>
                                  )}

                                  {notes.map((f) => (
                                    <div key={f.id} className="mt-1.5 rounded border border-line/70 bg-[#fafafa] px-2 py-1 text-[11.5px]">
                                      <span className={`mr-1.5 rounded px-1 py-0.5 text-[10.5px] ${
                                        f.verdict === '好' ? 'bg-emerald-50 text-emerald-700'
                                          : f.verdict === '不好' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                                      }`}>{f.verdict}</span>
                                      <span className="text-ink/80">{f.comment}</span>
                                    </div>
                                  ))}

                                  {annotatingSeg === key && (
                                    <div className="mt-1.5 rounded border border-brand/40 bg-brand/[0.03] p-2">
                                      <div className="flex items-center gap-1.5">
                                        {(['好', '不好', '待改'] as const).map((v) => (
                                          <button key={v} type="button" onClick={() => setSegVerdict(v)}
                                            className={`rounded border px-2 py-0.5 text-[11px] ${segVerdict === v ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted'}`}>
                                            {v}
                                          </button>
                                        ))}
                                      </div>
                                      <textarea
                                        value={segText}
                                        onChange={(e) => setSegText(e.target.value)}
                                        rows={2}
                                        placeholder="这段分析哪里准 / 哪里不准，应该怎么改"
                                        className="mt-1.5 w-full rounded border border-line bg-white px-2 py-1.5 text-[12px] leading-5 outline-none focus:border-brand"
                                      />
                                      <div className="mt-1 flex items-center gap-2">
                                        <button
                                          type="button"
                                          className="btn-primary"
                                          disabled={segBusy || !segText.trim()}
                                          onClick={async () => {
                                            setSegBusy(true);
                                            try {
                                              const item = await addFeedback({
                                                targetType: 'report',
                                                targetId: String(active.id),
                                                cardId: null,
                                                blockLabel: key.split('::').slice(1).join('::'),
                                                verdict: segVerdict,
                                                comment: segText.trim(),
                                              }) as FeedbackItem;
                                              setReportFeedback((prev) => ({ ...prev, [active.id]: [item, ...(prev[active.id] ?? [])] }));
                                              setAnnotatingSeg(null);
                                              setSegText('');
                                            } catch (e) {
                                              setError(e instanceof Error ? e.message : '保存失败');
                                            } finally { setSegBusy(false); }
                                          }}
                                        >{segBusy ? '保存中…' : '保存标注'}</button>
                                        <span className="text-[10.5px] text-muted">标注会记录下来，用于后续复核这段拆解是否准确</span>
                                      </div>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </Fold>
                      )}

                      {commercial && (
                        <Block title="商单判定依据" items={[commercial.reason, ...commercial.evidence].filter(Boolean)} defaultOpen={foldAll ?? true} />
                      )}
                      {transfer && (
                        <>
                          <Block title="可迁移性：为什么" items={transfer.reasons} defaultOpen={foldAll ?? true} />
                          <Block title="复用前需要什么" items={transfer.requirements} defaultOpen={foldAll ?? true} />
                          {transfer.calibrationNote && (
                            <Block title="校准依据（相对排序）" text={transfer.calibrationNote} defaultOpen={foldAll ?? true} />
                          )}
                        </>
                      )}

                      <Block title="开头钩子" items={body?.hooks} defaultOpen={foldAll ?? true} />
                      <Block title="反转点" items={body?.reversals} defaultOpen={foldAll ?? true} />
                      <Block title="收尾与引导" text={body?.cta} defaultOpen={foldAll ?? true} />
                      <Block title="可复用套路" items={body?.reusablePatterns} defaultOpen={foldAll ?? false} />
                      <Block title="换选题怎么用" items={body?.adaptationSuggestions} defaultOpen={foldAll ?? true} />
                      <Block title="待复核" tone="amber" items={body?.risks} defaultOpen={foldAll ?? true} />
                    </div>
                  )}

                  {drawerTab === 'timeline' && (
                    <div className="space-y-2">
                      {!timeline && <p className="text-[12.5px] text-muted">这份报告没有时间轴数据（生成时还没做这个能力，可重新分析生成）。</p>}
                      {timeline && (
                        <>
                          <p className="text-[11.5px] text-muted">
                            时长 {timeline.durationSec}s · 转写 {timeline.signals.transcript} 条 · 切点 {timeline.signals.cuts} 个 ·
                            OCR {timeline.signals.ocr} 条 · 能量 {timeline.signals.energy} 点
                            {timeline.signals.degraded.length > 0 && ` · 降级：${timeline.signals.degraded.join('、')}`}
                          </p>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[520px] border-collapse text-[11.5px]">
                              <thead>
                                <tr className="border-b border-line text-left text-muted">
                                  <th className="py-1 pr-2 font-medium">段</th>
                                  <th className="py-1 pr-2 font-medium">时间</th>
                                  <th className="py-1 pr-2 font-medium">切点</th>
                                  <th className="py-1 pr-2 font-medium">能量</th>
                                  <th className="py-1 font-medium">屏上文字</th>
                                </tr>
                              </thead>
                              <tbody>
                                {timeline.rows.map((r, i) => (
                                  <tr key={i} className="border-b border-line/50 align-top last:border-0">
                                    <td className="py-1.5 pr-2"><Badge tone="blue">{r.label}</Badge></td>
                                    <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums text-muted">{r.start}–{r.end}s</td>
                                    <td className="py-1.5 pr-2 tabular-nums">{r.cuts}</td>
                                    <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums text-muted">
                                      {r.energyAvg == null ? '—' : `${r.energyAvg.toFixed(3)}`}
                                      {r.energyPeak != null && <span className="text-[10.5px]"> /峰 {r.energyPeak.toFixed(3)}</span>}
                                    </td>
                                    <td className="py-1.5 text-ink/75">{r.ocr.length ? r.ocr.join(' / ') : '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {drawerTab === 'raw' && (
                    <div className="space-y-3">
                      <p className="text-[11.5px] text-muted">缓存状态：{CACHE_LABEL[active.cacheState || 'none'] || active.cacheState || '—'}</p>
                      {active.cacheState === 'cached' && (
                        <img src={artifactUrl(active.id, 'cover')} alt="封面" className="w-full rounded border border-line" />
                      )}
                      <div className="flex flex-wrap gap-2">
                        {(active.artifacts ?? []).includes('first10s') && (
                          <a href={artifactUrl(active.id, 'first10s')} target="_blank" rel="noreferrer" className="btn-secondary">前10秒片段</a>
                        )}
                        {active.cacheState === 'cached' && (
                          <a href={previewUrl(active.id)} target="_blank" rel="noreferrer" className="btn-secondary">原视频</a>
                        )}
                        <a href={active.url} target="_blank" rel="noreferrer" className="btn-secondary">抖音页面</a>
                      </div>
                      <p className="text-[11.5px] text-muted">
                        {active.platform} · {active.platformId} · 抓取于 {shortTime(active.detailFetchedAt)}
                      </p>

                      {/* 转写人工校订：讨论稿要求「校正重要词句」 */}
                      {(report?.transcript?.segments?.length ?? 0) > 0 && (
                        <section>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="text-[12.5px] font-medium">转写文稿（可校订）</h3>
                            <span className="text-[11px] text-muted">
                              {report!.transcript!.segments!.length} 段
                              {report!.transcript!.editedCount ? ` · 已校订 ${report!.transcript!.editedCount} 处` : ''}
                            </span>
                          </div>
                          <ul className="mt-1.5 max-h-[320px] space-y-1 overflow-y-auto">
                            {report!.transcript!.segments!.map((t, i) => (
                              <li key={i} className="rounded border border-line/70 p-1.5">
                                <div className="flex items-baseline gap-2 text-[11px] text-muted">
                                  <span className="tabular-nums">{t.start.toFixed(1)}–{t.end.toFixed(1)}s</span>
                                  {editingIdx !== i && (
                                    <button
                                      type="button"
                                      className="ml-auto text-brand hover:underline"
                                      onClick={() => { setEditingIdx(i); setEditingText(t.text); }}
                                    >校订</button>
                                  )}
                                </div>
                                {editingIdx === i ? (
                                  <div className="mt-1">
                                    <textarea
                                      value={editingText}
                                      onChange={(e) => setEditingText(e.target.value)}
                                      rows={2}
                                      className="w-full rounded border border-line bg-white px-2 py-1 text-[12px] leading-5 outline-none focus:border-brand"
                                    />
                                    <div className="mt-1 flex items-center gap-2">
                                      <button
                                        type="button"
                                        className="btn-primary"
                                        disabled={savingTranscript || editingText === t.text}
                                        onClick={async () => {
                                          if (!report?.id) return;
                                          setSavingTranscript(true);
                                          try {
                                            await patchTranscript(report.id, [{ index: i, text: editingText }]);
                                            setReport((prev) => {
                                              if (!prev?.transcript?.segments) return prev;
                                              const segs = prev.transcript.segments.map((x, k) => (k === i ? { ...x, text: editingText } : x));
                                              return { ...prev, transcript: { ...prev.transcript, segments: segs, editedCount: (prev.transcript.editedCount ?? 0) + 1 } };
                                            });
                                            setEditingIdx(null);
                                          } catch (e) {
                                            setError(e instanceof Error ? e.message : '保存失败');
                                          } finally { setSavingTranscript(false); }
                                        }}
                                      >{savingTranscript ? '保存中…' : '保存'}</button>
                                      <button type="button" className="btn-secondary" onClick={() => setEditingIdx(null)}>取消</button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="mt-0.5 text-[12px] leading-5 text-ink/80">{t.text || '（空）'}</p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
