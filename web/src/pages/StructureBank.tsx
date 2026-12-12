import { useEffect, useState } from 'react';
import { getStructureBank, getStatsOverview, getPatternBank, getItemScore, getAccountProfile, listAccounts } from '../lib/hub';

type Slot = {
  label: string;
  totalCount: number;
  videosWith: number;
  videoCoverage: number;
  perVideo: number;
  medianRatio: number | null;
  medianPosition: number | null;
};

type Bank = {
  videos: number;
  avgSegments: number | null;
  slots: Slot[];
  openers: { label: string; count: number; share: number }[];
  closers: { label: string; count: number; share: number }[];
  sequences: { sequence: string; count: number }[];
};

type Overview = { accounts: number; items: number; downloaded: number; analyzed: number; reports: number };
type Patterns = { total: number; items: { text: string; account: string; itemId: number; kind?: string }[] };

type Mode = { value: string | null; count: number; dist: Record<string, number> };
type Profile = {
  account: { id: number; name: string };
  sampleCount: number;
  analyzedCount: number;
  style: {
    expression: Mode; persona: string | null; pacing: Mode; production: string | null;
    on_camera: string | null; tone: string | null; duration_band: Mode; cadence: string | null;
  };
  direction: {
    motif: string | null; track: string | null; audience: string | null;
    layer: string | null; shelf_life: string | null;
  };
  stability: Record<string, { topShare: number; stable: boolean }>;
  generatedAt?: string;
  dataSource?: { kind: string; db: string };
  reasoning: { text: string | null; textError: string | null; model: string | null };
};
type Score = {
  itemId: number; title: string; account: string;
  likes: number | null; baselineLikes: number | null; heat: number | null; heatNote: string;
  segments: number; segPerMin: number | null; imbalance: number | null; patterns: number; risks: number;
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? '—' : `${(v * 100).toFixed(d)}%`);

