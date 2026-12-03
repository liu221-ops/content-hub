import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Material, Platform } from '../data/entities';
import { works as seedWorks } from '../data/works';
import { extractUrl, isHttpUrl, normalizeUrl, parseLinkInput } from '../lib/url';
import { parseLinkRemote } from '../lib/api';
import { newId } from '../lib/storage';

const platforms: Platform[] = ['抖音', '小红书', 'B站', '公众号', '网页'];

type Draft = {
  url: string;
  title: string;
  platform: Platform;
  author: string;
  publishedAt: string;
  views: string;
  likes: string;
  comments: string;
  shares: string;
  note: string;
};

function emptyDraft(): Draft {
  return {
    url: '', title: '', platform: '抖音', author: '', publishedAt: '',
    views: '', likes: '', comments: '', shares: '', note: '',
  };
}

function toDraft(material: Material): Draft {
  return {
    url: material.url,
    title: material.title,
    platform: material.platform,
    author: material.author,
    publishedAt: material.publishedAt,
    views: material.metrics.views ? String(material.metrics.views) : '',
    likes: material.metrics.likes ? String(material.metrics.likes) : '',
    comments: material.metrics.comments ? String(material.metrics.comments) : '',
    shares: material.metrics.shares ? String(material.metrics.shares) : '',
    note: material.note,
  };
}

function toNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function formatMetric(value: number): string {
  return value > 0 ? value.toLocaleString('zh-CN') : '—';
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="text-[11px] text-muted">{label}</span>
      {children}
    </label>
  );
}

type Props = {
  materials: Material[];
  onChange: (next: Material[]) => void;
};

