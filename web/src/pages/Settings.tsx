import { useState } from 'react';
import type { Profile } from '../data/entities';
import { templates } from '../data/mock';
import { FACTOR_META } from '../lib/score';

export function Settings({ profile, onChange }: { profile: Profile; onChange: (value: Profile) => void }) {
  const [tag, setTag] = useState('');

  function addTag() {
    const value = tag.trim();
    if (value && !profile.banned.includes(value)) onChange({ ...profile, banned: [...profile.banned, value] });
    setTag('');
  }

  const totalWeight = FACTOR_META.reduce((sum, item) => sum + (profile.weights[item.key] ?? 0), 0);

  return <section className="space-y-5">
    <div>
      <h1 className="text-[20px] font-semibold">设置</h1>
      <p className="mt-1 text-[13px] text-muted">这里的定位、禁忌词、资源与权重会直接参与今日候选的过滤、打分和推荐理由。</p>
    </div>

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

    <div className="section-panel">
      <h2 className="section-heading mb-4 border-b border-line pb-3">模板库 <span className="num ml-1 text-[12px] font-normal text-muted">{templates.length}</span></h2>
      <div className="grid gap-2 sm:grid-cols-2">{templates.map((template) => <div key={template.id} className="rounded-md border border-line bg-[#fafafa] p-3">
        <div className="flex items-center justify-between gap-2"><h3 className="font-medium">{template.name}</h3><span className="text-[11px] text-muted">{template.fields.length} 字段</span></div>
        <p className="mt-1 min-h-[34px] text-[12px] leading-[1.5] text-muted">{template.desc}</p>
      </div>)}</div>
    </div>

    <div className="section-panel">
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
  </section>;
}
