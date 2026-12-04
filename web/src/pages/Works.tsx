import { Fragment, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Template, TemplateId } from '../types';
import type { Material, TopicCluster, WorkCard } from '../data/entities';
import { newId } from '../lib/storage';
import { isHttpUrl } from '../lib/url';
import { Materials } from './Materials';
import { Topics } from './Topics';

type Filter = 'all' | 'zero' | 'sponsored' | 'reusable';
export type WorksTab = 'cards' | 'materials' | 'topics';

const filters: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'zero', label: '零拍摄可复用' },
  { key: 'sponsored', label: '商单' },
  { key: 'reusable', label: '可迁移 ≥4' },
];

function templateName(id: TemplateId | null, templates: Template[]) {
  if (!id) return '—';
  return templates.find((t) => t.id === id)?.name ?? '—';
}

function SponsoredTag({ work }: { work: WorkCard }) {
  if (work.sponsored === 'no') return <span className="text-muted">否</span>;
  if (work.sponsored === 'yes') {
    return <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">是 · {work.sponsor}</span>;
  }
  return <span className="rounded border border-line px-1.5 py-0.5 text-[11px] text-muted">存疑</span>;
}

type CardDraft = {
  account: string;
  followers: string;
  title: string;
  url: string;
  durationS: string;
  cutsPerMin: string;
  medianShotS: string;
  pacing: WorkCard['pacing'];
  hookType: string;
  motif: string;
  layer: string;
  sponsored: WorkCard['sponsored'];
  sponsor: string;
  transferability: string;
  summary: string;
  templateId: string;
  zeroShot: boolean;
  evidence: string;
  notes: string;
};

function toCardDraft(card: WorkCard | null): CardDraft {
  return {
    account: card?.account ?? '',
    followers: card?.followers ?? '',
    title: card?.title ?? '',
    url: card?.url ?? '',
    durationS: card ? String(card.durationS) : '',
    cutsPerMin: card ? String(card.cutsPerMin) : '',
    medianShotS: card ? String(card.medianShotS) : '',
    pacing: card?.pacing ?? '中',
    hookType: card?.hookType ?? '',
    motif: card?.motif ?? '',
    layer: card?.layer ?? '',
    sponsored: card?.sponsored ?? 'no',
    sponsor: card?.sponsor ?? '',
    transferability: card ? String(card.transferability) : '3',
    summary: card?.summary ?? '',
    templateId: card?.templateId ?? '',
    zeroShot: card?.zeroShot ?? false,
    evidence: card?.evidence ?? '',
    notes: card?.notes ?? '',
  };
}

function toInt(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

function toDecimal(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 10) / 10 : 0;
}

function toTransferability(value: string): number {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(5, Math.max(1, parsed));
}

function FormField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="text-[11px] text-muted">{label}</span>
      {children}
    </label>
  );
}

