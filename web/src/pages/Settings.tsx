import { useEffect, useState } from 'react';
import type { AccountBinding, AccountProfile, Profile } from '../data/entities';
import { FACTOR_META } from '../lib/score';
import { HubSettings } from '../components/HubSettings';
import {
  getAiStatus, testAi, getMcpStatus, type McpStatus,
  getChromeStatus, openChromeLogin, getSelfAccount, addAccount, collectAccount, listAccounts,
} from '../lib/hub';
import { accentOptions, themeOptions } from '../lib/theme';
import type { AccentKey, ThemeMode } from '../lib/theme';

type SettingsProps = {
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  account: AccountProfile;
  profile: Profile;
  themeMode: ThemeMode;
  accent: AccentKey;
  onAccountChange: (account: AccountProfile) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onAccentChange: (accent: AccentKey) => void;
  onChange: (value: Profile) => void;
};

export type SettingsTab = 'account' | 'preferences' | 'appearance' | 'ai' | 'advanced';

type McpEntry = {
  id: string;
  name: string;
  transport: 'stdio' | 'sse';
  target: string;
  enabled: boolean;
};

const AI_MCP_KEY = 'contenthub.ai.mcp';

// 内置 content-hub MCP 已经是真实可用的（见上方卡片），这里不再重复登记同一个服务
const defaultMcpServers: McpEntry[] = [];

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const settingsTabs: { key: SettingsTab; label: string; desc: string; icon: string }[] = [
  { key: 'account', label: '账号资料', desc: '昵称、简介、平台', icon: '◉' },
  { key: 'preferences', label: '账号与偏好', desc: '定位、选题、打分权重', icon: '☰' },
  { key: 'appearance', label: '外观与通用', desc: '主题、强调色', icon: '◐' },
  { key: 'ai', label: 'AI 接入', desc: '模型、MCP、接入指南', icon: '✦' },
  { key: 'advanced', label: '通知与安全', desc: '基础框架预留', icon: '⚙' },
];

const platformOptions = ['抖音', '小红书', 'B站', '公众号', '网页'];

