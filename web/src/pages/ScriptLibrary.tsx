import { useEffect, useMemo, useState } from 'react';
import { listGenerations, getGeneration, updateCandidateScript, deleteGeneration, generateShots, addFeedback, listFeedback, deleteFeedback, type GenerationSummary, type FeedbackItem } from '../lib/hub';

/* 脚本库：把每次生成的脚本当成可编辑、可导出的产物
 *
 * 之前这里是 mock 的「草稿」列表，编辑器也是填空出假稿。
 * 现在接真实的生成记录：左列选批次，右边选版本，逐段可改、可保存、可导出 Markdown。
 */

type Block = { label: string; text: string; shot: string; chars: number; ratio: number };
type Shot = {
  no: number;
  startSec: number;
  endSec: number;
  shotType: string;
  picture: string;
  subtitle: string;
  vo: string;
  transition: string;
};
type ShotPlan = { totalDurationSec: number; shots: Shot[]; props: string[] };
type Candidate = {
  cardTitle: string;
  matchReason: string;
  framework?: string[];
  sampleCount?: number;
  checkStatus?: string;
  script?: { blocks: Block[]; totalChars: number; missingMaterial: string[] };
  review?: { verdict: string; issues: { dimension: string; problem: string; fix: string }[] };
  shots?: ShotPlan | null;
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

function clock(sec: number) {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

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
  if (c.shots?.shots?.length) {
    lines.push(`## 分镜拍摄稿（共 ${c.shots.shots.length} 镜 · 约 ${clock(c.shots.totalDurationSec)}）`);
    lines.push('');
    lines.push('| # | 时间 | 景别 | 画面 | 口播 | 字幕 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const s of c.shots.shots) {
      const cell = (v: string) => (v || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
      lines.push(`| ${s.no} | ${clock(s.startSec)}–${clock(s.endSec)} | ${cell(s.shotType)} | ${cell(s.picture)} | ${cell(s.vo)} | ${cell(s.subtitle)} |`);
    }
    lines.push('');
    if (c.shots.props?.length) lines.push(`> 道具/物料：${c.shots.props.join(' · ')}`);
    lines.push('');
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

export function ScriptLibrary({ initialId = null, onGenerateAgain }: {
  initialId?: string | null;
  onGenerateAgain?: (topic: string) => void;
} = {}) {
  const [list, setList] = useState<GenerationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [draft, setDraft] = useState<Block[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shotsBusy, setShotsBusy] = useState(false);
  /** script = 原有结构正文（不改动）；preview = 带时间码/画面/口播的预览脚本 */
  const [view, setView] = useState<'script' | 'preview'>('script');
  // 分镜标注：按「第 N 镜 + 时间码」存，后续可用于分类和优化脚本
  const [notes, setNotes] = useState<FeedbackItem[]>([]);
  const [annotating, setAnnotating] = useState<number | null>(null);
  const [noteVerdict, setNoteVerdict] = useState<'好' | '不好' | '待改'>('待改');
  const [noteText, setNoteText] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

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

  // 从拍摄日历 / 首页点进来时，直接打开指定批次
  useEffect(() => { if (initialId) setActiveId(initialId); }, [initialId]);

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
        setView('script');
      } catch (e) {
        setError(e instanceof Error ? e.message : '读取失败');
      }
    })();
    return () => { cancelled = true; };
  }, [activeId]);

  const candidate = detail?.candidates?.[candidateIdx];

  // 标注按一次生成记录聚合，切批次时重新拉
  useEffect(() => {
    if (!detail?.id) { setNotes([]); return; }
    let cancelled = false;
    listFeedback({ targetId: detail.id })
      .then((r) => { if (!cancelled) setNotes((r as { items?: FeedbackItem[] }).items ?? []); })
      .catch(() => { if (!cancelled) setNotes([]); });
    return () => { cancelled = true; };
  }, [detail?.id]);

  const shotLabel = (shot: Shot) => `第${shot.no}镜 ${clock(shot.startSec)}–${clock(shot.endSec)}`;
  const notesForShot = (no: number) => notes.filter((n) => (n.blockLabel ?? '').startsWith(`第${no}镜`));

  const saveNote = async (shot: Shot) => {
    if (!detail) return;
    const comment = noteText.trim();
    if (!comment) return;
    setNoteBusy(true);
    try {
      await addFeedback({ targetType: 'script', targetId: detail.id, blockLabel: shotLabel(shot), verdict: noteVerdict, comment });
      const r = await listFeedback({ targetId: detail.id }) as { items?: FeedbackItem[] };
      setNotes(r.items ?? []);
      setAnnotating(null);
      setNoteText('');
      setNotice('标注已保存，归档在这条脚本下');
    } catch (e) {
      setError(e instanceof Error ? e.message : '标注失败');
    } finally {
      setNoteBusy(false);
    }
  };

  const removeNote = async (id: string) => {
    try {
      await deleteFeedback(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch {
      setError('删除标注失败');
    }
  };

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

  async function backfillShots() {
    if (!detail) return;
    setShotsBusy(true);
    setNotice(null);
    try {
      const next = await generateShots(detail.id) as Detail;
      setDetail(next);
      setNotice('分镜预览已补上');
    } catch (e) {
      setNotice(e instanceof Error ? `补生成失败：${e.message}` : '补生成失败');
    } finally {
      setShotsBusy(false);
    }
  }

  const exportMd = () => {    if (!detail || !candidate) return;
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
    if (!window.confirm('删除这次生成？会移到回收站，可在「回收站」里恢复。')) return;
    await deleteGeneration(id);
    if (activeId === id) { setActiveId(null); setDetail(null); }
    void loadList();
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="section-heading">脚本库</h1>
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
        <div className="grid gap-4 min-[900px]:h-[calc(100vh-148px)] min-[900px]:min-h-[440px] min-[900px]:grid-cols-[232px_minmax(0,1fr)]">
          {/* 左：批次列表（自己滚动） */}
          <ul className="space-y-2 min-[900px]:min-h-0 min-[900px]:overflow-y-auto min-[900px]:pr-1">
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

          {/* 右：版本详情（头部固定，正文区域自己滚动） */}
          <div className="flex min-h-0 flex-col gap-3">
            {!detail && <div className="section-panel text-[12.5px] text-muted">左边选一个批次</div>}

            {detail && (
              <>
                <div className="section-panel shrink-0">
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
                    <span className="ml-2 flex overflow-hidden rounded-md border border-line text-[11.5px]">
                      <button type="button" onClick={() => setView('script')} aria-pressed={view === 'script'} className={`px-2.5 py-1 ${view === 'script' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>脚本正文</button>
                      <button type="button" onClick={() => setView('preview')} aria-pressed={view === 'preview'} className={`px-2.5 py-1 ${view === 'preview' ? 'bg-brand font-medium text-white' : 'bg-white text-muted hover:text-ink'}`}>预览脚本</button>
                    </span>
                    <span className="ml-auto flex gap-2">
                      {onGenerateAgain && (
                        <button type="button" className="btn-secondary" onClick={() => onGenerateAgain(detail.input.topic)} disabled={!detail.input.topic}>
                          按方法生成
                        </button>
                      )}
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

                <div className="min-h-0 space-y-3 min-[900px]:overflow-y-auto min-[900px]:pr-1">
                  {candidate?.error && <div className="section-panel text-[12.5px] text-red-600">这一版生成失败：{candidate.error}</div>}

                {candidate?.script && view === 'script' && (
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

                {candidate?.script && view === 'preview' && (
                  <div className="section-panel space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-[12.5px] font-medium">预览脚本</h3>
                      <span className="text-[11px] text-muted">
                        {candidate.shots ? `${candidate.shots.shots.length} 镜 · 约 ${clock(candidate.shots.totalDurationSec)}` : '暂无分镜稿'}
                      </span>
                    </div>
                    {candidate.shots ? (
                      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_236px]">
                        <div className="space-y-2.5">
                          {candidate.shots.shots.map((shot) => (
                            <div key={shot.no} className="border-l-2 border-brand/30 pl-3">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="tabular-nums text-[12px] font-medium text-ink">{clock(shot.startSec)} – {clock(shot.endSec)}</span>
                                <span className="rounded bg-[#f2f4f7] px-1.5 py-0.5 text-[10px] text-muted">第 {shot.no} 镜 · {shot.shotType}</span>
                                {shot.transition && <span className="text-[10px] text-muted">转场：{shot.transition}</span>}
                                {notesForShot(shot.no).length > 0 && (
                                  <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-700">{notesForShot(shot.no).length} 条标注</span>
                                )}
                                <button
                                  type="button"
                                  className="ml-auto text-[10.5px] text-brand hover:underline"
                                  onClick={() => {
                                    setAnnotating(shot.no);
                                    setNoteVerdict('待改');
                                    setNoteText('');
                                  }}
                                >
                                  标注
                                </button>
                              </div>
                              <p className="mt-1 text-[12px] leading-5 text-ink"><span className="text-muted">画面：</span>{shot.picture}</p>
                              <p className="text-[12px] leading-5 text-ink/85"><span className="text-muted">口播：</span>{shot.vo}</p>
                              {shot.subtitle && <p className="text-[11.5px] leading-5 text-muted">字幕：{shot.subtitle}</p>}

                              {annotating === shot.no && (
                                <div className="mt-1.5 rounded-md border border-line bg-[#fafafa] p-2">
                                  <div className="flex flex-wrap items-center gap-1">
                                    {(['好', '不好', '待改'] as const).map((verdict) => (
                                      <button
                                        key={verdict}
                                        type="button"
                                        onClick={() => setNoteVerdict(verdict)}
                                        className={`rounded border px-1.5 py-0.5 text-[11px] ${noteVerdict === verdict ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted hover:text-ink'}`}
                                      >
                                        {verdict}
                                      </button>
                                    ))}
                                    <span className="ml-auto text-[10.5px] text-muted">{shotLabel(shot)}</span>
                                  </div>
                                  <textarea
                                    value={noteText}
                                    onChange={(event) => setNoteText(event.target.value)}
                                    rows={2}
                                    placeholder="这一镜哪里好 / 哪里不对，该怎么改"
                                    className="mt-1 w-full resize-y rounded border border-line bg-white px-2 py-1 text-[12px] leading-5 outline-none focus:border-brand"
                                  />
                                  <div className="mt-1 flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      className="btn-secondary h-7 px-2 text-[11px]"
                                      onClick={() => { setAnnotating(null); setNoteText(''); }}
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-primary h-7 px-2 text-[11px]"
                                      disabled={!noteText.trim() || noteBusy}
                                      onClick={() => void saveNote(shot)}
                                    >
                                      {noteBusy ? '保存中…' : '保存标注'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                          {candidate.shots.props?.length ? (
                            <p className="text-[11.5px] text-muted">道具/物料：{candidate.shots.props.join(' · ')}</p>
                          ) : null}
                        </div>

                        <aside className="h-fit rounded-md border border-line bg-[#fafafa] p-2">
                          <p className="text-[11.5px] font-medium text-ink">标注（{notes.length}）</p>
                          <p className="mt-0.5 text-[10.5px] leading-4 text-muted">点某一镜的「标注」写下判断；标注会归档到这条脚本，后续按标注分类、优化脚本质量。</p>
                          {!notes.length && <p className="mt-2 text-[11px] text-muted">还没有标注。</p>}
                          <ul className="mt-1 space-y-1.5">
                            {notes.map((note) => (
                              <li key={note.id} className="rounded border border-line bg-white p-1.5">
                                <div className="flex items-center gap-1">
                                  <span className={`rounded px-1 text-[10px] ${note.verdict === '好' ? 'bg-emerald-100 text-emerald-700' : note.verdict === '不好' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                                    {note.verdict}
                                  </span>
                                  <span className="truncate text-[10px] text-muted">{note.blockLabel ?? ''}</span>
                                  <button
                                    type="button"
                                    className="ml-auto text-[10px] text-muted hover:text-red-600"
                                    onClick={() => void removeNote(note.id)}
                                  >
                                    删
                                  </button>
                                </div>
                                <p className="mt-0.5 text-[11px] leading-4 text-ink/85">{note.comment}</p>
                              </li>
                            ))}
                          </ul>
                        </aside>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11.5px] text-muted">这条生成于旧版本，还没有分镜稿；补生成只追加预览，不会改动上面的脚本结构。</p>
                        <button type="button" className="btn-secondary" onClick={() => void backfillShots()} disabled={shotsBusy}>
                          {shotsBusy ? '生成中…' : '补生成分镜稿'}
                        </button>
                      </div>
                    )}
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
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
