import { useEffect, useState } from 'react';
import {
  listAccounts, addAccount, removeAccount, collectAccount,
  listRuns, getEnv, getChromeStatus, openChromeLogin, hubHealth,
} from '../lib/hub';

type Account = {
  id: number;
  platform: string;
  platformId: string;
  name: string;
  url: string;
  followers: number | null;
  domain: string | null;
  source: string;
  baselineLikes: number | null;
  postsPerWeek: number | null;
  collectFreqPerDay: number | null;
  enabled: boolean;
  lastSuccessAt: string | null;
  createdAt: string;
};

type Run = {
  id: number;
  accountId: number;
  accountName: string;
  source: string;
  status: string;
  items: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};

type EnvInfo = {
  node?: { version: string; ok: boolean };
  chrome?: { path: string; source: string };
  ffmpeg?: { path: string; source: string };
  python?: { path: string; version: string };
  cdpPort?: number;
  dataDir?: string;
};

type ChromeStatus = {
  running?: boolean;
  login?: { loggedIn?: boolean; blocked?: boolean } | null;
};

const fmtNum = (n?: number | null) => (n == null ? '—' : n >= 10000 ? `${(n / 10000).toFixed(1)}w` : String(n));
const fmtTime = (s?: string | null) => {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s).slice(0, 16);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'red' | 'amber' }) {
  const cls = {
    gray: 'border-line bg-[#f4f6f9] text-muted',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-600',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

export function Collection() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [env, setEnv] = useState<EnvInfo | null>(null);
  const [chrome, setChrome] = useState<ChromeStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | 'add' | null>(null);

  const [url, setUrl] = useState('');
  const [domain, setDomain] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) return;
      const [acc, run, e, c] = await Promise.allSettled([
        listAccounts(), listRuns(), getEnv(), getChromeStatus(),
      ]);
      if (acc.status === 'fulfilled') setAccounts((acc.value as Account[]) ?? []);
      if (run.status === 'fulfilled') setRuns((run.value as Run[]) ?? []);
      if (e.status === 'fulfilled') setEnv(e.value as EnvInfo);
      if (c.status === 'fulfilled') setChrome(c.value as ChromeStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const submitAdd = async () => {
    if (!url.trim()) return;
    setBusy('add');
    setError(null);
    try {
      await addAccount(url.trim());
      setUrl('');
      setDomain('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '添加失败');
    } finally {
      setBusy(null);
    }
  };

  const doCollect = async (acc: Account) => {
    setBusy(acc.id);
    setError(null);
    try {
      await collectAccount(acc.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '采集失败');
    } finally {
      setBusy(null);
    }
  };

  const login = chrome?.login;
  const loginLabel = !login ? '未检测' : login.blocked ? '风控/验证码' : login.loggedIn ? '已登录' : '未登录';
  const loginTone = !login ? 'gray' : login.blocked ? 'red' : login.loggedIn ? 'green' : 'amber';

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">抓取管理</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            账号库、采集执行与环境状态 · 数据来自本地 crawler 服务
            {online === false && <span className="ml-2 text-red-600">（服务未启动）</span>}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => void load()}>{loading ? '刷新中…' : '刷新'}</button>
      </div>

      {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

      {/* 环境 + 登录态 */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="section-panel">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[13.5px] font-semibold">专用 Chrome（登录态）</h2>
            <Badge tone={chrome?.running ? 'green' : 'gray'}>{chrome?.running ? '已启动' : '未启动'}</Badge>
            <Badge tone={loginTone as 'gray'}>{`抖音 ${loginLabel}`}</Badge>
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-muted">
            登录在宿主机弹出的 Chrome 窗口完成。采集只读公开页面，串行队列 + 随机抖动。
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={async () => { try { await openChromeLogin(); await load(); } catch (e) { setError(e instanceof Error ? e.message : '打开失败'); } }}
            >打开登录页</button>
            <button type="button" className="btn-secondary" onClick={() => void load()}>刷新状态</button>
          </div>
        </div>

        <div className="section-panel">
          <h2 className="text-[13.5px] font-semibold">环境</h2>
          <ul className="mt-1.5 space-y-1 text-[12px]">
            {[
              ['Node', env?.node?.version, env?.node?.ok],
              ['Chrome', env?.chrome?.path, Boolean(env?.chrome?.path)],
              ['FFmpeg', env?.ffmpeg?.path, Boolean(env?.ffmpeg?.path)],
              ['Python', env?.python ? `${env.python.version} · ${env.python.path}` : undefined, Boolean(env?.python?.path)],
            ].map(([label, value, ok]) => (
              <li key={String(label)} className="flex flex-wrap items-baseline gap-2">
                <span className="w-14 shrink-0 font-medium text-ink">{label}</span>
                <Badge tone={ok ? 'green' : 'amber'}>{ok ? '可用' : '缺失'}</Badge>
                <span className="min-w-0 flex-1 truncate text-muted" title={String(value ?? '')}>{value || '—'}</span>
              </li>
            ))}
          </ul>
          {env?.cdpPort && <p className="mt-1.5 text-[11.5px] text-muted">调试端口 {env.cdpPort} · 数据目录 {env.dataDir}</p>}
        </div>
      </div>

      {/* 添加账号 */}
      <div className="section-panel">
        <h2 className="text-[13.5px] font-semibold">添加账号</h2>
        <p className="mt-1 text-[12px] text-muted">粘贴主页链接或分享口令；领域可留空。</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.douyin.com/user/... 或 v.douyin.com/..."
            className="h-8 min-w-[260px] flex-1 rounded-md border border-line bg-white px-2.5 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <input
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="领域（选填）"
            className="h-8 w-32 rounded-md border border-line bg-white px-2.5 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <button type="button" className="btn-primary" disabled={busy === 'add' || !url.trim()} onClick={() => void submitAdd()}>
            {busy === 'add' ? '添加中…' : '添加'}
          </button>
        </div>
      </div>

      {/* 账号库 */}
      <div className="section-panel overflow-x-auto p-0">
        <div className="flex items-center justify-between px-4 py-2.5">
          <h2 className="text-[13.5px] font-semibold">账号库</h2>
          <span className="text-[12px] text-muted">{accounts.length} 个</span>
        </div>
        <table className="w-full min-w-[900px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-y border-line text-left text-muted">
              <th className="px-3 py-2 font-medium">账号</th>
              <th className="px-3 py-2 font-medium">粉丝</th>
              <th className="px-3 py-2 font-medium">基线（中位赞）</th>
              <th className="px-3 py-2 font-medium">频率</th>
              <th className="px-3 py-2 font-medium">最近成功</th>
              <th className="px-3 py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className="border-b border-line/60 last:border-0 hover:bg-[#fafbfc]">
                <td className="max-w-[280px] px-3 py-2">
                  <div className="truncate font-medium" title={a.name}>{a.name}</div>
                  <div className="truncate text-[11.5px] text-muted" title={a.url}>{a.domain || a.platformId}</div>
                </td>
                <td className="px-3 py-2 tabular-nums">{fmtNum(a.followers)}</td>
                <td className="px-3 py-2 tabular-nums">{fmtNum(a.baselineLikes)}</td>
                <td className="px-3 py-2 text-muted">{a.collectFreqPerDay ? `${a.collectFreqPerDay} 次/日` : '—'}</td>
                <td className="px-3 py-2 text-muted">{fmtTime(a.lastSuccessAt)}</td>
                <td className="px-3 py-2">
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-secondary" disabled={busy === a.id} onClick={() => void doCollect(a)}>
                      {busy === a.id ? '采集中…' : '采集'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary text-red-600"
                      onClick={async () => {
                        if (!window.confirm(`删除账号「${a.name}」？已采集的作品会保留。`)) return;
                        try { await removeAccount(a.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : '删除失败'); }
                      }}
                    >删除</button>
                  </div>
                </td>
              </tr>
            ))}
            {!accounts.length && !loading && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted">
                {online === false ? 'crawler 服务未启动' : '还没有账号，先在上面添加一个'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 采集记录 */}
      <div className="section-panel overflow-x-auto p-0">
        <div className="flex items-center justify-between px-4 py-2.5">
          <h2 className="text-[13.5px] font-semibold">采集记录</h2>
          <span className="text-[12px] text-muted">{runs.length} 条</span>
        </div>
        <table className="w-full min-w-[820px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-y border-line text-left text-muted">
              <th className="px-3 py-2 font-medium">时间</th>
              <th className="px-3 py-2 font-medium">账号</th>
              <th className="px-3 py-2 font-medium">来源</th>
              <th className="px-3 py-2 font-medium">状态</th>
              <th className="px-3 py-2 font-medium">作品数</th>
              <th className="px-3 py-2 font-medium">说明</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-b border-line/60 last:border-0">
                <td className="px-3 py-2 whitespace-nowrap text-muted">{fmtTime(r.startedAt)}</td>
                <td className="px-3 py-2">{r.accountName}</td>
                <td className="px-3 py-2 text-muted">{r.source === 'manual' ? '手动' : r.source}</td>
                <td className="px-3 py-2">
                  <Badge tone={r.status === 'success' ? 'green' : r.status === 'failed' ? 'red' : 'amber'}>{r.status}</Badge>
                </td>
                <td className="px-3 py-2 tabular-nums">{r.items ?? '—'}</td>
                <td className="max-w-[300px] px-3 py-2 text-red-600">
                  <span className="line-clamp-2" title={r.error || ''}>{r.error || ''}</span>
                </td>
              </tr>
            ))}
            {!runs.length && !loading && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-muted">还没有采集记录</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