export function Settings({ tab, onTabChange, account, profile, themeMode, accent, onAccountChange, onThemeModeChange, onAccentChange, onChange }: SettingsProps) {
  const [tag, setTag] = useState('');
  const activeTab = tab;
  const setActiveTab = onTabChange;
  const [mcpServers, setMcpServers] = useState<McpEntry[]>(() =>
    // 旧版本往 localStorage 里塞过一条 content-hub 默认项，读出来时顺手丢掉，避免和内置换掉
    readStored(AI_MCP_KEY, defaultMcpServers).filter((item) => item.name !== 'content-hub' || item.target !== 'node ./mcp/content-hub.mjs'),
  );
  const [aiNotice, setAiNotice] = useState('');
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; model?: string; baseUrl?: string } | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState('');
  const [aiTestOk, setAiTestOk] = useState<boolean | null>(null);
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => window.localStorage.getItem('contenthub.ui.density') === 'compact' ? 'compact' : 'comfortable');
  const [reduceMotion, setReduceMotion] = useState(() => window.localStorage.getItem('contenthub.ui.motion') === 'reduce');

  /* ---------- 我的平台账号：绑定 = 用本机专用 Chrome 的登录态读自己的主页 ---------- */
  const [selfBusy, setSelfBusy] = useState<null | 'login' | 'bind' | 'monitor'>(null);
  const [selfMsg, setSelfMsg] = useState('');
  const [selfOk, setSelfOk] = useState<boolean | null>(null);
  const [chromeAvailable, setChromeAvailable] = useState<boolean | null>(null);
  const [monitored, setMonitored] = useState<boolean | null>(null);
  const douyinBinding = (account.bindings ?? []).find((item) => item.platform === '抖音') ?? null;

  useEffect(() => {
    if (activeTab !== 'account') return;
    let alive = true;
    getChromeStatus()
      .then((status) => { if (alive) setChromeAvailable(Boolean((status as { available?: boolean } | null)?.available)); })
      .catch(() => { if (alive) setChromeAvailable(null); });
    if (!douyinBinding?.secUid) {
      setMonitored(null);
      return () => { alive = false; };
    }
    listAccounts()
      .then((rows) => {
        if (!alive) return;
        const list = Array.isArray(rows) ? rows as { platformId?: string }[] : [];
        setMonitored(list.some((row) => row.platformId === douyinBinding.secUid));
      })
      .catch(() => { if (alive) setMonitored(null); });
    return () => { alive = false; };
  }, [activeTab, douyinBinding?.secUid]);

  // AI 接入页：显示当前真正在用的模型（读服务端 llm.json，不在前端存密钥）
  useEffect(() => {
    if (activeTab !== 'ai') return;
    let alive = true;
    getAiStatus()
      .then((s) => { if (alive) setAiStatus(s); })
      .catch(() => { if (alive) setAiStatus(null); });
    getMcpStatus()
      .then((s) => { if (alive) setMcpStatus(s); })
      .catch(() => { if (alive) setMcpStatus(null); });
    return () => { alive = false; };
  }, [activeTab]);

  const runAiTest = async () => {
    setAiTesting(true);
    setAiTestMsg('');
    setAiTestOk(null);
    try {
      const r = await testAi();
      setAiTestOk(r.ok);
      setAiTestMsg(r.ok ? `连接正常 · ${r.ms ?? 0}ms · 模型回复「${r.reply ?? ''}」` : `不通：${r.error ?? '未知原因'}`);
    } catch (e) {
      setAiTestOk(false);
      setAiTestMsg(e instanceof Error ? `请求失败：${e.message}` : '请求失败');
    } finally {
      setAiTesting(false);
    }
  };

  useEffect(() => {
    document.documentElement.dataset.density = density;
    window.localStorage.setItem('contenthub.ui.density', density);
  }, [density]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
    window.localStorage.setItem('contenthub.ui.motion', reduceMotion ? 'reduce' : 'standard');
  }, [reduceMotion]);

  function updateAccount(patch: Partial<AccountProfile>) {
    onAccountChange({ ...account, ...patch });
  }

  async function openMyLogin() {
    setSelfBusy('login');
    setSelfMsg('');
    setSelfOk(null);
    try {
      await openChromeLogin();
      setSelfOk(true);
      setSelfMsg('已打开专用 Chrome 窗口：扫码登录抖音，完成后回到这里点「检测并绑定」。窗口可能被其他窗口挡住，注意任务栏。');
    } catch (e) {
      setSelfOk(false);
      setSelfMsg(e instanceof Error ? `打开登录窗口失败：${e.message}` : '打开登录窗口失败');
    } finally {
      setSelfBusy(null);
    }
  }

  async function detectAndBind() {
    setSelfBusy('bind');
    setSelfMsg('');
    setSelfOk(null);
    try {
      const self = await getSelfAccount();
      if (self.error) {
        setSelfOk(false);
        setSelfMsg(`读取失败：${self.error}${/ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/i.test(self.error) ? '（这台机器连不上抖音，检查网络或代理）' : ''}`);
        return;
      }
      if (!self.loggedIn) {
        setSelfOk(false);
        setSelfMsg(self.blocked
          ? '抖音弹了验证码/风控页：先在专用 Chrome 窗口里过验证，再回来重试。'
          : '还没读到登录态：先点「打开登录窗口」扫码，登录完成后回来再点「检测并绑定」。');
        return;
      }
      if (!self.secUid || !self.profileUrl) {
        setSelfOk(false);
        setSelfMsg('已登录，但没读到你的主页地址（页面结构变了或被风控）。稍后重试，或把主页链接粘到「采集」页添加。');
        return;
      }
      const rest = (account.bindings ?? []).filter((item) => item.platform !== '抖音');
      const next: AccountBinding = {
        platform: '抖音',
        secUid: self.secUid,
        nickname: self.nickname ?? '',
        profileUrl: self.profileUrl,
        boundAt: new Date().toISOString(),
      };
      // 一次写完，避免分两次 patch 时后一次读到旧 account 把 bindings 覆盖掉
      updateAccount({
        bindings: [...rest, next],
        nickname: account.nickname.trim() ? account.nickname : (self.nickname ?? account.nickname),
      });
      setSelfOk(true);
      setSelfMsg(`已绑定「${self.nickname ?? '我的抖音'}」。下一步把我的主页加入监控，就能读到已发布的作品。`);
    } catch (e) {
      setSelfOk(false);
      setSelfMsg(e instanceof Error ? `读取失败：${e.message}` : '读取失败');
    } finally {
      setSelfBusy(null);
    }
  }

  async function monitorMyAccount() {
    if (!douyinBinding?.profileUrl) return;
    setSelfBusy('monitor');
    setSelfMsg('');
    setSelfOk(null);
    try {
      const row = await addAccount(douyinBinding.profileUrl) as { id?: number } | null;
      if (!row?.id) throw new Error('采集服务没有返回账号 id');
      await collectAccount(row.id);
      setMonitored(true);
      setSelfOk(true);
      setSelfMsg(`已把我的主页加入监控并开始采集（账号 #${row.id}）。进度在「采集」页看，作品会进素材库。`);
    } catch (e) {
      setSelfOk(false);
      setSelfMsg(e instanceof Error ? `加入监控失败：${e.message}` : '加入监控失败');
    } finally {
      setSelfBusy(null);
    }
  }

  function saveMcpSettings() {
    try {
      window.localStorage.setItem(AI_MCP_KEY, JSON.stringify(mcpServers));
      setAiNotice('MCP 配置已保存到本地浏览器。');
    } catch {
      setAiNotice('保存失败：浏览器禁用了本地存储。');
    }
  }

  function addMcpServer() {
    setMcpServers((current) => [...current, { id: `mcp-${Date.now().toString(36)}`, name: '', transport: 'stdio', target: '', enabled: true }]);
  }

  function updateMcpServer(id: string, patch: Partial<McpEntry>) {
    setMcpServers((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  function removeMcpServer(id: string) {
    setMcpServers((current) => current.filter((item) => item.id !== id));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setAiNotice(`已复制${label}`);
    } catch {
      setAiNotice('复制失败，请手动选择文本。');
    }
  }

  function togglePlatform(platform: string) {
    const has = account.platforms.includes(platform);
    updateAccount({ platforms: has ? account.platforms.filter((item) => item !== platform) : [...account.platforms, platform] });
  }

  function addTag() {
    const value = tag.trim();
    if (value && !profile.banned.includes(value)) onChange({ ...profile, banned: [...profile.banned, value] });
    setTag('');
  }

  const totalWeight = FACTOR_META.reduce((sum, item) => sum + (profile.weights[item.key] ?? 0), 0);

  const aiHttpSnippet = `// 一句话 → 选题 / 相似爆款检索词 / 目标账号方向
const res = await fetch('http://localhost:8787/api/ai/suggest', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ intent: '想做一条 AI 会议纪要工具实测', hotWords: [] }),
});
const plan = await res.json();
// plan.topics[{title,angle}] / plan.keywords[] / plan.similarQuery / plan.accountHint
// 当前模型：${aiStatus?.model ?? '（未配置）'}`;

  // 客户端配置用真实的绝对路径，避免「./mcp/content-hub.mjs」在别的目录启动时找不到文件
  const aiMcpSnippet = JSON.stringify({
    mcpServers: {
      'content-hub': {
        command: 'node',
        args: [mcpStatus?.server.file ?? './mcp/content-hub.mjs'],
        env: { CONTENT_HUB_API: mcpStatus?.endpoint ?? 'http://localhost:8787' },
      },
    },
  }, null, 2);

  // 给别人部署时用的一段说明：路径不用手填，对方在自己的页面上复制就会是对方机器的路径
  const aiDeploySnippet = `content-hub 是本地工具，每人一份、各用各的数据：
1. 克隆仓库：git clone <仓库地址> content-platform
2. 安装依赖：cd content-platform/web && npm install
3. 启动：npm run dev（会同时拉起本地采集服务 4780）
4. 打开 http://localhost:8787 → 设置 → AI 接入
5. 点「复制客户端配置」，粘到你的 Claude Code / Cursor / Codex MCP 设置里，重启会话

说明：配置里的路径是复制时自动填的，会指向各自机器上的文件；
把别人的配置照搬过来会因路径不存在启动失败，这是有意的隔离，不用手动改。`;

  return <section className="mx-auto max-w-[1240px] space-y-3">
    <nav aria-label="账号设置分区" className="flex flex-wrap justify-end gap-1">
      {settingsTabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          title={tab.desc}
          onClick={() => setActiveTab(tab.key)}
          aria-current={activeTab === tab.key ? 'page' : undefined}
          className={`shrink-0 rounded-md border px-2.5 py-1 text-[12px] transition ${activeTab === tab.key ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
        >
          <span className="mr-1 text-[12px]">{tab.icon}</span>{tab.label}
        </button>
      ))}
    </nav>

    <div className="min-w-0 space-y-5">
        {activeTab === 'account' && (
          <div className="section-panel">
            <div className="mb-4 border-b border-line pb-3">
              <h2 className="section-heading">账号资料</h2>
            </div>
            <div className="grid gap-5 sm:grid-cols-[96px_minmax(0,1fr)]">
              <div>
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-[26px] font-semibold text-white">{account.nickname.trim().slice(0, 1) || '内'}</div>
                <div className="mt-2 text-[10px] leading-4 text-muted">头像暂用昵称首字<br />上传能力待接入</div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-[12px] text-muted">昵称
                  <input className="input mt-1 w-full text-[13px] text-ink" value={account.nickname} onChange={(event) => updateAccount({ nickname: event.target.value })} placeholder="你的昵称" />
                </label>
                <label className="text-[12px] text-muted">所在城市
                  <input className="input mt-1 w-full text-[13px] text-ink" value={account.city} onChange={(event) => updateAccount({ city: event.target.value })} placeholder="例如：杭州" />
                </label>
                <label className="text-[12px] text-muted sm:col-span-2">一句话简介
                  <textarea className="input mt-1 min-h-[64px] w-full resize-y py-2 text-[13px] text-ink" value={account.bio} onChange={(event) => updateAccount({ bio: event.target.value })} placeholder="你希望观众记住你什么？" />
                </label>
                <label className="text-[12px] text-muted sm:col-span-2">联系邮箱
                  <input className="input mt-1 w-full text-[13px] text-ink" type="email" value={account.email} onChange={(event) => updateAccount({ email: event.target.value })} placeholder="用于接收提醒（邮件发送暂未接入）" />
                </label>
              </div>
            </div>
            <div className="mt-5 border-t border-line pt-4">
              <div className="text-[12px] font-medium">主要发布平台</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {platformOptions.map((platform) => {
                  const active = account.platforms.includes(platform);
                  return <button key={platform} type="button" onClick={() => togglePlatform(platform)} aria-pressed={active} className={`rounded-full border px-3 py-1.5 text-[12px] transition ${active ? 'border-brand bg-blue-50 text-brand' : 'border-line bg-white text-muted hover:border-gray-300'}`}>{platform}</button>;
                })}
              </div>
              <p className="mt-2 text-[11px] text-muted">平台选择会作为后续发布与数据接入的默认范围。</p>
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px] font-medium">我的平台账号</div>
                <div className="flex items-center gap-2">
                  {chromeAvailable === false && <span className="text-[11px] text-amber-700">本机没找到 Chrome，登录窗口打不开</span>}
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${douyinBinding ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-line bg-white text-muted'}`}>
                    {douyinBinding ? `抖音已绑定 · ${douyinBinding.nickname || douyinBinding.secUid}` : '未绑定'}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-[11px] leading-5 text-muted">
                绑定用的是你这台机器上专用 Chrome 的登录态，只在本机读取自己的主页，不把登录信息上传到任何地方。
              </p>

              <div className="mt-3 rounded-md border border-line bg-[#fafafa] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium">
                    <span>抖音</span>
                    {douyinBinding && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-normal text-emerald-700">已绑定</span>}
                    {monitored && <span className="rounded-full border border-line bg-white px-1.5 py-0.5 text-[10px] font-normal text-muted">已在监控列表</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="btn-secondary h-7 px-2 text-[11px]" disabled={selfBusy !== null} onClick={() => void openMyLogin()}>
                      {selfBusy === 'login' ? '正在打开…' : '打开登录窗口'}
                    </button>
                    <button type="button" className="btn-secondary h-7 px-2 text-[11px]" disabled={selfBusy !== null} onClick={() => void detectAndBind()}>
                      {selfBusy === 'bind' ? '检测中…' : '检测并绑定'}
                    </button>
                    {douyinBinding && (
                      <button type="button" className="btn-secondary h-7 px-2 text-[11px]" disabled={selfBusy !== null} onClick={() => void monitorMyAccount()}>
                        {selfBusy === 'monitor' ? '提交中…' : monitored ? '重新采集我的作品' : '加入监控并采集作品'}
                      </button>
                    )}
                  </div>
                </div>

                {douyinBinding && (
                  <div className="mt-2 space-y-0.5 text-[11px] leading-5 text-muted">
                    <div>昵称 <span className="text-ink">{douyinBinding.nickname || '—'}</span> · secUid <span className="font-mono text-ink">{douyinBinding.secUid ?? '—'}</span></div>
                    <div className="break-all">主页 <span className="text-ink">{douyinBinding.profileUrl}</span> · 绑定于 {douyinBinding.boundAt.slice(0, 10)}</div>
                  </div>
                )}

                {selfMsg && <p className={`mt-2 text-[11px] leading-5 ${selfOk ? 'text-emerald-700' : 'text-amber-700'}`}>{selfMsg}</p>}

                <div className="mt-2 rounded border border-dashed border-line bg-white px-2.5 py-2 text-[11px] leading-5 text-muted">
                  绑定后能读：<b className="text-ink">自己发布的作品和公开数据</b>（复用现有采集，作品会进素材库）。<br />
                  评论：<b className="text-ink">已接入</b>，在「采集」页的互动采集里按作品读取。<br />
                  私信：<b className="text-ink">试验性接入</b>，只读私信页自己发出的数据，抓不到会给诊断信息。<br />
                  @ 提及：还没有采集器，不提前承诺。
                </div>
              </div>

              <div className="mt-2 space-y-1.5">
                {[
                  ['小红书', '作品和评论要开放平台授权（企业号或服务商），本工具还没有授权通道'],
                  ['B站', '公开作品能通过开放平台接口读，需要自己建应用并申请权限'],
                  ['公众号', '要公众号 AppID 授权，个人订阅号能拿到的数据很有限'],
                  ['网页', '公开页面可以直接抓；要登录才能看的内容需要单独的抓取配置'],
                ].map(([name, desc]) => (
                  <div key={name} className="flex items-start justify-between gap-3 rounded-md border border-dashed border-line px-2.5 py-2">
                    <div>
                      <div className="text-[11.5px] font-medium text-ink">{name}</div>
                      <div className="text-[11px] leading-4 text-muted">{desc}</div>
                    </div>
                    <span className="shrink-0 rounded-full border border-line bg-white px-2 py-0.5 text-[10px] text-muted">未接入</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="section-panel">
            <div className="mb-4 border-b border-line pb-3">
              <h2 className="section-heading">通用设置</h2>
        <p className="mt-1 text-[12px] text-muted">外观与强调色会立即生效并记住。</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="text-[12px] font-medium">外观主题</div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {themeOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => onThemeModeChange(option.key)}
                aria-pressed={themeMode === option.key}
                className={`rounded-md border p-3 text-left transition ${themeMode === option.key ? 'border-brand bg-blue-50' : 'border-line bg-white hover:border-gray-300'}`}
              >
                <div className="flex items-center gap-1.5 text-[12px] font-medium"><span className="text-[14px]">{option.icon}</span>{option.label}</div>
                <div className="mt-1 text-[10px] leading-4 text-muted">{option.desc}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted">创作首页跟随当前主题，切换后立即生效；其它页面同样跟随。</p>
        </div>
        <div>
          <div className="text-[12px] font-medium">强调色</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {accentOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => onAccentChange(option.key)}
                aria-pressed={accent === option.key}
                className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[11px] transition ${accent === option.key ? 'border-brand bg-blue-50 text-ink' : 'border-line bg-white text-muted hover:border-gray-300'}`}
              >
                <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: option.swatch }} />
                {option.label}
              </button>
            ))}
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <div className="text-[12px] font-medium text-ink">界面密度</div>
                <p className="mt-0.5 text-[11px] text-muted">紧凑会收紧卡片内边距，一屏看到更多内容。</p>
                <div className="mt-2 flex w-fit overflow-hidden rounded-md border border-line text-[12px]">
                  <button type="button" aria-pressed={density === 'comfortable'} onClick={() => setDensity('comfortable')} className={`px-3 py-1.5 transition ${density === 'comfortable' ? 'bg-brand/10 font-medium text-brand' : 'bg-white text-muted hover:text-ink'}`}>舒适</button>
                  <button type="button" aria-pressed={density === 'compact'} onClick={() => setDensity('compact')} className={`border-l border-line px-3 py-1.5 transition ${density === 'compact' ? 'bg-brand/10 font-medium text-brand' : 'bg-white text-muted hover:text-ink'}`}>紧凑</button>
                </div>
              </div>
              <div>
                <div className="text-[12px] font-medium text-ink">动效</div>
                <p className="mt-0.5 text-[11px] text-muted">减弱后关闭过渡和悬浮动画，适合长时间编辑。</p>
                <div className="mt-2 flex w-fit overflow-hidden rounded-md border border-line text-[12px]">
                  <button type="button" aria-pressed={!reduceMotion} onClick={() => setReduceMotion(false)} className={`px-3 py-1.5 transition ${!reduceMotion ? 'bg-brand/10 font-medium text-brand' : 'bg-white text-muted hover:text-ink'}`}>标准</button>
                  <button type="button" aria-pressed={reduceMotion} onClick={() => setReduceMotion(true)} className={`border-l border-line px-3 py-1.5 transition ${reduceMotion ? 'bg-brand/10 font-medium text-brand' : 'bg-white text-muted hover:text-ink'}`}>减弱</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
        )}

        {activeTab === 'ai' && (
          <div className="space-y-5">
            <HubSettings />

            <div className="section-panel">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h2 className="section-heading">AI 能力</h2>
                  <p className="mt-1 text-[12px] text-muted">首页一句话入口的选题推荐、相似爆款检索词、目标账号方向，都走这里显示的模型；改模型在上一块「模型接入」。</p>
                </div>
                {aiStatus?.configured ? (
                  <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">已接入</span>
                ) : (
                  <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700">未配置</span>
                )}
              </div>
              {aiStatus?.configured ? (
                <p className="text-[12.5px] text-ink">
                  当前模型：<span className="font-medium">{aiStatus.model}</span>
                  <span className="ml-2 text-muted">{aiStatus.baseUrl}</span>
                </p>
              ) : (
                <p className="text-[12.5px] text-amber-700">还没有可用模型。在上方「模型接入」填 Base URL / 模型名 / API Key，保存后这里会自动显示。</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!aiStatus?.configured || aiTesting}
                  onClick={() => void runAiTest()}
                >
                  {aiTesting ? '测试中…' : '测试连接'}
                </button>
                {aiTestMsg && (
                  <span className={`text-[11.5px] ${aiTestOk ? 'text-emerald-700' : 'text-red-600'}`}>{aiTestMsg}</span>
                )}
              </div>
            </div>

            <div className="section-panel">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-heading">内置 MCP Server</h2>
                  <p className="mt-1 text-[12px] text-muted">真实可用：stdio 启动，只连本机接口；工具清单和服务端是同一份定义。</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`text-[11px] ${mcpStatus?.server.exists ? 'text-emerald-700' : mcpStatus ? 'text-red-600' : 'text-muted'}`}>
                    {mcpStatus ? (mcpStatus.server.exists ? '● 已就绪' : '● 文件缺失') : '读取中…'}
                  </span>
                  <button className="btn-secondary h-7 px-2 text-[11px]" onClick={() => { void copyText(aiMcpSnippet, ' MCP 配置'); }}>复制客户端配置</button>
                  <button className="btn-secondary h-7 px-2 text-[11px]" onClick={() => { void copyText(aiDeploySnippet, '部署说明'); }}>复制部署说明</button>
                </div>
              </div>
              {mcpStatus ? (
                <>
                  <p className="text-[11.5px] leading-5 text-muted">
                    启动命令：<span className="break-all text-ink">{mcpStatus.server.command} {mcpStatus.server.args.join(' ')}</span>
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
                    服务地址 {mcpStatus.endpoint} · 监听 {mcpStatus.bindHost} · 非本机访问必须带 token
                  </p>
                  <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {mcpStatus.tools.map((tool) => (
                      <div key={tool.name} className="rounded border border-line bg-[#fafafa] px-2 py-1.5">
                        <p className="font-mono text-[11.5px] text-ink">{tool.name}</p>
                        <p className="mt-0.5 text-[11px] leading-4 text-muted">{tool.description}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    共 {mcpStatus.tools.length} 个工具。把配置粘到 Claude Code / Cursor / Codex 的 MCP 设置里，重启会话后生效。
                  </p>
                  <div className="mt-2 rounded-md border border-dashed border-line bg-[#fafafa] px-2.5 py-2 text-[11px] leading-5 text-muted">
                    这条命令是<b className="text-ink">本机专用</b>的：路径指向你这台机器上的文件，不用手填。别人要用，让他在自己的机器上部署本仓库 → 启动 → 打开这个页面点「复制客户端配置」，路径自动变成他的；把这份配置照搬过去会因路径不存在启动失败，这是有意的隔离。
                  </div>
                </>
              ) : (
                <p className="text-[12px] text-amber-700">读不到 MCP 状态：确认本地服务在跑（npm run dev / npm run api）。</p>
              )}
            </div>

            <div className="section-panel">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-heading">其他 MCP 服务</h2>
                  <p className="mt-1 text-[12px] text-muted">给别家 MCP 服务留的本地记录，只保存到浏览器，不会启动或握手。</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button className="btn-secondary h-7 px-2 text-[11px]" onClick={saveMcpSettings}>保存</button>
                  <button className="btn-secondary h-7 px-2 text-[11px]" onClick={addMcpServer}>+ 添加 MCP</button>
                </div>
              </div>
              {aiNotice && <p className="mb-2 text-[11px] text-brand">{aiNotice}</p>}
              <div className="space-y-2">
                {mcpServers.length === 0 && <div className="rounded-md border border-dashed border-line px-3 py-4 text-center text-[12px] text-muted">还没有 MCP 服务，点右上角添加。</div>}
                {mcpServers.map((server) => (
                  <div key={server.id} className="rounded-md border border-line bg-[#fafafa] p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input className="input h-8 w-32 text-[12px]" placeholder="名称" value={server.name} onChange={(event) => updateMcpServer(server.id, { name: event.target.value })} aria-label="MCP 名称" />
                      <select className="input h-8 w-24 text-[12px]" value={server.transport} onChange={(event) => updateMcpServer(server.id, { transport: event.target.value as McpEntry['transport'] })} aria-label="MCP 连接方式">
                        <option value="stdio">stdio</option>
                        <option value="sse">SSE</option>
                      </select>
                      <input className="input h-8 min-w-[160px] flex-1 text-[12px]" placeholder="命令或 URL，如 node ./mcp/server.mjs" value={server.target} onChange={(event) => updateMcpServer(server.id, { target: event.target.value })} aria-label="MCP 命令或地址" />
                      <label className="flex items-center gap-1.5 text-[11px] text-muted"><input type="checkbox" checked={server.enabled} onChange={(event) => updateMcpServer(server.id, { enabled: event.target.checked })} />启用</label>
                      <button className="text-[11px] text-muted hover:text-red-600" onClick={() => removeMcpServer(server.id)}>删除</button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted">内置的 content-hub MCP 见上方卡片，那份是真实可用的。</p>
            </div>

            <div className="section-panel">
              <h2 className="section-heading">Agent 接入指南</h2>
              <p className="mt-1 text-[12px] text-muted">HTTP 接口都是真的；非本机访问必须带 token。MCP 用上方内置服务，工具清单实时读取。</p>
              <div className="mt-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12px] font-medium">1. HTTP 调用</div>
                    <button className="btn-secondary h-7 px-2 text-[11px]" onClick={() => { void copyText(aiHttpSnippet, ' HTTP 示例'); }}>复制</button>
                  </div>
                  <pre className="mt-1 overflow-x-auto rounded-md border border-line bg-[#0f141b] p-3 text-[11px] leading-5 text-[#d5deec]"><code>{aiHttpSnippet}</code></pre>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12px] font-medium">2. MCP 客户端配置</div>
                    <button className="btn-secondary h-7 px-2 text-[11px]" onClick={() => { void copyText(aiMcpSnippet, ' MCP 配置'); }}>复制</button>
                  </div>
                  <pre className="mt-1 overflow-x-auto rounded-md border border-line bg-[#0f141b] p-3 text-[11px] leading-5 text-[#d5deec]"><code>{aiMcpSnippet}</code></pre>
                </div>
                <div className="rounded-md border border-dashed border-line bg-[#fafafa] p-3 text-[11px] leading-5 text-muted">
                  接入步骤：保存模型配置 → 把内置 MCP 配置粘到 Agent → 让 Agent 先调 suggest_topics 或 list_hot_events 定选题，再用 get_method_cards 挑卡、generate_script 生成，最后 get_generation 回看核查意见。
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="section-panel">
            <h2 className="section-heading mb-1 border-b border-line pb-3">账号定位</h2>
            <p className="mb-4 text-[11px] leading-5 text-muted">
              这些字段会直接作为生成约束进入提示词：领域、受众、语气、禁忌词、单条时长、平台、口头禅都会影响脚本；可支配资源仅作参考展示。
            </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {([['domain', '领域'], ['audience', '受众'], ['tone', '语气']] as const).map(([key, label]) => (
          <label key={key} className="text-[12px] text-muted">{label}
            <input className="input mt-1 w-full text-[13px] text-ink" value={profile[key]} onChange={(event) => onChange({ ...profile, [key]: event.target.value })} />
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-[12px] text-muted sm:col-span-2">可支配资源
          <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如：一人一机，可录屏，不外拍" value={profile.resources} onChange={(event) => onChange({ ...profile, resources: event.target.value })} />
        </label>
        <label className="text-[12px] text-muted">单条工时上限（分钟，0 为不限）
          <input className="input mt-1 w-full text-[13px] text-ink" inputMode="numeric" value={profile.durationLimit || ''} placeholder="例如 120" onChange={(event) => onChange({ ...profile, durationLimit: Math.max(0, Number(event.target.value) || 0) })} />
        </label>
      </div>
      <div className="mt-4 text-[12px] text-muted">禁忌词 <span className="ml-1">回车添加，命中后候选直接标为不符合</span></div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {profile.banned.map((word) => <span key={word} className="rounded border border-line bg-[#fafafa] px-2 py-1 text-[12px]">{word}
          <button className="ml-1.5 text-muted hover:text-red-600" aria-label={`移除${word}`} onClick={() => onChange({ ...profile, banned: profile.banned.filter((item) => item !== word) })}>×</button>
        </span>)}
        <input className="input h-8 w-32" placeholder="添加词语" value={tag} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } }} />
      </div>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="section-panel">
            <h2 className="section-heading mb-4 border-b border-line pb-3">发布与选题</h2>
            <div className="text-[12px] text-muted">发布平台（点击切换，按选择顺序分发）</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {platformOptions.map((platform) => {
                const active = (profile.platforms ?? []).includes(platform);
                return <button
                  key={platform}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...profile, platforms: active ? (profile.platforms ?? []).filter((item) => item !== platform) : [...(profile.platforms ?? []), platform] })}
                  className={`rounded-full border px-2.5 py-1 text-[12px] transition ${active ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
                >{platform}</button>;
              })}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="text-[12px] text-muted">默认时长
                <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如 60–90 秒" value={profile.defaultDuration ?? ''} onChange={(event) => onChange({ ...profile, defaultDuration: event.target.value })} />
              </label>
              <label className="text-[12px] text-muted">口播语速
                <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如 中等偏快" value={profile.speakingRate ?? ''} onChange={(event) => onChange({ ...profile, speakingRate: event.target.value })} />
              </label>
              <label className="text-[12px] text-muted">更新节奏
                <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如 每周 3 条" value={profile.cadence ?? ''} onChange={(event) => onChange({ ...profile, cadence: event.target.value })} />
              </label>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="text-[12px] text-muted">选题口味
                <select className="input mt-1 w-full text-[13px] text-ink" value={profile.taste ?? '均衡'} onChange={(event) => onChange({ ...profile, taste: event.target.value })}>
                  {['偏新颖', '均衡', '偏稳妥'].map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <label className="text-[12px] text-muted sm:col-span-2">对标账号（逗号分隔）
                <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如：数字生命卡兹克、AI 进化论" value={profile.benchmarks ?? ''} onChange={(event) => onChange({ ...profile, benchmarks: event.target.value })} />
              </label>
            </div>
            <label className="mt-4 block text-[12px] text-muted">常用结尾动作 / 口头禅
              <input className="input mt-1 w-full text-[13px] text-ink" placeholder="例如：评论区说说你最想先试哪个" value={profile.cta ?? ''} onChange={(event) => onChange({ ...profile, cta: event.target.value })} />
            </label>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="section-panel xl:col-span-2">
            <h2 className="section-heading mb-1">打分权重</h2>
      <p className="mb-4 text-[12px] text-muted">权重实时参与今日候选打分；分项缺少数据时该因子不参与，候选用「待评估」提示。</p>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {FACTOR_META.map((item) => (
          <label key={item.key} className="flex items-center gap-3 text-[12px]">
            <span className="w-16 shrink-0">{item.label}</span>
            <input
              type="range"
              min="0"
              max="40"
              value={profile.weights[item.key] ?? 0}
              onChange={(event) => onChange({ ...profile, weights: { ...profile.weights, [item.key]: Number(event.target.value) } })}
              className="min-w-0 flex-1 accent-brand"
            />
            <span className="num w-6 text-right text-muted">{profile.weights[item.key] ?? 0}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span>{FACTOR_META.map((item) => item.hint).join(' · ')}</span>
        <span className="num">当前权重合计 {totalWeight}</span>
      </div>
    </div>
        )}

        {activeTab === 'advanced' && (
          <div className="space-y-5">
            <div className="section-panel">
              <div className="mb-4 border-b border-line pb-3">
                <h2 className="section-heading">通知</h2>
                <p className="mt-1 text-[12px] text-muted">提醒依赖账号数据的来源，状态按「账号资料」里的绑定情况如实显示。</p>
              </div>
              <div className="space-y-2">
                {([
                  ['发布提醒', '排期临近时提醒你准备拍摄；应用内提醒还没做，目前看拍摄日历', '待接入', false],
                  ['互动提醒', douyinBinding
                    ? `抖音「${douyinBinding.nickname || douyinBinding.secUid}」已绑定：评论和私信都能在「采集」页采到；定时提醒本身还没做（没有推送通道）`
                    : '先在「账号资料」绑定抖音账号，才能采到评论、私信和 @', douyinBinding ? '数据可采' : '待绑定', Boolean(douyinBinding)],
                  ['周报摘要', '用采集到的作品数据汇总上周表现；定时生成和推送还没接入，统计要自己点开看', '待接入', false],
                ] as [string, string, string, boolean][]).map(([title, desc, tag, ready]) => (
                  <div key={title} className="flex items-center justify-between gap-4 rounded-md border border-line bg-[#fafafa] px-3 py-2.5">
                    <div>
                      <div className="text-[12px] font-medium">{title}</div>
                      <div className="text-[11px] leading-4 text-muted">{desc}</div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${ready ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-line bg-white text-muted'}`}>{tag}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="section-panel">
              <div className="mb-4 border-b border-line pb-3">
                <h2 className="section-heading">安全</h2>
                <p className="mt-1 text-[12px] text-muted">本工具没有自建账号体系：平台登录态只保存在本机专用 Chrome 的配置目录里，服务只监听本机地址。</p>
              </div>
              <div className="mb-2 rounded-md border border-dashed border-line bg-[#fafafa] px-3 py-2.5 text-[11px] leading-5 text-muted">
                别人用自己机器上的部署，读的是他自己的登录态和采集数据；把配置或数据目录拷给别人，对方也连不上你这台机器上的服务。
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" disabled className="flex items-center justify-between rounded-md border border-line bg-[#fafafa] px-3 py-2.5 text-left text-[12px] text-muted">
                  <span>修改密码</span><span className="text-[10px]">无账号体系</span>
                </button>
                <button type="button" disabled className="flex items-center justify-between rounded-md border border-line bg-[#fafafa] px-3 py-2.5 text-left text-[12px] text-muted">
                  <span>登录设备</span><span className="text-[10px]">看专用 Chrome</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

    </section>;
}