export function Materials({ materials, onChange }: Props) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [platformTouched, setPlatformTouched] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [autoHint, setAutoHint] = useState('');
  const [parsing, setParsing] = useState(false);
  const lastParsedRef = useRef('');
  const formRef = useRef<HTMLDivElement>(null);

  const normalized = normalizeUrl(draft.url);
  const duplicate = Boolean(normalized) && materials.some((m) => m.normalizedUrl === normalized && m.id !== editingId);
  const platformStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const material of materials) counts.set(material.platform, (counts.get(material.platform) ?? 0) + 1);
    return [...counts.entries()].map(([name, count]) => `${name} ${count}`).join(' · ');
  }, [materials]);

  function patch(part: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...part }));
  }

  function handleUrlChange(value: string) {
    const parsed = parseLinkInput(value);
    // 本地作品卡样本里有的原片，直接把已知的标题、作者带出来
    const matched = parsed.videoId ? seedWorks.find((w) => w.url.includes(parsed.videoId)) : undefined;
    const autoTitle = parsed.title || matched?.title || '';
    const autoAuthor = parsed.author || matched?.account || '';
    const willFillTitle = Boolean(autoTitle) && !draft.title.trim();
    const willFillAuthor = Boolean(autoAuthor) && !draft.author.trim();

    setDraft((prev) => {
      const next = { ...prev, url: parsed.url || value };
      if (!platformTouched && parsed.platform !== '网页') next.platform = parsed.platform;
      if (willFillTitle) next.title = autoTitle;
      if (willFillAuthor) next.author = autoAuthor;
      return next;
    });

    if (!parsed.url) {
      setAutoHint('');
    } else if (autoTitle) {
      const bits = [`已自动识别：${parsed.platform}`];
      if (willFillAuthor) bits.push(`作者 ${autoAuthor}`);
      bits.push(willFillTitle ? '标题已填入' : '标题保留你已填的内容');
      setAutoHint(bits.join(' · '));
    } else {
      setAutoHint(`已识别：${parsed.platform} · 点「识别链接」可从页面抓取标题、作者和指标`);
    }
    setError('');
    setNotice('');
  }

  /** 调本地服务抓元数据；抖音 / 小红书抓不到时会返回原因，不编造标题 */
  async function recognize(force = false, rawInput?: string) {
    if (parsing) return;
    const raw = rawInput ?? (extractUrl(draft.url) || draft.url.trim());
    if (!isHttpUrl(raw)) {
      setAutoHint('先粘贴一个以 http:// 或 https:// 开头的链接');
      return;
    }
    const key = normalizeUrl(raw);
    if (!force && lastParsedRef.current === key) return;
    lastParsedRef.current = key;
    setParsing(true);
    const result = await parseLinkRemote(raw);
    setParsing(false);
    if (!result) {
      setAutoHint('本地数据服务没启动，只能先识别平台；用 npm run dev 启动后会自动读取标题');
      return;
    }
    if (!result.ok) {
      setAutoHint(result.error);
      return;
    }
    const filled: string[] = [];
    if (!draft.title.trim() && result.title) filled.push('标题');
    if (!draft.author.trim() && result.author) filled.push('作者');
    if (!draft.publishedAt && result.publishedAt) filled.push('发布时间');
    if (!draft.views && result.metrics.views) filled.push('播放');
    if (!draft.likes && result.metrics.likes) filled.push('点赞');
    if (!draft.comments && result.metrics.comments) filled.push('评论');
    if (!draft.shares && result.metrics.shares) filled.push('转发');
    setDraft((prev) => {
      const next = { ...prev };
      if (!platformTouched) next.platform = result.platform;
      if (!prev.title.trim() && result.title) next.title = result.title;
      if (!prev.author.trim() && result.author) next.author = result.author;
      if (!prev.publishedAt && result.publishedAt) next.publishedAt = result.publishedAt;
      if (!prev.views && result.metrics.views) next.views = String(result.metrics.views);
      if (!prev.likes && result.metrics.likes) next.likes = String(result.metrics.likes);
      if (!prev.comments && result.metrics.comments) next.comments = String(result.metrics.comments);
      if (!prev.shares && result.metrics.shares) next.shares = String(result.metrics.shares);
      return next;
    });
    const prefix = filled.length
      ? `已填入 ${filled.join('、')}`
      : draft.title.trim() || draft.author.trim()
        ? '标题/作者沿用已填内容'
        : '没有可自动填入的空字段';
    setAutoHint(`已识别：${result.platform} · ${result.reason} · ${prefix}`);
  }

  function reset() {
    setDraft(emptyDraft());
    setEditingId(null);
    setPlatformTouched(false);
    setError('');
    setNotice('');
    setAutoHint('');
    lastParsedRef.current = '';
  }

  function save() {
    const raw = extractUrl(draft.url) || draft.url.trim();
    if (!raw) {
      setError('请先粘贴素材链接');
      return;
    }
    if (!isHttpUrl(raw)) {
      setError('链接需要以 http:// 或 https:// 开头');
      return;
    }
    if (duplicate) {
      setError('这条链接已经在素材库里了');
      return;
    }
    const payload = {
      url: raw,
      normalizedUrl: normalizeUrl(raw),
      title: draft.title.trim(),
      platform: draft.platform,
      author: draft.author.trim(),
      publishedAt: draft.publishedAt,
      metrics: {
        views: toNumber(draft.views),
        likes: toNumber(draft.likes),
        comments: toNumber(draft.comments),
        shares: toNumber(draft.shares),
      },
      note: draft.note.trim(),
    };
    const wasEditing = Boolean(editingId);
    if (editingId) {
      onChange(materials.map((m) => (m.id === editingId ? { ...m, ...payload } : m)));
    } else {
      onChange([{ id: newId(), createdAt: new Date().toISOString(), ...payload }, ...materials]);
    }
    reset();
    setNotice(wasEditing ? '已保存修改' : '已入库，可在下方列表继续补标题和指标');
  }

  function startEdit(material: Material) {
    setEditingId(material.id);
    setDraft(toDraft(material));
    setPlatformTouched(true);
    setError('');
    setNotice('');
    setAutoHint('');
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function remove(material: Material) {
    if (!window.confirm(`删除素材「${material.title || material.url}」？`)) return;
    onChange(materials.filter((m) => m.id !== material.id));
    if (editingId === material.id) reset();
  }

  return (
    <section>
      <div className="mb-5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[20px] font-semibold tracking-tight">素材库</h1>
          <span className="text-[12px] text-muted">共 {materials.length} 条{platformStats ? ` · ${platformStats}` : ''}</span>
        </div>
        <p className="mt-1 text-[13px] text-muted">粘贴链接入库，自动按规范化链接去重。素材只记录链接和指标，不做搬运。</p>
      </div>

      <div ref={formRef} className="section-panel mb-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="section-heading">{editingId ? '编辑素材' : '新增素材'}</h2>
            <span className="text-[11px] text-muted">只有链接必填，标题可以之后补</span>
          </div>
          {editingId && <button className="text-[12px] text-muted hover:text-ink" onClick={reset}>取消编辑</button>}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="素材链接 *" className="sm:col-span-3">
            <div className="flex gap-2">
              <input
                className="input h-8 min-w-0 flex-1"
                placeholder="粘贴抖音 / 小红书 / B站 链接，或整段分享文案"
                value={draft.url}
                onChange={(event) => handleUrlChange(event.target.value)}
                onBlur={() => { void recognize(); }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text');
                  const url = extractUrl(pasted) || pasted.trim();
                  if (isHttpUrl(url)) window.setTimeout(() => { void recognize(true, url); }, 0);
                }}
              />
              <button className="btn-secondary shrink-0" onClick={() => { void recognize(true); }} disabled={parsing || !draft.url.trim()}>
                {parsing ? '识别中…' : '识别链接'}
              </button>
            </div>
            {autoHint && <span className="mt-0.5 text-[11px] text-brand">{autoHint}</span>}
          </Field>
          <Field label="标题" className="sm:col-span-2">
            <input
              className="input h-8"
              placeholder="先填一个能认出来的名字，之后可补"
              value={draft.title}
              onChange={(event) => patch({ title: event.target.value })}
            />
          </Field>
          <Field label="平台">
            <select
              className="input h-8"
              value={draft.platform}
              onChange={(event) => { patch({ platform: event.target.value as Platform }); setPlatformTouched(true); }}
            >
              {platforms.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
            </select>
          </Field>
          <Field label="作者 / 账号">
            <input className="input h-8" value={draft.author} onChange={(event) => patch({ author: event.target.value })} />
          </Field>
          <Field label="发布时间">
            <input type="date" className="input h-8" value={draft.publishedAt} onChange={(event) => patch({ publishedAt: event.target.value })} />
          </Field>
          <Field label="备注">
            <input className="input h-8" placeholder="为什么存这条" value={draft.note} onChange={(event) => patch({ note: event.target.value })} />
          </Field>
          <div className="sm:col-span-3">
            <div className="mb-1 text-[11px] text-muted">互动指标（填数字，未知留空）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex items-center gap-2 text-[12px] text-muted">播放
                <input className="input h-8 min-w-0 flex-1" inputMode="numeric" value={draft.views} onChange={(event) => patch({ views: event.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-[12px] text-muted">点赞
                <input className="input h-8 min-w-0 flex-1" inputMode="numeric" value={draft.likes} onChange={(event) => patch({ likes: event.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-[12px] text-muted">评论
                <input className="input h-8 min-w-0 flex-1" inputMode="numeric" value={draft.comments} onChange={(event) => patch({ comments: event.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-[12px] text-muted">转发
                <input className="input h-8 min-w-0 flex-1" inputMode="numeric" value={draft.shares} onChange={(event) => patch({ shares: event.target.value })} />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="btn-primary" onClick={save} disabled={!draft.url.trim() || duplicate}>{editingId ? '保存修改' : '入库'}</button>
          {editingId && <button className="btn-secondary" onClick={reset}>取消</button>}
          {duplicate && <span className="text-[12px] text-amber-700">这条链接已在库里，不能重复入库</span>}
          {!duplicate && error && <span className="text-[12px] text-red-600">{error}</span>}
          {!duplicate && !error && notice && <span className="text-[12px] text-emerald-700">{notice}</span>}
        </div>
      </div>

      {materials.length === 0 ? (
        <div className="rounded-md border border-dashed border-line bg-white px-6 py-10 text-center text-[13px] text-muted">
          素材库还是空的。先粘贴一条链接，之后拆作品卡时不用再翻收藏夹。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-line bg-white">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-line bg-[#fafafa] text-left text-muted">
                <th className="px-3 py-2 font-medium">素材</th>
                <th className="px-3 py-2 font-medium">平台</th>
                <th className="px-3 py-2 font-medium">作者</th>
                <th className="px-3 py-2 font-medium">发布时间</th>
                <th className="px-3 py-2 text-right font-medium">播放</th>
                <th className="px-3 py-2 text-right font-medium">赞</th>
                <th className="px-3 py-2 text-right font-medium">评</th>
                <th className="px-3 py-2 text-right font-medium">转</th>
                <th className="px-3 py-2 font-medium">备注</th>
                <th className="px-3 py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((material) => (
                <tr key={material.id} className="border-b border-line last:border-0 hover:bg-[#fcfcfc]">
                  <td className="max-w-[300px] px-3 py-2">
                    <a className="text-brand hover:underline" href={material.url} target="_blank" rel="noreferrer">
                      {material.title || '待补标题'}
                    </a>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted">{material.platform}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted">{material.author || '—'}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-muted">{material.publishedAt || '—'}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-muted">{formatMetric(material.metrics.views)}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-muted">{formatMetric(material.metrics.likes)}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-muted">{formatMetric(material.metrics.comments)}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-muted">{formatMetric(material.metrics.shares)}</td>
                  <td className="max-w-[220px] px-3 py-2 text-muted">{material.note || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button className="text-brand hover:underline" onClick={() => startEdit(material)}>编辑</button>
                    <button className="ml-3 text-muted hover:text-red-600" onClick={() => remove(material)}>删除</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted">
        <span>「—」表示指标尚未解析，不代表 0 互动</span>
        <span>去重只看规范化链接，同一视频的分享短链与长链可能仍被当成两条</span>
        <span>素材和作品卡写入本地 server/data.json（浏览器自动备份）</span>
      </div>
    </section>
  );
}
