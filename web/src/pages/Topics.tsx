import { useState } from 'react';
import type { Material, TopicCluster } from '../data/entities';
import { newId } from '../lib/storage';

type Props = {
  clusters: TopicCluster[];
  materials: Material[];
  onChange: (next: TopicCluster[]) => void;
};

function materialName(material: Material) {
  return material.title || material.url;
}

/** 标题二元字组，用于本地规则匹配；不做语义模型判断 */
function bigrams(text: string): Set<string> {
  const clean = Array.from(text.replace(/[\s\p{P}]/gu, '').toLowerCase());
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 1; i += 1) set.add(clean[i] + clean[i + 1]);
  return set;
}

function overlapScore(a: string, b: string): number {
  const left = bigrams(a);
  const right = bigrams(b);
  let score = 0;
  left.forEach((gram) => { if (right.has(gram)) score += 1; });
  return score;
}

function autoTitle(material: Material): string {
  const head = material.title.split(/[，。！？、：:；;]/)[0].trim();
  return (head || material.title || material.url).slice(0, 18);
}

export function Topics({ clusters, materials, onChange }: Props) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [autoMsg, setAutoMsg] = useState('');

  const grouped = new Set(clusters.flatMap((cluster) => cluster.materialIds));
  const ungrouped = materials.filter((material) => !grouped.has(material.id));

  function toggle(id: string) {
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
    setError('');
  }

  function create() {
    const name = title.trim();
    if (!name) {
      setError('先给话题起个名字');
      return;
    }
    if (clusters.some((cluster) => cluster.title === name)) {
      setError('已经有同名话题了');
      return;
    }
    if (!selected.length) {
      setError('至少勾选一条素材，否则生成脚本时没有可引用的内容');
      return;
    }
    onChange([
      { id: newId(), title: name, materialIds: selected, note: note.trim(), createdAt: new Date().toISOString() },
      ...clusters,
    ]);
    setTitle('');
    setNote('');
    setSelected([]);
    setError('');
  }

  function update(cluster: TopicCluster, part: Partial<TopicCluster>) {
    onChange(clusters.map((item) => (item.id === cluster.id ? { ...item, ...part, updatedAt: new Date().toISOString() } : item)));
  }

  function addMaterial(cluster: TopicCluster, materialId: string) {
    if (!materialId || cluster.materialIds.includes(materialId)) return;
    update(cluster, { materialIds: [...cluster.materialIds, materialId] });
  }

  function removeMaterial(cluster: TopicCluster, materialId: string) {
    update(cluster, { materialIds: cluster.materialIds.filter((id) => id !== materialId) });
  }

  function removeCluster(cluster: TopicCluster) {
    if (!window.confirm(`删除话题「${cluster.title}」？会移到回收站，素材回到未归组、不会被删除。`)) return;
    onChange(clusters.filter((item) => item.id !== cluster.id));
  }

  // 本地规则归类：标题二元字重合 ≥2 并入最像的话题，否则按标题单独成组
  function autoGroup() {
    if (!ungrouped.length) return;
    const next = clusters.map((cluster) => ({ ...cluster, materialIds: [...cluster.materialIds] }));
    let created = 0;
    for (const material of ungrouped) {
      let bestIndex = -1;
      let bestScore = 0;
      next.forEach((cluster, index) => {
        const peers = cluster.materialIds
          .map((id) => materials.find((item) => item.id === id)?.title ?? '')
          .join(' ');
        const score = overlapScore(`${material.title} ${material.note}`, `${cluster.title} ${cluster.note} ${peers}`);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
        }
      });
      if (bestIndex >= 0 && bestScore >= 2) {
        next[bestIndex].materialIds.push(material.id);
        next[bestIndex].updatedAt = new Date().toISOString();
      } else {
        next.unshift({
          id: newId(),
          title: autoTitle(material),
          materialIds: [material.id],
          note: '自动归类：与现有话题标题重合不足，先单独成组，可手动合并。',
          createdAt: new Date().toISOString(),
        });
        created += 1;
      }
    }
    onChange(next);
    setAutoMsg(`已处理 ${ungrouped.length} 条素材，${created ? `新建 ${created} 个话题` : '全部并入已有话题'}。规则匹配，可继续手动调整。`);
  }

  const available = materials.filter((material) => !grouped.has(material.id));

  return (
    <section>
      <div className="grid items-start gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        <div className="flex min-h-7 items-center"><h2 className="section-heading">新建话题</h2></div>
        <p className="-mt-1 text-[11.5px] leading-5 text-muted">
          一个话题 = 生成脚本时的一组参考素材。在「方法工作台 → 按方法生成」里选它，素材会一起交给模型。
        </p>
      <div className="section-panel">
        <div className="grid gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">话题名称 *</span>
            <input className="input h-8" placeholder="例如：AI 周更盘点" value={title} onChange={(event) => { setTitle(event.target.value); setError(''); }} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">一句话说明</span>
            <input className="input h-8" placeholder="这批素材讲的是同一件什么事" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div>
            <div className="mb-1 text-[11px] text-muted">勾选素材（{materials.length} 条）</div>
            {materials.length === 0 ? (
              <div className="rounded-md border border-dashed border-line px-3 py-4 text-[12px] text-muted">素材库为空，先去「素材库」粘贴链接入库。</div>
            ) : (
              <div className="grid max-h-[220px] gap-1 overflow-y-auto rounded-md border border-line p-2">
                {materials.map((material) => {
                  const inOther = grouped.has(material.id);
                  return (
                    <label key={material.id} className={`flex items-start gap-2 rounded px-2 py-1.5 text-[12px] ${inOther ? 'text-muted' : 'hover:bg-[#fafafa]'}`}>
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-brand"
                        checked={selected.includes(material.id)}
                        onChange={() => toggle(material.id)}
                      />
                      <span className="min-w-0">
                        <span className={inOther ? 'line-through' : ''}>{materialName(material)}</span>
                        <span className="ml-1 text-[11px] text-muted">{material.platform}{inOther ? ' · 已在其他话题' : ''}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="btn-primary" onClick={create} disabled={!title.trim() || !selected.length}>建话题</button>
          {error && <span className="text-[12px] text-red-600">{error}</span>}
        </div>
      </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-heading">已有话题</h2>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-muted">{clusters.length} 个 · 未归组 {ungrouped.length}</span>
            <button className="btn-secondary h-7 px-2 text-[11px]" onClick={autoGroup} disabled={!ungrouped.length}>自动归类（{ungrouped.length}）</button>
          </div>
        </div>
        {autoMsg && <p className="text-[11px] text-brand">{autoMsg}</p>}
        <div className="grid gap-3 xl:grid-cols-2">
        {clusters.map((cluster) => {
          const list = cluster.materialIds
            .map((id) => materials.find((material) => material.id === id))
            .filter((material): material is Material => Boolean(material));
          return (
            <div key={cluster.id} className="section-panel">
              <div className="flex flex-wrap items-start gap-2">
                <input
                  className="input h-8 min-w-0 flex-1 text-[14px] font-medium"
                  value={cluster.title}
                  onChange={(event) => update(cluster, { title: event.target.value })}
                  aria-label="话题名称"
                />
                <button className="text-[12px] text-muted hover:text-red-600" onClick={() => removeCluster(cluster)}>删除话题</button>
              </div>
              <input
                className="input mt-2 h-8 w-full text-[12px]"
                placeholder="一句话说明（可选）"
                value={cluster.note}
                onChange={(event) => update(cluster, { note: event.target.value })}
                aria-label="话题说明"
              />
              <div className="mt-3 flex flex-wrap gap-1.5">
                {list.length === 0 && <span className="text-[12px] text-amber-700">这个话题还没有素材，生成时只能按话题文字写。</span>}
                {list.map((material) => (
                  <span key={material.id} className="inline-flex max-w-full items-center gap-1.5 rounded border border-line bg-[#fafafa] px-2 py-1 text-[12px]">
                    <span className="truncate">{materialName(material)}</span>
                    <span className="shrink-0 text-[11px] text-muted">{material.platform}</span>
                    <button className="shrink-0 text-muted hover:text-red-600" aria-label={`移出${materialName(material)}`} onClick={() => removeMaterial(cluster, material.id)}>×</button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                <span>加入素材</span>
                <select
                  className="input h-7 min-w-0 max-w-full flex-1"
                  value=""
                  onChange={(event) => addMaterial(cluster, event.target.value)}
                  aria-label="加入素材"
                  disabled={!available.length}
                >
                  <option value="">{available.length ? '从未归组素材里选' : '没有未归组素材'}</option>
                  {available.map((material) => <option key={material.id} value={material.id}>{materialName(material)}</option>)}
                </select>
                <span>·</span>
                <span>{list.length} 条素材</span>
                <span>·</span>
                <span>建于 {cluster.createdAt.slice(0, 10)}</span>
              </div>
            </div>
          );
        })}
        {clusters.length === 0 && (
          <div className="rounded-md border border-dashed border-line bg-white px-6 py-10 text-center text-[13px] text-muted">
            还没有话题。选几条素材建第一个话题，生成脚本时就能把这批素材一起交给模型。
          </div>
        )}
        </div>
      </div>
      </div>

      {ungrouped.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 text-[12px] text-muted">未归组素材 {ungrouped.length} 条</div>
          <div className="flex flex-wrap gap-1.5">
            {ungrouped.map((material) => (
              <span key={material.id} className="inline-flex max-w-full items-center gap-1.5 rounded border border-dashed border-line bg-white px-2 py-1 text-[12px] text-muted">
                <span className="truncate">{materialName(material)}</span>
                <span className="shrink-0 text-[11px]">{material.platform}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
