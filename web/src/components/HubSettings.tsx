import { useEffect, useState } from 'react';
import { getLlmConfig, getAsrConfig, getMonitoringPolicy, getLlmUsage, hubHealth } from '../lib/hub';

type LlmEndpoint = { id: string; name: string; baseUrl: string; model: string; keyHint: string };
type LlmConfig = { endpoints?: LlmEndpoint[]; roles?: Record<string, string> };
type LlmUsage = { total?: number; today?: number; byModel?: Record<string, number> } | null;

type AsrProvider = { id: string; label: string; available: boolean; reason: string };
type AsrConfig = {
  config?: {
    whisperCpp?: { binaryPath?: string; modelPath?: string };
    cloud?: { baseUrl?: string; model?: string; keyHint?: string };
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

function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'red' | 'amber' }) {
  const cls = {
    gray: 'border-line bg-[#f4f6f9] text-muted',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-600',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

/**
 * 真实的模型 / 语音 / 监控配置，数据来自 crawler 服务。
 * 只读展示：写操作（改 Key、改策略）仍在他的服务里做，避免两处都能改导致漂移。
 */
export function HubSettings() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [llm, setLlm] = useState<LlmConfig | null>(null);
  const [usage, setUsage] = useState<LlmUsage>(null);
  const [asr, setAsr] = useState<AsrConfig | null>(null);
  const [mon, setMon] = useState<Monitoring | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const h = await hubHealth();
        setOnline(Boolean(h));
        if (!h) return;
        const [l, u, a, m] = await Promise.allSettled([
          getLlmConfig(), getLlmUsage(), getAsrConfig(), getMonitoringPolicy(),
        ]);
        if (l.status === 'fulfilled') setLlm(l.value as LlmConfig);
        if (u.status === 'fulfilled') setUsage(u.value as LlmUsage);
        if (a.status === 'fulfilled') setAsr(a.value as AsrConfig);
        if (m.status === 'fulfilled') setMon(m.value as Monitoring);
      } catch (e) {
        setError(e instanceof Error ? e.message : '读取失败');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const endpoints = llm?.endpoints ?? [];
  const roles = llm?.roles ?? {};
  const nameOf = (id?: string) => endpoints.find((e) => e.id === id)?.name ?? id ?? '—';
  const providers = asr?.providers ?? [];
  const policy = mon?.policy ?? {};

  return (
    <div className="space-y-4">
      <div className="section-panel">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
          <div>
            <h2 className="section-heading">模型接入（来自 crawler 服务）</h2>
            <p className="mt-1 text-[12px] text-muted">
              真实配置，Key 只在服务端保存，这里只显示掩码。
              {online === false && <span className="ml-1 text-red-600">crawler 未启动</span>}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">已接入</span>
        </div>

        {loading && <p className="text-[12px] text-muted">读取中…</p>}
        {error && <p className="text-[12px] text-red-600">{error}</p>}

        {!loading && !endpoints.length && online !== false && (
          <p className="text-[12px] text-muted">还没有配置模型端点，去 crawler 的设置页添加。</p>
        )}

        {endpoints.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-line text-left text-muted">
                    <th className="py-1.5 pr-3 font-medium">名称</th>
                    <th className="py-1.5 pr-3 font-medium">模型</th>
                    <th className="py-1.5 pr-3 font-medium">Base URL</th>
                    <th className="py-1.5 font-medium">Key</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map((e) => (
                    <tr key={e.id} className="border-b border-line/60 last:border-0">
                      <td className="py-1.5 pr-3 font-medium">{e.name}</td>
                      <td className="py-1.5 pr-3">{e.model}</td>
                      <td className="max-w-[240px] truncate py-1.5 pr-3 text-muted" title={e.baseUrl}>{e.baseUrl}</td>
                      <td className="py-1.5 text-muted">{e.keyHint || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3">
              <h3 className="text-[12.5px] font-medium">用途路由</h3>
              <ul className="mt-1 space-y-1 text-[12px]">
                {Object.entries(roles).map(([role, id]) => (
                  <li key={role} className="flex flex-wrap items-baseline gap-2">
                    <span className="w-44 shrink-0 text-muted">{ROLE_LABEL[role] || role}</span>
                    <Badge tone="green">{nameOf(id)}</Badge>
                  </li>
                ))}
                {!Object.keys(roles).length && <li className="text-muted">未配置</li>}
              </ul>
            </div>

            {usage && (usage.total != null || usage.today != null) && (
              <p className="mt-2 text-[11.5px] text-muted">
                用量：今日 {usage.today ?? '—'} · 累计 {usage.total ?? '—'}
              </p>
            )}
          </>
        )}
      </div>

      <div className="section-panel">
        <h2 className="section-heading">语音识别通道</h2>
        <p className="mt-1 text-[12px] text-muted">拆解时的转写通道，按可用性自动选择。</p>
        <ul className="mt-2 space-y-1.5">
          {providers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline gap-2 text-[12.5px]">
              <span className="w-52 shrink-0">{p.label}</span>
              <Badge tone={p.available ? 'green' : 'gray'}>{p.available ? '可用' : '不可用'}</Badge>
              <span className="min-w-0 flex-1 text-[11.5px] text-muted">{p.reason}</span>
            </li>
          ))}
          {!providers.length && !loading && <li className="text-[12px] text-muted">未读取到通道信息</li>}
        </ul>
        {asr?.config?.cloud?.model && (
          <p className="mt-2 text-[11.5px] text-muted">
            云端：{asr.config.cloud.model} · {asr.config.cloud.baseUrl} · Key {asr.config.cloud.keyHint || '—'}
          </p>
        )}
      </div>

      <div className="section-panel">
        <h2 className="section-heading">监控策略</h2>
        <p className="mt-1 text-[12px] text-muted">账号进入监控后，按热度分档决定每天抓几次详情。</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          {[
            ['监控窗口', `${policy.windowDays ?? '—'} 天`],
            ['默认频次', `${policy.defaultPerDay ?? '—'} 次/日`],
            ['升温作品', `${policy.risingPerDay ?? '—'} 次/日`],
            ['热门作品', `${policy.hotPerDay ?? '—'} 次/日`],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-md border border-line bg-[#fafafa] px-3 py-2">
              <div className="text-[11.5px] text-muted">{k}</div>
              <div className="mt-0.5 text-[13px] font-medium">{v}</div>
            </div>
          ))}
        </div>
        {mon?.queue && (
          <p className="mt-2 text-[11.5px] text-muted">
            队列：{mon.queue.working ? '正在跑' : '空闲'} · 排队 {mon.queue.queued ?? 0}
            {mon.queue.blockedUntil ? ` · 暂停到 ${String(mon.queue.blockedUntil).slice(0, 16)}` : ''}
          </p>
        )}
      </div>
    </div>
  );
}
