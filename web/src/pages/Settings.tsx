import { useEffect, useState } from 'react';
import type { AccountProfile, Profile, ScriptProject } from '../data/entities';
import type { FieldType, Template, TemplateField } from '../types';
import { FACTOR_META } from '../lib/score';
import { HubSettings } from '../components/HubSettings';
import { templateGuides, workShowcase } from '../data/mock';
import { works } from '../data/works';
import { accentOptions, themeOptions } from '../lib/theme';
import type { AccentKey, ThemeMode } from '../lib/theme';

type SettingsProps = {
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  account: AccountProfile;
  profile: Profile;
  templates: Template[];
  projects: ScriptProject[];
  themeMode: ThemeMode;
  accent: AccentKey;
  onAccountChange: (account: AccountProfile) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onAccentChange: (accent: AccentKey) => void;
  onChange: (value: Profile) => void;
  onTemplateSave: (template: Template) => void;
};

export type SettingsTab = 'account' | 'preferences' | 'templates' | 'appearance' | 'ai' | 'advanced';

type AiConfig = {
  provider: 'OpenAI 兼容' | 'Anthropic' | '自定义';
  baseUrl: string;
  model: string;
  apiKey: string;
};

type McpEntry = {
  id: string;
  name: string;
  transport: 'stdio' | 'sse';
  target: string;
  enabled: boolean;
};

const AI_CONFIG_KEY = 'contenthub.ai.config';
const AI_MCP_KEY = 'contenthub.ai.mcp';

const defaultAiConfig: AiConfig = { provider: 'OpenAI 兼容', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' };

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
  { key: 'appearance', label: '外观与通用', desc: '主题、强调色', icon: '◐' },
  { key: 'ai', label: 'AI 接入', desc: '模型、MCP、接入指南', icon: '✦' },
  { key: 'advanced', label: '通知与安全', desc: '基础框架预留', icon: '⚙' },
];

const platformOptions = ['抖音', '小红书', 'B站', '公众号', '网页'];

const fieldTypes: { value: FieldType; label: string }[] = [
  { value: 'text', label: '单行' },
  { value: 'textarea', label: '多行' },
  { value: 'list', label: '列表' },
];

function newTemplate(): Template {
  return {
    id: `custom_${Date.now().toString(36)}`,
    name: '',
    desc: '',
    platforms: ['抖音'],
    fields: [
      { key: 'hook', label: '开头钩子', type: 'text', required: true },
      { key: 'body', label: '主体内容', type: 'textarea', required: true },
      { key: 'cta', label: '结尾动作', type: 'text', required: true },
    ],
  };
}

