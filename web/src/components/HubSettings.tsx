import { useEffect, useState } from 'react';
import {
  getLlmConfig, getLlmUsage, getAsrConfig, getMonitoringPolicy, hubHealth,
  saveEndpoint, deleteEndpoint, testEndpoint, saveLlmRoles, saveAsrConfig, saveMonitoringPolicy,
} from '../lib/hub';

type LlmEndpoint = { id: string; name: string; baseUrl: string; model: string; keyHint: string };
type LlmConfig = { endpoints?: LlmEndpoint[]; roles?: Record<string, string> };
type LlmUsage = { total?: number; today?: number; byModel?: Record<string, number> } | null;

type AsrProvider = { id: string; label: string; available: boolean; reason: string };
type AsrConfig = {
  config?: {
    whisperCpp?: { binaryPath?: string; modelPath?: string };
    cloud?: { baseUrl?: string; apiKey?: string; keyHint?: string; model?: string };
  };
  providers?: AsrProvider[];
};

type Monitoring = {
  policy?: { windowDays?: number; defaultPerDay?: number; risingPerDay?: number; hotPerDay?: number };
  queue?: { queued?: number; working?: boolean; blockedUntil?: string | null };
};

const ROLE_LABEL: Record<string, string> = {
  light: '轻量任务（分段、打标）',
  deep: '深度任务（报告、改写）',
  fallback: '兜底',
};

const EMPTY_ENDPOINT = { name: '', baseUrl: '', apiKey: '', model: '' };