function WorkCardForm({ initial, templates, onSave, onCancel }: { initial: WorkCard | null; templates: Template[]; onSave: (card: WorkCard) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<CardDraft>(() => toCardDraft(initial));
  const [error, setError] = useState('');

  function patch(part: Partial<CardDraft>) {
    setDraft((prev) => ({ ...prev, ...part }));
    setError('');
  }

  function submit() {
    if (!draft.account.trim() || !draft.title.trim() || !draft.url.trim()) {
      setError('账号、标题、原片链接为必填');
      return;
    }
    if (!isHttpUrl(draft.url)) {
      setError('原片链接需要以 http:// 或 https:// 开头');
      return;
    }
    const now = new Date().toISOString();
    onSave({
      id: initial?.id ?? newId(),
      account: draft.account.trim(),
      followers: draft.followers.trim(),
      title: draft.title.trim(),
      url: draft.url.trim(),
      durationS: toInt(draft.durationS),
      cutsPerMin: toDecimal(draft.cutsPerMin),
      medianShotS: toDecimal(draft.medianShotS),
      pacing: draft.pacing,
      hookType: draft.hookType.trim() || '未标注',
      motif: draft.motif.trim() || '未标注',
      layer: draft.layer.trim() || '未标注',
      sponsored: draft.sponsored,
      sponsor: draft.sponsored === 'yes' ? draft.sponsor.trim() : undefined,
      transferability: toTransferability(draft.transferability),
      summary: draft.summary.trim(),
      templateId: draft.templateId ? (draft.templateId as TemplateId) : null,
      zeroShot: draft.zeroShot,
      evidence: draft.evidence.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      materialId: initial?.materialId,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    });
  }

  return (
    <div className="section-panel mb-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-heading">{initial ? '编辑作品卡' : '新建作品卡'}</h2>
        <span className="text-[11px] text-muted">时长、切镜、可迁移性按人工拆解结论填，别猜</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <FormField label="账号 *">
          <input className="input h-8" value={draft.account} onChange={(event) => patch({ account: event.target.value })} />
        </FormField>
        <FormField label="粉丝数">
          <input className="input h-8" placeholder="如 36.3万" value={draft.followers} onChange={(event) => patch({ followers: event.target.value })} />
        </FormField>
        <FormField label="标题 *" className="sm:col-span-2">
          <input className="input h-8" value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
        </FormField>
        <FormField label="原片链接 *" className="sm:col-span-2">
          <input className="input h-8" placeholder="https://www.douyin.com/video/..." value={draft.url} onChange={(event) => patch({ url: event.target.value })} />
        </FormField>
        <FormField label="时长（秒）">
          <input className="input h-8" inputMode="numeric" value={draft.durationS} onChange={(event) => patch({ durationS: event.target.value })} />
        </FormField>
        <FormField label="节奏">
          <select className="input h-8" value={draft.pacing} onChange={(event) => patch({ pacing: event.target.value as WorkCard['pacing'] })}>
            <option value="快">快</option>
            <option value="中">中</option>
            <option value="慢">慢</option>
          </select>
        </FormField>
        <FormField label="切镜 / 分">
          <input className="input h-8" inputMode="decimal" value={draft.cutsPerMin} onChange={(event) => patch({ cutsPerMin: event.target.value })} />
        </FormField>
        <FormField label="中位镜头（秒）">
          <input className="input h-8" inputMode="decimal" value={draft.medianShotS} onChange={(event) => patch({ medianShotS: event.target.value })} />
        </FormField>
        <FormField label="开头钩子">
          <input className="input h-8" placeholder="如 反常识断言" value={draft.hookType} onChange={(event) => patch({ hookType: event.target.value })} />
        </FormField>
        <FormField label="母题">
          <input className="input h-8" placeholder="如 工具实测" value={draft.motif} onChange={(event) => patch({ motif: event.target.value })} />
        </FormField>
        <FormField label="层级">
          <input className="input h-8" placeholder="资讯 / 解读 / 方法 / 观点" value={draft.layer} onChange={(event) => patch({ layer: event.target.value })} />
        </FormField>
        <FormField label="商单">
          <select className="input h-8" value={draft.sponsored} onChange={(event) => patch({ sponsored: event.target.value as WorkCard['sponsored'] })}>
            <option value="no">否</option>
            <option value="suspected">存疑</option>
            <option value="yes">是</option>
          </select>
        </FormField>
        <FormField label="品牌方">
          <input className="input h-8" disabled={draft.sponsored !== 'yes'} placeholder="选「是」时填" value={draft.sponsor} onChange={(event) => patch({ sponsor: event.target.value })} />
        </FormField>
        <FormField label="可迁移性（1–5）">
          <input className="input h-8" inputMode="numeric" value={draft.transferability} onChange={(event) => patch({ transferability: event.target.value })} />
        </FormField>
        <FormField label="对应模板" className="sm:col-span-2">
          <select className="input h-8" value={draft.templateId} onChange={(event) => patch({ templateId: event.target.value })}>
            <option value="">学不了 / 暂不归类</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </select>
        </FormField>
        <label className="flex items-center gap-2 text-[12px] sm:col-span-2">
          <input type="checkbox" checked={draft.zeroShot} onChange={(event) => patch({ zeroShot: event.target.checked })} />
          素材零成本（截图 / 录屏即可）
        </label>
        <FormField label="结论（一句话说清为什么值得抄）" className="sm:col-span-4">
          <input className="input h-8" value={draft.summary} onChange={(event) => patch({ summary: event.target.value })} />
        </FormField>
        <FormField label="拆解证据" className="sm:col-span-2">
          <input className="input h-8" placeholder="截图 / 联系表位置、抽帧说明" value={draft.evidence} onChange={(event) => patch({ evidence: event.target.value })} />
        </FormField>
        <FormField label="备注" className="sm:col-span-2">
          <input className="input h-8" value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />
        </FormField>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={submit}>{initial ? '保存修改' : '保存作品卡'}</button>
        <button className="btn-secondary" onClick={onCancel}>取消</button>
        {error && <span className="text-[12px] text-red-600">{error}</span>}
      </div>
    </div>
  );
}

type WorksProps = {
  tab: WorksTab;
  onTabChange: (tab: WorksTab) => void;
  /** 从首页背景图定位到对应作品 */
  focus?: { workId: string; query: string; category: string } | null;
  cards: WorkCard[];
  materials: Material[];
  clusters: TopicCluster[];
  templates: Template[];
  onCardsChange: (next: WorkCard[]) => void;
  onMaterialsChange: (next: Material[]) => void;
  onClustersChange: (next: TopicCluster[]) => void;
  onAdopt: (work: WorkCard, templateId: TemplateId) => void;
};

export function Works({ tab, onTabChange, focus, cards, materials, clusters, templates, onCardsChange, onMaterialsChange, onClustersChange, onAdopt }: WorksProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState('全部');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<WorkCard | 'new' | null>(null);

  useEffect(() => {
    if (!focus) return;
    setFilter('all');
    setCategory(focus.category || '全部');
    setQuery(focus.query);
    setOpenId(focus.workId);
  }, [focus]);

  const stats = useMemo(() => {
    const total = cards.length;
    return {
      total,
      sponsored: cards.filter((w) => w.sponsored !== 'no').length,
      zeroShot: cards.filter((w) => w.zeroShot).length,
      reusable: cards.filter((w) => w.transferability >= 4).length,
    };
  }, [cards]);

  const list = useMemo(() => {
    let sorted = [...cards].sort((a, b) => b.transferability - a.transferability);
    if (filter === 'zero') sorted = sorted.filter((w) => w.zeroShot);
    else if (filter === 'sponsored') sorted = sorted.filter((w) => w.sponsored !== 'no');
    else if (filter === 'reusable') sorted = sorted.filter((w) => w.transferability >= 4);
    if (category !== '全部') sorted = sorted.filter((w) => w.motif === category);
    const keyword = query.trim().toLowerCase();
    if (keyword) sorted = sorted.filter((w) => `${w.title} ${w.account} ${w.hookType} ${w.summary}`.toLowerCase().includes(keyword));
    return sorted;
  }, [cards, filter, category, query]);

  const motifs = useMemo(() => Array.from(new Set(cards.map((card) => card.motif).filter(Boolean))), [cards]);

  function saveCard(card: WorkCard) {
    onCardsChange(cards.some((item) => item.id === card.id) ? cards.map((item) => (item.id === card.id ? card : item)) : [card, ...cards]);
    setEditing(null);
    setOpenId(card.id);
  }

  function removeCard(card: WorkCard) {
    if (!window.confirm(`删除作品卡「${card.title}」？`)) return;
    onCardsChange(cards.filter((item) => item.id !== card.id));
    if (openId === card.id) setOpenId(null);
    if (editing !== 'new' && editing?.id === card.id) setEditing(null);
  }

  const sponsoredRate = stats.total ? Math.round((stats.sponsored / stats.total) * 100) : 0;

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          <button
            className={`rounded-md border px-3 py-1.5 text-[12px] ${tab === 'cards' ? 'border-brand bg-blue-50 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
            onClick={() => onTabChange('cards')}
          >
            作品卡 {cards.length}
          </button>
          <button
            className={`rounded-md border px-3 py-1.5 text-[12px] ${tab === 'materials' ? 'border-brand bg-blue-50 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
            onClick={() => onTabChange('materials')}
          >
            素材库 {materials.length}
          </button>
          <button
            className={`rounded-md border px-3 py-1.5 text-[12px] ${tab === 'topics' ? 'border-brand bg-blue-50 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
            onClick={() => onTabChange('topics')}
          >
            话题 {clusters.length}
          </button>
        </div>
        {tab === 'cards' && !editing && <button className="btn-primary" onClick={() => setEditing('new')}>+ 新建作品卡</button>}
      </div>

      {tab === 'topics' ? (
        <Topics clusters={clusters} materials={materials} onChange={onClustersChange} />
      ) : tab === 'materials' ? (
        <Materials materials={materials} onChange={onMaterialsChange} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-baseline gap-3">
                <h1 className="text-[20px] font-semibold tracking-tight">作品卡库</h1>
                <span className="text-[12px] text-muted">{stats.total} 条 · {cards.filter((card) => !card.demo).length} 条真实拆解 · {cards.filter((card) => card.demo).length} 条演示样本</span>
              </div>
              <p className="mt-1 text-[13px] text-muted">
                商单 {stats.sponsored} 条（{sponsoredRate}%）· 零拍摄可复用 {stats.zeroShot} 条 · 可迁移 ≥4 的 {stats.reusable} 条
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

          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-muted">二级检索</span>
            {['全部', ...motifs].map((motif) => (
              <button
                key={motif}
                type="button"
                onClick={() => setCategory(motif)}
                aria-pressed={category === motif}
                className={`rounded-full border px-2.5 py-1 text-[12px] transition ${category === motif ? 'border-brand bg-blue-50 font-medium text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
              >
                {motif}
              </button>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-[380px]">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted" aria-hidden="true">⌕</span>
              <input className="input h-9 w-full pl-8" placeholder="搜索标题 / 账号 / 钩子 / 摘要" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="作品卡关键词检索" />
            </div>
            <span className="text-[11px] text-muted">命中 {list.length} 条</span>
            {(category !== '全部' || query.trim()) && <button type="button" className="text-[11px] text-brand hover:underline" onClick={() => { setQuery(''); setCategory('全部'); }}>清除筛选</button>}
          </div>

          {editing && (
            <WorkCardForm
              key={editing === 'new' ? 'new' : editing.id}
              initial={editing === 'new' ? null : editing}
              templates={templates}
              onSave={saveCard}
              onCancel={() => setEditing(null)}
            />
          )}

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
                  <th className="px-3 py-2 text-right font-medium">操作</th>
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
                        <a href={w.url} target="_blank" rel="noreferrer" className="text-ink hover:text-brand hover:underline" onClick={(event) => event.stopPropagation()}>{w.title} <span className="text-muted">↗</span></a>
                        {w.demo && <span className="ml-1.5 rounded border border-line px-1 py-0.5 text-[10px] text-muted">演示</span>}
                        {w.zeroShot && <span className="ml-1.5 rounded border border-emerald-300 bg-emerald-50 px-1 py-0.5 text-[10px] text-emerald-700">零拍摄</span>}
                      </td>
                      <td className="num whitespace-nowrap px-3 py-2 text-muted">{w.durationS}s</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-muted">{w.cutsPerMin}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{w.hookType}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{w.motif} · {w.layer}</td>
                      <td className="whitespace-nowrap px-3 py-2"><SponsoredTag work={w} /></td>
                      <td className={`num px-3 py-2 text-right font-semibold ${w.transferability >= 4 ? 'text-emerald-700' : w.transferability <= 2 ? 'text-muted' : 'text-ink'}`}>{w.transferability}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button
                          className="text-brand hover:underline"
                          onClick={(event) => { event.stopPropagation(); setEditing(w); }}
                        >
                          编辑
                        </button>
                        <button
                          className="ml-3 text-muted hover:text-red-600"
                          onClick={(event) => { event.stopPropagation(); removeCard(w); }}
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                    {openId === w.id && (
                      <tr key={`${w.id}-detail`} className="border-b border-line bg-[#fafafa] last:border-0">
                        <td colSpan={9} className="px-3 py-3">
                          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px]">
                            <span><span className="text-muted">结论 · </span>{w.summary || '—'}</span>
                            <span><span className="text-muted">对应模板 · </span>{templateName(w.templateId, templates)}</span>
                            <span><span className="text-muted">节奏 · </span>{w.pacing}（中位镜头 {w.medianShotS}s）</span>
                            {w.evidence && <span><span className="text-muted">证据 · </span>{w.evidence}</span>}
                            {w.notes && <span><span className="text-muted">备注 · </span>{w.notes}</span>}
                            <a className="text-brand hover:underline" href={w.url} target="_blank" rel="noreferrer">{w.demo ? '在抖音搜索相关视频 ↗' : '打开原片 ↗'}</a>
                            {w.templateId && <button className="font-medium text-brand hover:underline" onClick={() => onAdopt(w, w.templateId!)}>用这个结构写稿 →</button>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center text-muted">没有符合条件的作品卡，换个筛选或新建一张。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted">
            <span>切镜与中位镜头由 ffmpeg 计算，指标来自解析接口</span>
            <span>钩子、母题、可迁移性为人工看片判定</span>
            <span>商单按品牌露出/角标/话题判定，存疑的不进模板命中率统计</span>
            <span>新增与编辑写入本地 server/data.json（浏览器自动备份）</span>
          </div>
        </>
      )}
    </section>
  );
}
