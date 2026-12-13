import { useEffect, useState } from 'react';
import type { LocalTrashEntry } from '../data/entities';
import { emptyTrash, listTrash, purgeGeneration, restoreGeneration, type TrashItem } from '../lib/hub';

/* 回收站
 *
 * 两类内容：
 * 1. 本地内容（素材 / 话题 / 模板）：存在 AppState.trash 里，恢复时放回原数组；
 * 2. 脚本 / 生成记录：服务端软删除，恢复走 /api/trash/:id/restore。
 * 「彻底删除」或「清空回收站」之后才真的不可找回。
 */

type Props = {
  trash: LocalTrashEntry[];
  onRestore: (entry: LocalTrashEntry) => void;
  onPurge: (entry: LocalTrashEntry) => void;
  onClearLocal: () => void;
};

const kindLabel: Record<LocalTrashEntry['kind'], string> = {
  material: '素材',
  cluster: '话题',
};

export function Trash({ trash, onRestore, onPurge, onClearLocal }: Props) {
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const result = await listTrash();
      setItems(result.items ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取回收站失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const restoreScript = async (item: TrashItem) => {
    setBusy(item.id);
    try {
      await restoreGeneration(item.id);
      setItems((previous) => previous.filter((x) => x.id !== item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : '恢复失败');
    } finally {
      setBusy(null);
    }
  };

  const purgeScript = async (item: TrashItem) => {
    if (!window.confirm(`彻底删除「${item.topic || '(无话题)'}」？删除后无法找回。`)) return;
    setBusy(item.id);
    try {
      await purgeGeneration(item.id);
      setItems((previous) => previous.filter((x) => x.id !== item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    } finally {
      setBusy(null);
    }
  };

  const total = items.length + trash.length;

  const clearAll = async () => {
    if (!total) return;
    if (!window.confirm(`清空回收站里的 ${total} 条内容？删除后无法找回。`)) return;
    onClearLocal();
    if (items.length) {
      try {
        await emptyTrash();
        setItems([]);
      } catch (e) {
        setError(e instanceof Error ? e.message : '清空脚本记录失败');
      }
    }
  };

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">回收站</h1>
          <p className="mt-1 text-[12.5px] leading-5 text-muted">
            删除的素材、话题、模板和脚本会先放在这里，可以恢复；彻底删除或清空后不可找回。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary h-8 px-2.5 text-[12px]" onClick={() => void load()} disabled={loading}>刷新</button>
          <button type="button" className="btn-secondary h-8 px-2.5 text-[12px] text-red-600" onClick={() => void clearAll()} disabled={!total}>清空回收站</button>
        </div>
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-600">{error}</div>}

      <section className="space-y-2">
        <h2 className="text-[13px] font-medium text-ink">素材 / 话题 / 模板 <span className="num ml-1 text-[11px] font-normal text-muted">{trash.length}</span></h2>
        {trash.length === 0 && <p className="rounded-[10px] border border-dashed border-line bg-white px-4 py-5 text-[12px] text-muted">暂无。删除素材、话题或模板后会出现在这里。</p>}
        {trash.map((entry) => (
          <div key={`${entry.kind}-${entry.id}`} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-white px-3.5 py-3">
            <span className="shrink-0 rounded border border-line bg-[#f7f8fa] px-1.5 py-0.5 text-[10.5px] text-muted">{kindLabel[entry.kind]}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{entry.name || '(未命名)'}</p>
              <p className="mt-0.5 text-[11.5px] text-muted">删除于 {new Date(entry.deletedAt).toLocaleString()}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-[12px]">
              <button type="button" className="btn-secondary h-8 px-2.5" onClick={() => onRestore(entry)}>恢复</button>
              <button
                type="button"
                className="text-muted hover:text-red-600"
                onClick={() => { if (window.confirm(`彻底删除「${entry.name || '(未命名)'}」？删除后无法找回。`)) onPurge(entry); }}
              >
                彻底删除
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-[13px] font-medium text-ink">脚本 / 生成记录 <span className="num ml-1 text-[11px] font-normal text-muted">{items.length}</span></h2>
        {loading && <p className="rounded-[10px] border border-line bg-white px-4 py-5 text-[12px] text-muted">读取中…</p>}
        {!loading && items.length === 0 && <p className="rounded-[10px] border border-dashed border-line bg-white px-4 py-5 text-[12px] text-muted">暂无。在「脚本库」或生成历史里删除的记录会出现在这里。</p>}
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-white px-3.5 py-3">
            <span className="shrink-0 rounded border border-line bg-[#f7f8fa] px-1.5 py-0.5 text-[10.5px] text-muted">脚本</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{item.topic || '(无话题)'}</p>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {item.candidateCount} 版{item.model ? ` · ${item.model}` : ''}{' · 删除于 '}{new Date(item.deletedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-[12px]">
              <button type="button" className="btn-secondary h-8 px-2.5" disabled={busy === item.id} onClick={() => void restoreScript(item)}>恢复</button>
              <button type="button" className="text-muted hover:text-red-600" disabled={busy === item.id} onClick={() => void purgeScript(item)}>彻底删除</button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