function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'red' | 'amber' }) {
  const cls = {
    gray: 'border-line bg-[#f4f6f9] text-muted',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-600',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

const inputCls = 'h-8 w-full rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';

/**
 * 模型 / 语音 / 监控配置。可读写，写操作落到 crawler 服务。
 * 没配过时表单是空的，让用户自己填 —— 不预填任何人的 Key。
 */
export function HubSettings() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [llm, setLlm] = useState<LlmConfig | null>(null);
  const [usage, setUsage] = useState<LlmUsage>(null);
  const [asr, setAsr] = useState<AsrConfig | null>(null);
  const [mon, setMon] = useState<Monitoring | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [draft, setDraft] = useState({ ...EMPTY_ENDPOINT });
  const [editingId, setEditingId] = useState<string | null>(null);

  const [asrDraft, setAsrDraft] = useState({ baseUrl: '', apiKey: '', model: '', binPath: '', modelPath: '' });
  const [policyDraft, setPolicyDraft] = useState({ windowDays: '', defaultPerDay: '', risingPerDay: '', hotPerDay: '' });

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const h = await hubHealth();
      setOnline(Boolean(h));
      if (!h) return;
      const [l, u, a, m] = await Promise.allSettled([
        getLlmConfig(), getLlmUsage(), getAsrConfig(), getMonitoringPolicy(),
      ]);
      if (l.status === 'fulfilled') setLlm(l.value as LlmConfig);
      if (u.status === 'fulfilled') setUsage(u.value as LlmUsage);
      if (a.status === 'fulfilled') {
        const cfg = a.value as AsrConfig;
        setAsr(cfg);
        setAsrDraft((prev) => ({
          ...prev,
          baseUrl: cfg.config?.cloud?.baseUrl ?? '',
          model: cfg.config?.cloud?.model ?? '',
          binPath: cfg.config?.whisperCpp?.binaryPath ?? '',
          modelPath: cfg.config?.whisperCpp?.modelPath ?? '',
          apiKey: '',
        }));
      }
      if (m.status === 'fulfilled') {
        const mm = m.value as Monitoring;
        setMon(mm);
        setPolicyDraft({
          windowDays: String(mm.policy?.windowDays ?? ''),
          defaultPerDay: String(mm.policy?.defaultPerDay ?? ''),
          risingPerDay: String(mm.policy?.risingPerDay ?? ''),
          hotPerDay: String(mm.policy?.hotPerDay ?? ''),
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const flash = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(''), 2600); };

  const submitEndpoint = async () => {
    setError(null);
    if (!draft.name.trim() || !draft.baseUrl.trim() || !draft.model.trim()) {
      setError('名称、Base URL、模型名都要填');
      return;
    }
    setBusy('save-endpoint');
    try {
      await saveEndpoint({
        ...(editingId ? { id: editingId } : {}),
        name: draft.name.trim(),
        baseUrl: draft.baseUrl.trim(),
        model: draft.model.trim(),
        ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}),
      });
      setDraft({ ...EMPTY_ENDPOINT });
      setEditingId(null);
      await load(true);
      flash(editingId ? '已更新' : '已添加');
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(null);
    }
  };

  const endpoints = llm?.endpoints ?? [];
  const roles = llm?.roles ?? {};
  const providers = asr?.providers ?? [];
  const policy = mon?.policy ?? {};

  return (
    <div className="space-y-4">
      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] text-emerald-700">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[12px] text-red-600">{error}</div>}

      {/* 模型端点 */}
      <div className="section-panel">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
          <div>
            <h2 className="section-heading">模型接入</h2>
            <p className="mt-1 text-[12px] text-muted">
              填你自己账号的模型服务。Key 只存在本机服务里，保存后这里只显示掩码。
              {online === false && <span className="ml-1 text-red-600">crawler 服务未启动，无法保存</span>}
            </p>
          </div>
        </div>

        {loading && <p className="text-[12px] text-muted">读取中…</p>}

        {!loading && !endpoints.length && (
          <p className="mb-3 rounded-md border border-dashed border-line px-3 py-4 text-center text-[12px] text-muted">
            还没有配置模型。在下面填一个，保存后拆解功能才能用。
          </p>
        )}

        {endpoints.length > 0 && (
          <div className="mb-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-1.5 pr-3 font-medium">名称</th>
                  <th className="py-1.5 pr-3 font-medium">模型</th>
                  <th className="py-1.5 pr-3 font-medium">Base URL</th>
                  <th className="py-1.5 pr-3 font-medium">Key</th>
                  <th className="py-1.5 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {endpoints.map((e) => (
                  <tr key={e.id} className="border-b border-line/60 last:border-0">
                    <td className="py-1.5 pr-3 font-medium">{e.name}</td>
                    <td className="py-1.5 pr-3">{e.model}</td>
                    <td className="max-w-[200px] truncate py-1.5 pr-3 text-muted" title={e.baseUrl}>{e.baseUrl}</td>
                    <td className="py-1.5 pr-3 text-muted">{e.keyHint || '—'}</td>
                    <td className="py-1.5">
                      <div className="flex gap-2 text-[11.5px]">
                        <button
                          type="button"
                          className="text-brand hover:underline"
                          onClick={() => { setEditingId(e.id); setDraft({ name: e.name, baseUrl: e.baseUrl, model: e.model, apiKey: '' }); }}
                        >编辑</button>
                        <button
                          type="button"
                          className="text-muted hover:text-ink"
                          disabled={busy === 'test-' + e.id}
                          onClick={async () => {
                            setBusy('test-' + e.id);
                            try {
                              const r = await testEndpoint(e.id) as { ok?: boolean; reply?: string; reason?: string };
                              flash(r?.ok ? `连通正常：${r.reply ?? ''}` : `不通：${r?.reason ?? '未知原因'}`);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : '测试失败');
                            } finally { setBusy(null); }
                          }}
                        >{busy === 'test-' + e.id ? '测试中' : '测试'}</button>
                        <button
                          type="button"
                          className="text-muted hover:text-red-600"
                          onClick={async () => {
                            if (!window.confirm(`删除端点「${e.name}」？`)) return;
                            try { await deleteEndpoint(e.id); await load(true); flash('已删除'); }
                            catch (err) { setError(err instanceof Error ? err.message : '删除失败'); }
                          }}
                        >删除</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-md border border-line bg-[#fafafa] p-3">
          <h3 className="text-[12.5px] font-medium">{editingId ? '编辑端点' : '添加端点'}</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-[11.5px] text-muted">名称
              <input className={`${inputCls} mt-1`} placeholder="例如 我的硅基流动" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="text-[11.5px] text-muted">模型名
              <input className={`${inputCls} mt-1`} placeholder="例如 deepseek-flash" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
            </label>
            <label className="text-[11.5px] text-muted sm:col-span-2">Base URL
              <input className={`${inputCls} mt-1`} placeholder="https://api.example.com/v1" value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} />
            </label>
            <label className="text-[11.5px] text-muted sm:col-span-2">API Key
              <input className={`${inputCls} mt-1`} type="password" autoComplete="off" placeholder={editingId ? '留空表示不修改' : 'sk-...'} value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })} />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={busy === 'save-endpoint' || online === false} onClick={() => void submitEndpoint()}>
              {busy === 'save-endpoint' ? '保存中…' : editingId ? '保存修改' : '添加'}
            </button>
            {editingId && (
              <button type="button" className="btn-secondary" onClick={() => { setEditingId(null); setDraft({ ...EMPTY_ENDPOINT }); }}>取消编辑</button>
            )}
          </div>
        </div>

        {/* 用途路由 */}
        <div className="mt-3">
          <h3 className="text-[12.5px] font-medium">用途路由</h3>
          <p className="mt-0.5 text-[11.5px] text-muted">哪类任务用哪个模型；留空表示用默认端点。</p>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {(['light', 'deep', 'fallback'] as const).map((role) => (
              <label key={role} className="text-[11.5px] text-muted">{ROLE_LABEL[role]}
                <select
                  className={`${inputCls} mt-1`}
                  value={roles[role] ?? ''}
                  disabled={online === false}
                  onChange={async (e) => {
                    const next = { ...roles, [role]: e.target.value || null };
                    try {
                      await saveLlmRoles({ light: next.light || null, deep: next.deep || null, fallback: next.fallback || null });
                      await load(true);
                      flash('路由已更新');
                    } catch (err) { setError(err instanceof Error ? err.message : '保存失败'); }
                  }}
                >
                  <option value="">未指定</option>
                  {endpoints.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          {usage && (usage.total != null || usage.today != null) && (
            <p className="mt-2 text-[11.5px] text-muted">用量：今日 {usage.today ?? '—'} · 累计 {usage.total ?? '—'}</p>
          )}
        </div>
      </div>

      {/* 语音识别 */}
      <div className="section-panel">
        <h2 className="section-heading">语音识别</h2>
        <p className="mt-1 text-[12px] text-muted">拆解时用于转写。云端填 OpenAI 兼容的语音接口；留空则只用本地通道。</p>

        <ul className="mt-2 space-y-1.5">
          {providers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline gap-2 text-[12.5px]">
              <span className="w-52 shrink-0">{p.label}</span>
              <Badge tone={p.available ? 'green' : 'gray'}>{p.available ? '可用' : '不可用'}</Badge>
              <span className="min-w-0 flex-1 text-[11.5px] text-muted">{p.reason}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-[11.5px] text-muted">云端 Base URL
            <input className={`${inputCls} mt-1`} placeholder="https://api.example.com/v1" value={asrDraft.baseUrl} onChange={(e) => setAsrDraft({ ...asrDraft, baseUrl: e.target.value })} />
          </label>
          <label className="text-[11.5px] text-muted">云端模型
            <input className={`${inputCls} mt-1`} placeholder="例如 whisper-1 / FunAudioLLM/SenseVoiceSmall" value={asrDraft.model} onChange={(e) => setAsrDraft({ ...asrDraft, model: e.target.value })} />
          </label>
          <label className="text-[11.5px] text-muted sm:col-span-2">云端 API Key
            <input className={`${inputCls} mt-1`} type="password" autoComplete="off" placeholder={asr?.config?.cloud?.keyHint ? `已配置（${asr.config.cloud.keyHint}），留空不修改` : '留空表示不用云端'} value={asrDraft.apiKey} onChange={(e) => setAsrDraft({ ...asrDraft, apiKey: e.target.value })} />
          </label>
          <label className="text-[11.5px] text-muted">whisper.cpp 二进制路径
            <input className={`${inputCls} mt-1`} placeholder="留空表示不用本地 whisper" value={asrDraft.binPath} onChange={(e) => setAsrDraft({ ...asrDraft, binPath: e.target.value })} />
          </label>
          <label className="text-[11.5px] text-muted">whisper.cpp 模型路径
            <input className={`${inputCls} mt-1`} placeholder="留空表示不用本地 whisper" value={asrDraft.modelPath} onChange={(e) => setAsrDraft({ ...asrDraft, modelPath: e.target.value })} />
          </label>
        </div>
        <button
          type="button"
          className="btn-primary mt-2"
          disabled={online === false}
          onClick={async () => {
            try {
              await saveAsrConfig({
                cloud: {
                  baseUrl: asrDraft.baseUrl.trim(),
                  model: asrDraft.model.trim(),
                  ...(asrDraft.apiKey.trim() ? { apiKey: asrDraft.apiKey.trim() } : {}),
                },
                whisperCpp: { binaryPath: asrDraft.binPath.trim(), modelPath: asrDraft.modelPath.trim() },
              });
              setAsrDraft({ ...asrDraft, apiKey: '' });
              await load(true);
              flash('语音配置已保存');
            } catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
          }}
        >保存语音配置</button>
      </div>

      {/* 监控策略 */}
      <div className="section-panel">
        <h2 className="section-heading">监控策略</h2>
        <p className="mt-1 text-[12px] text-muted">账号进入监控后，按热度分档决定每天抓几次详情。</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          {([
            ['windowDays', '监控窗口（天）'],
            ['defaultPerDay', '默认（次/日）'],
            ['risingPerDay', '升温（次/日）'],
            ['hotPerDay', '热门（次/日）'],
          ] as const).map(([key, label]) => (
            <label key={key} className="text-[11.5px] text-muted">{label}
              <input
                className={`${inputCls} mt-1`}
                type="number"
                min={1}
                max={key === 'windowDays' ? 90 : 24}
                placeholder={String(policy[key] ?? '')}
                value={policyDraft[key]}
                onChange={(e) => setPolicyDraft({ ...policyDraft, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={online === false}
            onClick={async () => {
              try {
                await saveMonitoringPolicy({
                  windowDays: Number(policyDraft.windowDays) || undefined,
                  defaultPerDay: Number(policyDraft.defaultPerDay) || undefined,
                  risingPerDay: Number(policyDraft.risingPerDay) || undefined,
                  hotPerDay: Number(policyDraft.hotPerDay) || undefined,
                });
                await load(true);
                flash('监控策略已保存');
              } catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
            }}
          >保存策略</button>
          {mon?.queue && (
            <span className="text-[11.5px] text-muted">
              队列：{mon.queue.working ? '正在跑' : '空闲'} · 排队 {mon.queue.queued ?? 0}
              {mon.queue.blockedUntil ? ` · 暂停到 ${String(mon.queue.blockedUntil).slice(0, 16)}` : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