function TemplateEditorDialog({ template, isNew, onClose, onSave }: { template: Template; isNew: boolean; onClose: () => void; onSave: (template: Template) => void }) {
  const [draft, setDraft] = useState<Template>(() => ({ ...template, fields: template.fields.map((field) => ({ ...field })) }));
  const [platformsText, setPlatformsText] = useState(template.platforms.join('、'));
  const [error, setError] = useState('');

  function updateField(index: number, patch: Partial<TemplateField>) {
    setDraft((current) => ({ ...current, fields: current.fields.map((field, i) => i === index ? { ...field, ...patch } : field) }));
  }

  function addField() {
    const key = `field_${draft.fields.length + 1}_${Date.now().toString(36).slice(-4)}`;
    setDraft((current) => ({ ...current, fields: [...current.fields, { key, label: '', type: 'text' }] }));
  }

  function submit() {
    const name = draft.name.trim();
    if (!name) { setError('请填写模板名称'); return; }
    const platforms = platformsText.split(/[、,，/\s]+/).map((item) => item.trim()).filter(Boolean);
    const fields = draft.fields
      .filter((field) => field.label.trim())
      .map((field) => ({ ...field, label: field.label.trim(), hint: field.hint?.trim() || undefined }));
    if (fields.length === 0) { setError('至少保留一个字段'); return; }
    onSave({ ...draft, name, desc: draft.desc.trim(), platforms: platforms.length ? platforms : ['抖音'], fields });
  }

  return <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 px-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="template-editor-title" className="max-h-[86vh] w-full max-w-[620px] overflow-y-auto rounded-md border border-line bg-white p-5 text-ink">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="template-editor-title" className="text-[16px] font-semibold">{isNew ? '新建模板' : '编辑模板'}</h2><p className="mt-1 text-[12px] text-muted">字段决定编辑器里的输入项与导出结构，按段落顺序排列。</p></div>
        <button className="text-xl leading-none text-muted" onClick={onClose} aria-label="关闭模板编辑">×</button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-[12px] text-muted">模板名称
          <input className="input mt-1 h-9 w-full text-[13px] text-ink" value={draft.name} placeholder="例如：痛点三连问" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label className="text-[12px] text-muted">适用平台（用、分隔）
          <input className="input mt-1 h-9 w-full text-[13px] text-ink" value={platformsText} placeholder="抖音、小红书" onChange={(event) => setPlatformsText(event.target.value)} />
        </label>
      </div>
      <label className="mt-3 block text-[12px] text-muted">结构说明
        <textarea className="input mt-1 min-h-[64px] w-full resize-y py-2 text-[13px] text-ink" value={draft.desc} placeholder="一句话说明这条模板的段落逻辑和适用场景" onChange={(event) => setDraft({ ...draft, desc: event.target.value })} />
      </label>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[12px] font-medium">字段 <span className="num ml-1 text-[11px] font-normal text-muted">{draft.fields.length}</span></span>
        <button className="btn-secondary h-7 px-2 text-[11px]" onClick={addField}>+ 添加字段</button>
      </div>
      <div className="mt-2 space-y-2">
        {draft.fields.map((field, index) => <div key={field.key} className="rounded-md border border-line bg-[#fafafa] p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="num w-5 shrink-0 text-[11px] text-muted">{String(index + 1).padStart(2, '0')}</span>
            <input className="input h-8 min-w-[120px] flex-1 text-[12px] text-ink" value={field.label} placeholder="字段名称，如：开头钩子" onChange={(event) => updateField(index, { label: event.target.value })} aria-label={`字段 ${index + 1} 名称`} />
            <select className="input h-8 w-[76px] text-[12px] text-ink" value={field.type} onChange={(event) => updateField(index, { type: event.target.value as FieldType })} aria-label={`字段 ${index + 1} 类型`}>{fieldTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select>
            <button className="text-[12px] text-muted hover:text-red-600" onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, i) => i !== index) })} disabled={draft.fields.length <= 1} aria-label={`删除字段 ${index + 1}`}>删除</button>
          </div>
          <input className="input mt-2 h-8 w-full text-[12px] text-ink" value={field.hint ?? ''} placeholder="填写提示（可选），如：不超过 12 字" onChange={(event) => updateField(index, { hint: event.target.value })} aria-label={`字段 ${index + 1} 提示`} />
        </div>)}
      </div>

      {error && <p className="mt-3 text-[12px] text-red-600" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>取消</button><button className="btn-primary" onClick={submit}>保存模板</button></div>
    </div>
  </div>;
}

