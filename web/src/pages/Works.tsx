import { Fragment, useMemo, useState } from 'react';
import { works, workStats, type Work } from '../data/works';
import { templates } from '../data/mock';

type Filter = 'all' | 'zero' | 'sponsored' | 'reusable';

const filters: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'zero', label: '零拍摄可复用' },
  { key: 'sponsored', label: '商单' },
  { key: 'reusable', label: '可迁移 ≥4' },
];

function templateName(id: Work['templateId']) {
  if (!id) return '—';
  return templates.find((t) => t.id === id)?.name ?? '—';
}

function SponsoredTag({ work }: { work: Work }) {
  if (work.sponsored === 'no') return <span className="text-muted">否</span>;
  if (work.sponsored === 'yes') {
    return <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">是 · {work.sponsor}</span>;
  }
  return <span className="rounded border border-line px-1.5 py-0.5 text-[11px] text-muted">存疑</span>;
}

export function Works() {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const sorted = [...works].sort((a, b) => b.transferability - a.transferability);
    if (filter === 'zero') return sorted.filter((w) => w.zeroShot);
    if (filter === 'sponsored') return sorted.filter((w) => w.sponsored !== 'no');
    if (filter === 'reusable') return sorted.filter((w) => w.transferability >= 4);
    return sorted;
  }, [filter]);

  return <section>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[20px] font-semibold tracking-tight">作品卡库</h1>
          <span className="text-[12px] text-muted">{workStats.total} 条已拆 · 全部看过首帧和联系表</span>
        </div>
        <p className="mt-1 text-[13px] text-muted">
          商单 {workStats.sponsored} 条（{Math.round((workStats.sponsored / workStats.total) * 100)}%）· 零拍摄可复用 {workStats.zeroShot} 条 · 可迁移 ≥4 的 {workStats.reusable} 条
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-md border px-2.5 py-1 text-[12px] ${filter === f.key ? 'border-brand bg-blue-50 text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>

    <div className="overflow-hidden rounded-md border border-line bg-white">
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-line bg-[#fafafa] text-left text-muted">
            <th className="px-3 py-2 font-medium">账号</th>
            <th className="px-3 py-2 font-medium">标题</th>
            <th className="px-3 py-2 font-medium">时长</th>
            <th className="px-3 py-2 font-medium">切镜/分</th>
            <th className="px-3 py-2 font-medium">钩子</th>
            <th className="px-3 py-2 font-medium">母题 · 层级</th>
            <th className="px-3 py-2 font-medium">商单</th>
            <th className="px-3 py-2 text-right font-medium">可迁移</th>
          </tr>
        </thead>
        <tbody>
          {list.map((w) => (
            <Fragment key={w.id}>
              <tr
                onClick={() => setOpenId(openId === w.id ? null : w.id)}
                className="cursor-pointer border-b border-line last:border-0 hover:bg-[#fcfcfc]"
              >
                <td className="whitespace-nowrap px-3 py-2 font-medium">{w.account}</td>
                <td className="px-3 py-2">
                  <span className="text-ink">{w.title}</span>
                  {w.zeroShot && <span className="ml-1.5 rounded border border-emerald-300 bg-emerald-50 px-1 py-0.5 text-[10px] text-emerald-700">零拍摄</span>}
                </td>
                <td className="num whitespace-nowrap px-3 py-2 text-muted">{w.durationS}s</td>
                <td className="num whitespace-nowrap px-3 py-2 text-muted">{w.cutsPerMin}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted">{w.hookType}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted">{w.motif} · {w.layer}</td>
                <td className="whitespace-nowrap px-3 py-2"><SponsoredTag work={w} /></td>
                <td className={`num px-3 py-2 text-right font-semibold ${w.transferability >= 4 ? 'text-emerald-700' : w.transferability <= 2 ? 'text-muted' : 'text-ink'}`}>{w.transferability}</td>
              </tr>
              {openId === w.id && (
                <tr key={`${w.id}-detail`} className="border-b border-line bg-[#fafafa] last:border-0">
                  <td colSpan={8} className="px-3 py-3">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px]">
                      <span><span className="text-muted">结论 · </span>{w.summary}</span>
                      <span><span className="text-muted">对应模板 · </span>{templateName(w.templateId)}</span>
                      <span><span className="text-muted">节奏 · </span>{w.pacing}（中位镜头 {w.medianShotS}s）</span>
                      <a className="text-brand hover:underline" href={w.url} target="_blank" rel="noreferrer">打开原片</a>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>

    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted">
      <span>切镜与中位镜头由 ffmpeg 计算，指标来自解析接口</span>
      <span>钩子、母题、可迁移性为人工看片判定</span>
      <span>商单按品牌露出/角标/话题判定，存疑的不进模板命中率统计</span>
    </div>
  </section>;
}
