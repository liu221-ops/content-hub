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

export function Topics({ clusters, materials, onChange }: Props) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');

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
      setError('至少勾选一条素材，否则候选只能显示待评估');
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
    if (!window.confirm(`删除话题「${cluster.title}」？素材会回到未归组，不会删除素材本身。`)) return;
    onChange(clusters.filter((item) => item.id !== cluster.id));
  }

  const available = materials.filter((material) => !grouped.has(material.id));

  return (
    <section>
      <div className="mb-5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[20px] font-semibold tracking-tight">话题</h1>
          <span className="text-[12px] text-muted">共 {clusters.length} 个话题 · 未归组素材 {ungrouped.length} 条</span>
        </div>
        <p className="mt-1 text-[13px] text-muted">
          先把同一件事的素材归到一个话题，今日候选按话题算分。合并错了直接在卡片里移出素材，不做自动聚类。
        </p>
      </div>

      <div className="section-panel mb-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-heading">新建话题</h2>
          <span className="text-[11px] text-muted">名称 + 至少一条素材</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] text-muted">话题名称 *</span>
            <input className="input h-8" placeholder="例如：AI 周更盘点" value={title} onChange={(event) => { setTitle(event.target.value); setError(''); }} />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] text-muted">一句话说明</span>
            <input className="input h-8" placeholder="这批素材讲的是同一件什么事" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="sm:col-span-4">
            <div className="mb-1 text-[11px] text-muted">勾选素材（{materials.length} 条）</div>
            {materials.length === 0 ? (
              <div className="rounded-md border border-dashed border-line px-3 py-4 text-[12px] text-muted">素材库为空，先去「素材库」粘贴链接入库。</div>
            ) : (
              <div className="grid max-h-[184px] gap-1 overflow-y-auto rounded-md border border-line p-2 sm:grid-cols-2">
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
          {!error && <span className="text-[12px] text-muted">素材可以同时出现在多个话题里，候选会分别算分</span>}
        </div>
      </div>

      <div className="space-y-3">
        {clusters.map((cluster) => {
          const list = cluster.materialIds
            .map((id) => materials.find((material) => material.id === id))
            .filter((material): material is Material => Boolean(material));
          return (
            <div key={cluster.id} className="section-panel">
              <div className="flex flex-wrap items-start gap-2">
                <input
                  className="input h-8 min-w-[180px] flex-1 text-[14px] font-medium"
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
                {list.length === 0 && <span className="text-[12px] text-amber-700">这个话题还没有素材，候选会显示待评估。</span>}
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
                  className="input h-7"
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
            还没有话题。选几条素材建第一个话题，今日候选就会按它算分。
          </div>
        )}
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
