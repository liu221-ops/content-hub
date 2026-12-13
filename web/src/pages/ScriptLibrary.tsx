import { useEffect, useMemo, useState } from 'react';
import { listGenerations, getGeneration, updateCandidateScript, deleteGeneration, type GenerationSummary } from '../lib/hub';

/* 脚本库：把每次生成的脚本当成可编辑、可导出的产物
 *
 * 之前这里是 mock 的「草稿」列表，编辑器也是填空出假稿。
 * 现在接真实的生成记录：左列选批次，右边选版本，逐段可改、可保存、可导出 Markdown。
 */

type Block = { label: string; text: string; shot: string; chars: number; ratio: number };
type Candidate = {
  cardTitle: string;
  matchReason: string;
  framework?: string[];
  sampleCount?: number;
  checkStatus?: string;
  script?: { blocks: Block[]; totalChars: number; missingMaterial: string[] };
  review?: { verdict: string; issues: { dimension: string; problem: string; fix: string }[] };
  error?: string;
};
type Detail = {
  id: string;
  savedAt: string;
  model: string;
  input: { topic: string; audience: string | null; lengthWords: number; want: number };
  setting: { topicType: string; audience: string; coreProblem: string; deliverable: string };
  candidates: Candidate[];
  editedCount?: number;
  editedAt?: string;
};

function toMarkdown(d: Detail, c: Candidate): string {
  const lines: string[] = [];
  lines.push(`# ${d.input.topic}`);
  lines.push('');
  lines.push(`> 方法：${c.cardTitle}`);
  if (c.matchReason) lines.push(`> 匹配理由：${c.matchReason}`);
  if (c.framework?.length) lines.push(`> 框架：${c.framework.join(' → ')}`);
  lines.push(`> 生成于 ${new Date(d.savedAt).toLocaleString()} · 共 ${c.script?.totalChars ?? 0} 字`);
  lines.push('');
  for (const b of c.script?.blocks ?? []) {
    lines.push(`## ${b.label}（${b.chars} 字）`);
    lines.push('');
    lines.push(b.text);
    lines.push('');
    if (b.shot) {
      lines.push(`> 画面：${b.shot}`);
      lines.push('');
    }
  }
  if (c.review?.issues?.length) {
    lines.push('## 核查发现的问题');
    lines.push('');
    for (const x of c.review.issues) {
      lines.push(`- [${x.dimension}] ${x.problem}${x.fix ? ` → ${x.fix}` : ''}`);
    }
    lines.push('');
  }
  if (c.script?.missingMaterial?.length) {
    lines.push('## 还缺素材');
    lines.push('');
    for (const m of c.script.missingMaterial) lines.push(`- ${m}`);
  }
  return lines.join('\n');
}

