import { useEffect, useMemo, useState } from 'react';
import type { Material, TopicCluster } from '../data/entities';
import { artifactUrl, listItems } from '../lib/hub';
import { Materials } from './Materials';
import { Topics } from './Topics';

/* 内容资产
 *
 * 之前「作品卡」是手填的 mock 数据（date/works.ts），和「视频拆解」里的真实作品重复。
 * 现在这一栏直接读 crawler 的采集结果：只读展示，看拆解跳视频拆解，写稿跳按方法生成。
 * 素材库 / 话题仍保留原来的本地维护，作为素材与选题的补充。
 */

export type WorksTab = 'cards' | 'materials' | 'topics';

type RealItem = {
  id: number;
  title: string;
  accountName?: string | null;
  url: string;
  publishedAt?: string | null;
  analysisState?: string | null;
  cacheState?: string | null;
  relativeHeat?: number | null;
  commercial?: string | null;
  transferability?: number | null;
  metrics?: { like?: number | null } | null;
};

type Props = {
  tab: WorksTab;
  onTabChange: (tab: WorksTab) => void;
  materials: Material[];
  clusters: TopicCluster[];
  onMaterialsChange: (next: Material[]) => void;
  onClustersChange: (next: TopicCluster[]) => void;
  onOpenItem: (id: number) => void;
  onWriteWith: (topic: string) => void;
};

type PoolFilter = 'all' | 'analyzed' | 'pending';

const likeText = (n?: number | null) => {
  if (n == null) return '—';
  return n >= 10000 ? `${(n / 10000).toFixed(1)} 万赞` : `${n} 赞`;
};

export function Works({ tab, onTabChange, materials, clusters, onMaterialsChange, onClustersChange, onOpenItem, onWriteWith }: Props) {
  const [items, setItems] = useState<RealItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PoolFilter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const r = await listItems({ limit: 120, sort: 'heat' }) as { items?: RealItem[] };
        if (!cancelled) { setItems(r.items ?? []); setError(null); }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '读取采集结果失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const analyzed = (it: RealItem) => it.analysisState === 'done' || it.analysisState === 'partial';

  const list = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return items
      .filter((it) => {
        if (filter === 'analyzed') return analyzed(it);
        if (filter === 'pending') return !analyzed(it);
        return true;
      })
      .filter((it) => !keyword || `${it.title} ${it.accountName ?? ''}`.toLowerCase().includes(keyword))
      .sort((a, b) => Number(b.metrics?.like ?? 0) - Number(a.metrics?.like ?? 0));
  }, [items, filter, query]);

  return (
    <section className="space-y-4">
      <nav aria-label="内容资产分区" className="flex gap-1.5 overflow-x-auto pb-1">
        {([
          { key: 'cards', label: '作品', count: items.length, desc: '真实采集 · 拆解状态' },
          { key: 'materials', label: '素材库', count: materials.length, desc: '原始链接与指标' },
          { key: 'topics', label: '话题', count: clusters.length, desc: '同一件事的素材组' },
        ] as const).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onTabChange(item.key)}
            aria-current={tab === item.key ? 'page' : undefined}
            className={`shrink-0 rounded-md border px-3 py-1.5 text-left transition ${tab === item.key ? 'border-line bg-white shadow-sm' : 'border-line/60 bg-white/40 text-muted hover:bg-white hover:text-ink'}`}
          >
            <div className={`flex items-center gap-1.5 text-[12.5px] ${tab === item.key ? 'font-medium text-ink' : ''}`}>
              {item.label}
              <span className="num text-[11px] font-normal text-muted">{item.count}</span>
            </div>
            <div className="mt-0.5 hidden text-[10px] text-muted sm:block">{item.desc}</div>
          </button>
        ))}
      </nav>

      <div className="min-w-0">
          {tab === 'topics' ? (
            <Topics clusters={clusters} materials={materials} onChange={onClustersChange} />
          ) : tab === 'materials' ? (
            <Materials materials={materials} onChange={onMaterialsChange} />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
                <div className="flex gap-1.5">
                  {([['all', '全部'], ['analyzed', '已拆解'], ['pending', '待拆解']] as const).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFilter(k)}
                      className={`rounded-md border px-2.5 py-1 text-[12px] ${filter === k ? 'border-brand bg-blue-50 text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative min-w-[160px] flex-1 sm:max-w-[280px]">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted" aria-hidden="true">⌕</span>
                  <input className="input h-9 w-full pl-8" placeholder="搜索标题 / 账号" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="作品关键词检索" />
                </div>
                <span className="shrink-0 text-[11px] text-muted">命中 {list.length} 条 · 按点赞排</span>
                <span className="ml-auto text-[11px] text-muted">数据来自抓取服务，点「看拆解」进入报告</span>
              </div>

              {error && <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-600">{error}</div>}
              {loading && <div className="rounded-[12px] border border-line bg-white px-6 py-10 text-center text-[12px] text-muted">读取中…</div>}

              {!loading && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {list.map((it) => (
                    <article key={it.id} className="flex flex-col rounded-[12px] border border-line bg-white p-3 transition hover:border-brand/30">
                      <div className="flex gap-2.5">
                        <div className="h-[74px] w-[56px] shrink-0 overflow-hidden rounded bg-[#f2f4f7]">
                          <img
                            src={artifactUrl(it.id, 'cover')}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <a href={it.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-[12.5px] font-medium leading-5 text-ink hover:text-brand">{it.title || '(无标题)'}</a>
                          <p className="mt-1 truncate text-[11px] text-muted">{it.accountName || '未知账号'}</p>
                          <p className="mt-0.5 text-[11px] text-muted">{likeText(it.metrics?.like)}</p>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1 text-[10.5px]">
                        <span className={`rounded border px-1 py-0.5 ${analyzed(it) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-line bg-[#f4f6f9] text-muted'}`}>
                          {analyzed(it) ? '已拆解' : it.cacheState === 'cached' ? '已下载' : '待处理'}
                        </span>
                        {it.commercial && it.commercial !== '无' && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-amber-700">商单 · {it.commercial}</span>
                        )}
                        {it.transferability != null && (
                          <span className="rounded border border-line px-1 py-0.5 text-muted">可迁移 {it.transferability}</span>
                        )}
                        {it.relativeHeat != null && it.relativeHeat >= 1.5 && (
                          <span className="rounded border border-line px-1 py-0.5 text-muted">{it.relativeHeat.toFixed(1)}× 热度</span>
                        )}
                      </div>

                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2 text-[11.5px]">
                        <button type="button" className="text-brand hover:underline" onClick={() => onOpenItem(it.id)}>
                          看拆解 →
                        </button>
                        <button type="button" className="text-muted hover:text-brand" onClick={() => onWriteWith(it.title)}>
                          用这个结构写
                        </button>
                      </div>
                    </article>
                  ))}
                  {list.length === 0 && (
                    <div className="col-span-full rounded-[12px] border border-dashed border-line bg-white px-6 py-10 text-center text-[12px] text-muted">
                      没有符合条件的作品。换个筛选，或去「抓取管理」加账号。
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
    </section>
  );
}