export function StructureBank() {
  const [bank, setBank] = useState<Bank | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [patterns, setPatterns] = useState<Patterns | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 账号画像
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [profileId, setProfileId] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => { void loadAccountsOnce(); }, []);

  async function loadAccountsOnce() {
    try {
      const list = await listAccounts() as { id: number; name: string }[];
      setAccounts(list ?? []);
      if (list?.length) setProfileId(String(list[0].id));
    } catch { /* 忽略，画像区会显示为空 */ }
  }

  async function generateProfile() {
    if (!profileId) return;
    setProfileBusy(true);
    setProfileError(null);
    try {
      const p = await getAccountProfile(Number(profileId)) as Profile;
      setProfile(p);
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : '生成失败');
    } finally {
      setProfileBusy(false);
    }
  }

  useEffect(() => {
    (async () => {
      // 三个接口分开拿：任何一个挂了，其余部分照常显示，并指出是哪个失败
      const [b, o, p] = await Promise.allSettled([
        getStructureBank(), getStatsOverview(), getPatternBank(),
      ]);
      if (b.status === 'fulfilled') setBank(b.value as Bank);
      if (o.status === 'fulfilled') setOv(o.value as Overview);
      if (p.status === 'fulfilled') setPatterns(p.value as Patterns);

      const failed = [
        b.status === 'rejected' ? '结构统计' : null,
        o.status === 'rejected' ? '总览' : null,
        p.status === 'rejected' ? '套路库' : null,
      ].filter(Boolean);
      if (failed.length) {
        const reason = [b, o, p].find((x) => x.status === 'rejected');
        const msg = reason && 'reason' in reason && reason.reason instanceof Error ? reason.reason.message : '';
        setError(`${failed.join('、')}读取失败${msg ? `（${msg}）` : ''}`);
      }
      setLoading(false);
    })();
  }, []);

  if (loading) return <div className="section-panel text-[12.5px] text-muted">统计中…</div>;
  if (error) return <div className="section-panel text-[12.5px] text-red-600">{error}</div>;
  if (!bank) return null;

  const maxCoverage = Math.max(...bank.slots.map(s => s.videoCoverage), 0.01);

  return (
    <div className="space-y-4">
      {/* 账号画像 */}
      <div className="section-panel">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="section-heading">账号画像</h2>
            <p className="mt-1 text-[12px] text-muted">
              风格 8 字段 + 方向 5 字段。规则算时长与节奏，读报告推断表达形态，文本模型判人设与方向。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={profileId}
              onChange={(e) => { setProfileId(e.target.value); setProfile(null); }}
              className="h-8 rounded-md border border-line bg-white px-2 text-[12px]"
            >
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              {!accounts.length && <option value="">（没有账号）</option>}
            </select>
            <button type="button" className="btn-primary" disabled={!profileId || profileBusy} onClick={() => void generateProfile()}>
              {profileBusy ? '分析中…' : '生成画像'}
            </button>
          </div>
        </div>

        {profileError && <p className="mt-2 text-[12px] text-red-600">{profileError}</p>}

        {profile && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
              <span className="font-medium text-ink">{profile.account.name}</span>
              <span>样本 {profile.sampleCount} 条 · 已拆解 {profile.analyzedCount} 条</span>
              {profile.reasoning.model && <span>· 模型 {profile.reasoning.model}</span>}
              {profile.generatedAt && <span>· 生成于 {new Date(profile.generatedAt).toLocaleTimeString()}</span>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <h3 className="text-[12.5px] font-medium">风格</h3>
                <ul className="mt-1 space-y-1 text-[12px]">
                  {([
                    ['expression', '表达形态'], ['persona', '人设'], ['pacing', '节奏'],
                    ['production', '制作规格'], ['on_camera', '出镜'], ['tone', '情绪基调'],
                    ['duration_band', '时长带'], ['cadence', '更新频率'],
                  ] as const).map(([k, label]) => {
                    const raw = profile.style[k];
                    const isMode = raw && typeof raw === 'object';
                    const val = isMode ? raw.value : raw;
                    const stab = profile.stability[k];
                    return (
                      <li key={k} className="flex flex-wrap items-baseline gap-2">
                        <span className="w-16 shrink-0 text-muted">{label}</span>
                        <span className="text-ink">{val ?? '未测'}</span>
                        {isMode && stab && (
                          <span className={`text-[10.5px] ${stab.stable ? 'text-emerald-600' : 'text-amber-600'}`}>
                            {Math.round(stab.topShare * 100)}%{stab.stable ? '稳' : '漂'}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div>
                <h3 className="text-[12.5px] font-medium">方向</h3>
                <ul className="mt-1 space-y-1 text-[12px]">
                  {([
                    ['motif', '母题'], ['track', '赛道'], ['audience', '受众'],
                    ['layer', '层级'], ['shelf_life', '时效'],
                  ] as const).map(([k, label]) => (
                    <li key={k} className="flex items-baseline gap-2">
                      <span className="w-16 shrink-0 text-muted">{label}</span>
                      <span className="text-ink">{profile.direction[k] ?? '未测'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {profile.reasoning.text && (
              <p className="rounded-md border border-line bg-[#fafafa] px-3 py-2 text-[11.5px] leading-5 text-muted">
                判断依据：{profile.reasoning.text}
              </p>
            )}
            {profile.reasoning.textError && (
              <p className="text-[11.5px] text-amber-700">文本字段没跑通：{profile.reasoning.textError}</p>
            )}
          </div>
        )}

        {!profile && !profileBusy && (
          <p className="mt-2 text-[12px] text-muted">选一个账号，点「生成画像」。会读它的作品标题、拆解报告与分段。</p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['账号', ov?.accounts],
          ['作品', ov?.items],
          ['已下载', ov?.downloaded],
          ['已拆解', ov?.analyzed],
        ].map(([k, v]) => (
          <div key={String(k)} className="section-panel">
            <div className="text-[11.5px] text-muted">{k}</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums">{v ?? '—'}</div>
          </div>
        ))}
      </div>

      <div className="section-panel">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-heading">结构银行</h2>
          <span className="text-[11.5px] text-muted">
            基于 {bank.videos} 条已拆解视频 · 平均 {bank.avgSegments} 段/条
          </span>
        </div>
        <p className="mt-1 text-[12px] text-muted">
          「覆盖」= 多少条视频里出现这个结构段；「占比」= 该段时长占全片比例的中位数；「位置」= 在片中的相对位置（0 开头，1 结尾）。
        </p>

        <div className="mt-3 space-y-2">
          {bank.slots.map((s) => (
            <div key={s.label} className="rounded-md border border-line bg-white p-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="w-16 shrink-0 text-[13px] font-medium">{s.label}</span>
                <span className="text-[12px] tabular-nums text-ink">覆盖 {pct(s.videoCoverage)}</span>
                <span className="text-[12px] tabular-nums text-muted">每条 {s.perVideo} 次</span>
                <span className="text-[12px] tabular-nums text-muted">占比 {pct(s.medianRatio, 1)}</span>
                <span className="text-[12px] tabular-nums text-muted">位置 {s.medianPosition?.toFixed(2) ?? '—'}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#eef1f5]">
                <div className="h-full rounded-full bg-brand" style={{ width: `${(s.videoCoverage / maxCoverage) * 100}%` }} />
              </div>
            </div>
          ))}
          {!bank.slots.length && <p className="text-[12.5px] text-muted">还没有拆解报告，先拆几条。</p>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="section-panel">
          <h3 className="text-[13px] font-semibold">开场用的是什么</h3>
          <ul className="mt-2 space-y-1">
            {bank.openers.map((o) => (
              <li key={o.label} className="flex items-baseline gap-2 text-[12.5px]">
                <span className="w-16 shrink-0">{o.label}</span>
                <span className="tabular-nums text-muted">{o.count} 条</span>
                <span className="ml-auto tabular-nums text-ink">{pct(o.share)}</span>
              </li>
            ))}
            {!bank.openers.length && <li className="text-[12.5px] text-muted">—</li>}
          </ul>
        </div>
        <div className="section-panel">
          <h3 className="text-[13px] font-semibold">收尾用的是什么</h3>
          <ul className="mt-2 space-y-1">
            {bank.closers.map((o) => (
              <li key={o.label} className="flex items-baseline gap-2 text-[12.5px]">
                <span className="w-16 shrink-0">{o.label}</span>
                <span className="tabular-nums text-muted">{o.count} 条</span>
                <span className="ml-auto tabular-nums text-ink">{pct(o.share)}</span>
              </li>
            ))}
            {!bank.closers.length && <li className="text-[12.5px] text-muted">—</li>}
          </ul>
        </div>
      </div>

      <div className="section-panel">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold">可复用套路库</h3>
          <span className="text-[11.5px] text-muted">共 {patterns?.total ?? 0} 条</span>
        </div>
        <ul className="mt-2 space-y-1.5">
          {(patterns?.items ?? []).slice(0, 40).map((p, i) => (
            <li key={i} className="flex gap-2 text-[12.5px] leading-5">
              <span className="shrink-0 text-[11px] text-muted">{p.kind === 'adapt' ? '改写' : '套路'}</span>
              <span className="text-ink/85">{p.text}</span>
            </li>
          ))}
          {!patterns?.items?.length && <li className="text-[12.5px] text-muted">还没有积累。</li>}
        </ul>
      </div>
    </div>
  );
}

export function useScore(itemId: number | null) {
  const [score, setScore] = useState<Score | null>(null);
  useEffect(() => {
    if (!itemId) { setScore(null); return; }
    let alive = true;
    getItemScore(itemId).then((s) => { if (alive) setScore(s as Score); }).catch(() => { if (alive) setScore(null); });
    return () => { alive = false; };
  }, [itemId]);
  return score;
}