export function ScriptLibrary() {
  const [list, setList] = useState<GenerationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [draft, setDraft] = useState<Block[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const r = await listGenerations() as { items: GenerationSummary[] };
      setList(r.items ?? []);
      if (!activeId && r.items?.length) setActiveId(r.items[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadList(); }, []);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    (async () => {
      try {
        const d = await getGeneration(activeId) as Detail;
        if (cancelled) return;
        setDetail(d);
        setCandidateIdx(0);
        setDraft(null);
        setNotice(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : '读取失败');
      }
    })();
    return () => { cancelled = true; };
  }, [activeId]);

  const candidate = detail?.candidates?.[candidateIdx];
  const blocks = draft ?? candidate?.script?.blocks ?? [];
  const dirty = useMemo(() => {
    if (!draft || !candidate?.script) return false;
    return draft.some((b, i) => b.text !== candidate.script!.blocks[i]?.text || b.shot !== candidate.script!.blocks[i]?.shot);
  }, [draft, candidate]);

  const save = async () => {
    if (!detail || !draft) return;
    setSaving(true);
    setError(null);
    try {
      const r = await updateCandidateScript(detail.id, candidateIdx, draft.map((b, i) => ({ index: i, text: b.text, shot: b.shot }))) as { changed: number; generation: Detail };
      setDetail(r.generation);
      setDraft(null);
      setNotice(`已保存 ${r.changed} 处修改`);
      void loadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const exportMd = () => {
    if (!detail || !candidate) return;
    const md = toMarkdown(detail, { ...candidate, script: candidate.script ? { ...candidate.script, blocks } : undefined });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${detail.input.topic.slice(0, 24).replace(/[\\/:*?"<>|]/g, '') || '脚本'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const remove = async (id: string) => {
    if (!window.confirm('删除这次生成？脚本会一起消失。')) return;
    await deleteGeneration(id);
    if (activeId === id) { setActiveId(null); setDetail(null); }
    void loadList();
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-heading">脚本库</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            每次生成的两版脚本都在这里。可以直接改字、改画面，改完能导出 Markdown 拿去用。
          </p>
        </div>
        <span className="text-[12px] text-muted">{list.length} 个批次</span>
      </div>

      {error && <div className="section-panel text-[12.5px] text-red-600">{error}</div>}

      {loading && <div className="section-panel text-[12.5px] text-muted">读取中…</div>}

      {!loading && !list.length && (
        <div className="section-panel text-[12.5px] text-muted">
          还没有生成记录。去「按方法生成」跑一次，结果会自动存到这里。
        </div>
      )}

      {!loading && list.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* 左：批次列表 */}
          <ul className="space-y-2">
            {list.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => setActiveId(g.id)}
                  className={`w-full rounded-md border p-2.5 text-left transition ${activeId === g.id ? 'border-brand bg-brand/[0.06]' : 'border-line bg-white hover:border-brand/40'}`}
                >
                  <p className="line-clamp-2 text-[12.5px] leading-5 text-ink">{g.topic || '(无话题)'}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    {new Date(g.savedAt).toLocaleString()} · {g.candidateCount} 版
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {g.candidates.map((c, i) => (
                      <span key={i} className="rounded bg-[#f4f6f9] px-1 py-0.5 text-[10.5px] text-muted">
                        {String.fromCharCode(65 + i)} {c.totalChars ?? '—'}字
                      </span>
                    ))}
                  </div>
                </button>
              </li>
            ))}
          </ul>

          {/* 右：版本详情 */}
          <div className="space-y-3">
            {!detail && <div className="section-panel text-[12.5px] text-muted">左边选一个批次</div>}

            {detail && (
              <>
                <div className="section-panel">
                  <h2 className="text-[14px] font-semibold">{detail.input.topic}</h2>
                  <p className="mt-1 text-[11.5px] text-muted">
                    {new Date(detail.savedAt).toLocaleString()} · 目标 {detail.input.lengthWords} 字 · {detail.model}
                    {detail.editedCount ? ` · 已改过 ${detail.editedCount} 处` : ''}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {detail.candidates.map((c, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => { setCandidateIdx(i); setDraft(null); setNotice(null); }}
                        className={`rounded-md border px-2 py-1 text-[11.5px] ${candidateIdx === i ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted hover:text-ink'}`}
                      >
                        版本 {String.fromCharCode(65 + i)}
                        {c.review ? ` · ${c.review.verdict}` : ''}
                      </button>
                    ))}
                    <span className="ml-auto flex gap-2">
                      <button type="button" className="btn-secondary" onClick={exportMd} disabled={!candidate?.script}>导出 Markdown</button>
                      <button type="button" className="btn-primary" onClick={() => void save()} disabled={!dirty || saving}>
                        {saving ? '保存中…' : dirty ? '保存修改' : '没有修改'}
                      </button>
                      <button type="button" className="btn-secondary" onClick={() => void remove(detail.id)}>删除</button>
                    </span>
                  </div>
                  {notice && <p className="mt-1.5 text-[11.5px] text-emerald-700">{notice}</p>}
                  {candidate?.cardTitle && (
                    <p className="mt-1.5 text-[11.5px] text-muted">方法：{candidate.cardTitle}</p>
                  )}
                </div>

                {candidate?.error && <div className="section-panel text-[12.5px] text-red-600">这一版生成失败：{candidate.error}</div>}

                {candidate?.script && (
                  <div className="space-y-2">
                    {blocks.map((b, i) => {
                      const changed = draft && candidate.script && b.text !== candidate.script.blocks[i]?.text;
                      return (
                        <div key={i} className={`rounded-md border p-2.5 ${changed ? 'border-brand/50 bg-brand/[0.03]' : 'border-line bg-white'}`}>
                          <div className="flex flex-wrap items-baseline gap-2 text-[12px]">
                            <span className="font-medium">{b.label}</span>
                            <span className="tabular-nums text-muted">{b.text.replace(/\s/g, '').length} 字</span>
                          </div>
                          <textarea
                            value={b.text}
                            onChange={(e) => {
                              const next = [...(draft ?? candidate.script!.blocks)];
                              next[i] = { ...next[i], text: e.target.value };
                              setDraft(next);
                              setNotice(null);
                            }}
                            rows={Math.max(2, Math.ceil(b.text.length / 34))}
                            className="mt-1 w-full resize-y rounded border border-line bg-white px-2 py-1.5 text-[12.5px] leading-6 outline-none focus:border-brand"
                          />
                          <input
                            value={b.shot}
                            onChange={(e) => {
                              const next = [...(draft ?? candidate.script!.blocks)];
                              next[i] = { ...next[i], shot: e.target.value };
                              setDraft(next);
                              setNotice(null);
                            }}
                            placeholder="这段配什么画面"
                            className="mt-1 w-full rounded border border-line/70 bg-[#fafafa] px-2 py-1 text-[11.5px] outline-none focus:border-brand"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {candidate?.review && candidate.review.issues.length > 0 && (
                  <details className="section-panel">
                    <summary className="cursor-pointer text-[12.5px] font-medium">
                      核查发现的问题（{candidate.review.issues.length}）
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {candidate.review.issues.map((x, i) => (
                        <li key={i} className="text-[12px] leading-5">
                          <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-[10.5px] text-muted">{x.dimension}</span>
                          <span className="ml-1.5 text-ink/85">{x.problem}</span>
                          {x.fix && <span className="ml-1 text-muted">→ {x.fix}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {candidate?.script?.missingMaterial?.length ? (
                  <div className="section-panel">
                    <h3 className="text-[12.5px] font-medium">还缺素材</h3>
                    <ul className="mt-1 list-disc pl-5 text-[12px] leading-5 text-amber-700">
                      {candidate.script.missingMaterial.map((m, i) => <li key={i}>{m}</li>)}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