export function Settings({ tab, onTabChange, account, profile, templates, projects, themeMode, accent, onAccountChange, onThemeModeChange, onAccentChange, onChange, onTemplateSave }: SettingsProps) {
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<{ template: Template; isNew: boolean } | null>(null);
  const activeTab = tab;
  const setActiveTab = onTabChange;
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => ({ ...defaultAiConfig, ...readStored<Partial<AiConfig>>(AI_CONFIG_KEY, {}) }));
  const [mcpServers, setMcpServers] = useState<McpEntry[]>(() => readStored(AI_MCP_KEY, defaultMcpServers));
  const [aiNotice, setAiNotice] = useState('');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => window.localStorage.getItem('contenthub.ui.density') === 'compact' ? 'compact' : 'comfortable');
  const [reduceMotion, setReduceMotion] = useState(() => window.localStorage.getItem('contenthub.ui.motion') === 'reduce');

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

  function saveAiSettings() {
    try {
      window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(aiConfig));
      window.localStorage.setItem(AI_MCP_KEY, JSON.stringify(mcpServers));
      setAiNotice('已保存到本地浏览器；服务端接入后会自动同步。');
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

  function usageOf(templateId: string) {
    const used = projects.filter((project) => project.templateId === templateId);
    return {
      total: used.length,
      draft: used.filter((project) => project.status === 'draft').length,
      scheduled: used.filter((project) => project.status === 'scheduled').length,
      shot: used.filter((project) => project.status === 'shot').length,
    };
  }

  // 命中率只统计非演示、非商单作品，明确/存疑商单都不计入
  function hitRateOf(templateId: string) {
    const samples = works.filter((work) => work.templateId === templateId && !work.demo && work.sponsored === 'no');
    const hits = samples.filter((work) => (workShowcase[work.id]?.heat ?? 0) >= 80).length;
    return { samples: samples.length, hits };
  }

  const totalWeight = FACTOR_META.reduce((sum, item) => sum + (profile.weights[item.key] ?? 0), 0);

  const aiHttpSnippet = `const res = await fetch('http://localhost:8787/api/ai/chat', {\n  method: 'POST',\n  headers: { Authorization: 'Bearer $CONTENT_HUB_TOKEN', 'Content-Type': 'application/json' },\n  body: JSON.stringify({ model: '${aiConfig.model || 'your-model'}', messages: [{ role: 'user', content: '帮我评估今天的热词' }] }),\n});`;

  const aiMcpSnippet = `{\n  "mcpServers": {\n    "content-hub": {\n      "command": "node",\n      "args": ["./mcp/content-hub.mjs"],\n      "env": { "CONTENT_HUB_API": "http://localhost:8787" }\n    }\n  }\n}`;

  const standalone = activeTab === 'preferences' || activeTab === 'templates';

  return <section className="mx-auto max-w-[1240px]">
    {standalone && (
      <div className="mb-4 flex items-center">
        <div className="flex overflow-hidden rounded-md border border-line text-[12px]">
          <button type="button" onClick={() => setActiveTab('preferences')} className={`px-3 py-1.5 transition ${activeTab === 'preferences' ? 'bg-brand/10 font-medium text-brand' : 'text-muted hover:text-ink'}`}>账号与偏好</button>
          <button type="button" onClick={() => setActiveTab('templates')} className={`border-l border-line px-3 py-1.5 transition ${activeTab === 'templates' ? 'bg-brand/10 font-medium text-brand' : 'text-muted hover:text-ink'}`}>结构模板</button>
        </div>
      </div>
    )}

    <div className={`grid items-start gap-5 ${standalone ? '' : 'lg:grid-cols-[184px_minmax(0,1fr)]'}`}>
      {!standalone && <nav aria-label="账号设置分区" className="flex gap-1 overflow-x-auto lg:sticky lg:top-[68px] lg:flex-col">
        {settingsTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            aria-current={activeTab === tab.key ? 'page' : undefined}
            className={`shrink-0 rounded-md border px-3 py-2 text-left transition ${activeTab === tab.key ? 'border-line bg-white shadow-sm' : 'border-transparent text-muted hover:bg-white/60'}`}
          >
            <div className={`flex items-center gap-1.5 text-[12.5px] ${activeTab === tab.key ? 'font-medium text-ink' : ''}`}><span className="text-[13px]">{tab.icon}</span>{tab.label}</div>
            <div className="mt-0.5 hidden text-[10px] text-muted lg:block">{tab.desc}</div>
          </button>
        ))}
      </nav>}

      <div className={standalone ? (activeTab === 'preferences' ? 'grid items-start gap-4 xl:grid-cols-2' : 'space-y-5') : 'min-w-0 space-y-5'}>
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
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h2 className="section-heading">自定义 AI 模型（占位）</h2>
                  <p className="mt-1 text-[12px] text-muted">上面是 crawler 里的真实模型配置；这里保留原有的本地占位表单，供热词预测等前端能力使用。</p>
                </div>
                <span className="shrink-0 rounded-full border border-line bg-[#fafafa] px-2 py-0.5 text-[10px] text-muted">仅存浏览器</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-[12px] text-muted">提供方
                  <select className="input mt-1 h-9 w-full text-[13px] text-ink" value={aiConfig.provider} onChange={(event) => { setAiConfig({ ...aiConfig, provider: event.target.value as AiConfig['provider'] }); setAiNotice(''); }}>
                    <option>OpenAI 兼容</option>
                    <option>Anthropic</option>
                    <option>自定义</option>
                  </select>
                </label>
                <label className="text-[12px] text-muted">模型名
                  <input className="input mt-1 h-9 w-full text-[13px] text-ink" placeholder="例如 gpt-4o-mini" value={aiConfig.model} onChange={(event) => { setAiConfig({ ...aiConfig, model: event.target.value }); setAiNotice(''); }} />
                </label>
                <label className="text-[12px] text-muted sm:col-span-2">Base URL
                  <input className="input mt-1 h-9 w-full text-[13px] text-ink" placeholder="https://api.openai.com/v1" value={aiConfig.baseUrl} onChange={(event) => { setAiConfig({ ...aiConfig, baseUrl: event.target.value }); setAiNotice(''); }} />
                </label>
                <label className="text-[12px] text-muted sm:col-span-2">API Key
                  <input className="input mt-1 h-9 w-full text-[13px] text-ink" type="password" autoComplete="off" placeholder="sk-..." value={aiConfig.apiKey} onChange={(event) => { setAiConfig({ ...aiConfig, apiKey: event.target.value }); setAiNotice(''); }} />
                </label>
              </div>
              <p className="mt-2 text-[11px] text-muted">密钥只保存在当前浏览器，不会上传；正式接入后改为服务端密钥管理。</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="btn-primary" onClick={saveAiSettings}>保存接入配置</button>
                <button className="btn-secondary" disabled title="后端接口尚未接入">测试连接</button>
                {aiNotice && <span className="text-[11px] text-brand">{aiNotice}</span>}
              </div>
            </div>

            <div className="section-panel">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-heading">MCP 服务</h2>
                  <p className="mt-1 text-[12px] text-muted">给 Agent 注册本地或远程 MCP 服务；当前只保存配置，不做握手。</p>
                </div>
                <button className="btn-secondary h-7 shrink-0 px-2 text-[11px]" onClick={addMcpServer}>+ 添加 MCP</button>
              </div>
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
              <p className="mt-1 text-[12px] text-muted">以下端点为占位，鉴权、流式响应和 MCP 服务端随后补上。</p>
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
                  接入步骤：保存模型配置 → 在 Agent 侧填入 HTTP 地址或 MCP 配置 → 调用热词预测接口（占位）获取趋势与推荐指数。接口契约随后端一起确定。
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="section-panel">
            <h2 className="section-heading mb-4 border-b border-line pb-3">账号定位</h2>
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

        {activeTab === 'templates' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h2 className="section-heading">模板库</h2>
              <span className="num text-[12px] text-muted">{templates.length}</span>
            </div>
            <button className="btn-secondary h-8 px-2.5 text-[12px]" onClick={() => setEditing({ template: newTemplate(), isNew: true })}>+ 新建模板</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{templates.map((template) => {
            const usage = usageOf(template.id);
            const guide = templateGuides[template.id];
            const rate = hitRateOf(template.id);
            const hitText = rate.samples === 0 ? '暂无可用样本' : `${Math.round((rate.hits / rate.samples) * 100)}%（${rate.hits}/${rate.samples} 条非商单样本热度 ≥80）`;
            const usageText = usage.total === 0 ? '暂未被采用' : `采用 ${usage.total} 次 · 草稿 ${usage.draft} · 已排期 ${usage.scheduled} · 已拍 ${usage.shot}`;
            return <div
              key={template.id}
              role="button"
              tabIndex={0}
              onClick={() => setEditing({ template, isNew: false })}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setEditing({ template, isNew: false }); } }}
              className="group relative cursor-pointer rounded-lg border border-line bg-white p-3 transition hover:border-brand/40 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 truncate text-[13px] font-medium text-ink">{template.name}</h3>
                <span className="shrink-0 text-[10px] text-muted opacity-0 transition group-hover:opacity-100">编辑</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">{template.platforms.join(' / ')} · {template.fields.length} 字段</div>
              {template.skeletons?.length ? <div className="mt-1.5 flex flex-wrap gap-1">{template.skeletons.map((skeleton) => <span key={skeleton} className="rounded border border-line bg-[#fafafa] px-1 py-0.5 text-[10px] text-muted">{skeleton}</span>)}</div> : null}
              <p className="mt-1.5 line-clamp-1 text-[11px] text-muted">{template.desc || '暂无结构说明'}</p>

              <div className="pointer-events-none invisible absolute left-0 top-full z-30 mt-1 w-[300px] rounded-lg border border-line bg-white p-3 text-[11px] leading-5 text-muted opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100">
                <div className="mb-1 text-[12px] font-medium text-ink">{template.name}</div>
                <p>{template.desc || '暂无结构说明'}</p>
                {guide && <p className="mt-1"><span className="font-medium text-ink">示例：</span>{guide.example}</p>}
                {guide && <p className="mt-1"><span className="font-medium text-ink">制作成本：</span>{guide.cost}</p>}
                <p className="mt-1"><span className="font-medium text-ink">模板命中率：</span>{hitText}</p>
                <p className="mt-0.5"><span className="font-medium text-ink">使用：</span>{usageText}</p>
              </div>
            </div>;
          })}</div>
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
    </div>

    {editing && <TemplateEditorDialog key={editing.template.id} template={editing.template} isNew={editing.isNew} onClose={() => setEditing(null)} onSave={(next) => { onTemplateSave(next); setEditing(null); }} />}
  </section>;
}
