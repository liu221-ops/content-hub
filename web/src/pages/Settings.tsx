import { useEffect, useState } from 'react';
import type { AccountProfile, Profile } from '../data/entities';
import { FACTOR_META } from '../lib/score';
import { HubSettings } from '../components/HubSettings';
import { getAiStatus, testAi } from '../lib/hub';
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

const defaultMcpServers: McpEntry[] = [
  { id: 'mcp-content-hub', name: 'content-hub', transport: 'stdio', target: 'node ./mcp/content-hub.mjs', enabled: false },
];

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
  const [mcpServers, setMcpServers] = useState<McpEntry[]>(() => readStored(AI_MCP_KEY, defaultMcpServers));
  const [aiNotice, setAiNotice] = useState('');
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; model?: string; baseUrl?: string } | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState('');
  const [aiTestOk, setAiTestOk] = useState<boolean | null>(null);
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => window.localStorage.getItem('contenthub.ui.density') === 'compact' ? 'compact' : 'comfortable');
  const [reduceMotion, setReduceMotion] = useState(() => window.localStorage.getItem('contenthub.ui.motion') === 'reduce');

  // AI 接入页：显示当前真正在用的模型（读服务端 llm.json，不在前端存密钥）
  useEffect(() => {
    if (activeTab !== 'ai') return;
    let alive = true;
    getAiStatus()
      .then((s) => { if (alive) setAiStatus(s); })
      .catch(() => { if (alive) setAiStatus(null); });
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

  const aiMcpSnippet = `{\n  "mcpServers": {\n    "content-hub": {\n      "command": "node",\n      "args": ["./mcp/content-hub.mjs"],\n      "env": { "CONTENT_HUB_API": "http://localhost:8787" }\n    }\n  }\n}`;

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
                  <h2 className="section-heading">MCP 服务</h2>
                  <p className="mt-1 text-[12px] text-muted">给 Agent 注册本地或远程 MCP 服务；当前只保存配置，不做握手。</p>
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
              <p className="mt-2 text-[11px] text-muted">MCP 握手与工具发现随后端能力补齐。</p>
            </div>

            <div className="section-panel">
              <h2 className="section-heading">Agent 接入指南</h2>
              <p className="mt-1 text-[12px] text-muted">已开放 /api/ai/suggest、/api/ai/test、/api/ai/status；MCP 握手与鉴权随后补上。</p>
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
                  接入步骤：保存模型配置 → 在 Agent 侧填入 HTTP 地址或 MCP 配置 → 调用 /api/ai/suggest 传一句话，拿回选题、相似爆款检索词与目标账号方向。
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
                <p className="mt-1 text-[12px] text-muted">基础框架预留，接入账号系统后再启用。</p>
              </div>
              <div className="space-y-2">
                {[
                  ['发布提醒', '排期临近时提醒你准备拍摄'],
                  ['互动提醒', '评论、私信和 @ 我的聚合提醒'],
                  ['周报摘要', '每周一汇总上周内容表现'],
                ].map(([title, desc]) => (
                  <div key={title} className="flex items-center justify-between gap-4 rounded-md border border-line bg-[#fafafa] px-3 py-2.5">
                    <div>
                      <div className="text-[12px] font-medium">{title}</div>
                      <div className="text-[11px] text-muted">{desc}</div>
                    </div>
                    <span className="shrink-0 rounded-full border border-line bg-white px-2 py-0.5 text-[10px] text-muted">待接入</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="section-panel">
              <div className="mb-4 border-b border-line pb-3">
                <h2 className="section-heading">安全</h2>
                <p className="mt-1 text-[12px] text-muted">演示环境没有真实登录，以下为占位入口。</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" disabled className="flex items-center justify-between rounded-md border border-line bg-[#fafafa] px-3 py-2.5 text-left text-[12px] text-muted">
                  <span>修改密码</span><span className="text-[10px]">待接入</span>
                </button>
                <button type="button" disabled className="flex items-center justify-between rounded-md border border-line bg-[#fafafa] px-3 py-2.5 text-left text-[12px] text-muted">
                  <span>登录设备</span><span className="text-[10px]">待接入</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

    </section>;
}
