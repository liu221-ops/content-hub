import { useState } from 'react';
import { generateScript } from '../lib/hub';

type Setting = {
  topicType: string; audience: string; coreProblem: string;
  deliverable: string; neededMaterial: string[];
};

type Block = { label: string; targetChars: number | null; text: string; shot: string; chars: number; ratio: number };

type ReviewIssue = { dimension: string; problem: string; fix: string };

type Candidate = {
  cardId: string;
  cardTitle: string;
  framework?: string[];
  matchReason: string;
  sampleCount?: number;
  checkStatus?: string;
  script?: { blocks: Block[]; totalChars: number; missingMaterial: string[] };
  review?: { verdict: string; issues: ReviewIssue[] };
  error?: string;
};

type Result = {
  generatedAt: string;
  model: string;
  input: { topic: string; audience: string | null; lengthWords: number; want: number };
  setting: Setting;
  matchFallback: boolean;
  candidates: Candidate[];
};

export function Generator() {
  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState('');
  const [lengthWords, setLengthWords] = useState('600');
  const [want, setWant] = useState<'2' | '3'>('2');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [openIdx, setOpenIdx] = useState(0);

  const run = async () => {
    if (!topic.trim()) { setError('先写一个话题'); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await generateScript({
        topic: topic.trim(),
        audience: audience.trim() || undefined,
        lengthWords: Number(lengthWords) || 600,
        candidates: Number(want),
      }) as Result;
      setResult(r);
      setOpenIdx(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <div>
        <h1 className="section-heading">按方法生成</h1>
        <p className="mt-1 text-[12.5px] text-muted">
          话题 → 内容设定 → 从方法库匹配 2–3 张卡 → 逐项约束写脚本 → 独立核查。一次约 1–2 分钟。
        </p>
      </div>

      <div className="section-panel space-y-3">
        <label className="block text-[12px] text-muted">话题
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            rows={2}
            placeholder="例如：怎么用 AI 把一周的选题一次性排完"
            className="mt-1 w-full rounded-md border border-line bg-white px-2.5 py-2 text-[13px] leading-6 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-[12px] text-muted">目标受众（选填）
            <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="例如：日更的科技博主"
              className="mt-1 h-8 w-full rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand" />
          </label>
          <label className="text-[12px] text-muted">目标字数
            <input value={lengthWords} onChange={(e) => setLengthWords(e.target.value)} type="number" min={150} max={2000}
              className="mt-1 h-8 w-full rounded-md border border-line bg-white px-2 text-[12px] outline-none focus:border-brand" />
          </label>
          <label className="text-[12px] text-muted">候选数
            <select value={want} onChange={(e) => setWant(e.target.value as '2' | '3')}
              className="mt-1 h-8 w-full rounded-md border border-line bg-white px-2 text-[12px]">
              <option value="2">2 版</option>
              <option value="3">3 版</option>
            </select>
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void run()}>
            {busy ? '生成中…（约 1–2 分钟）' : '生成脚本'}
          </button>
          {error && <span className="text-[12px] text-red-600">{error}</span>}
        </div>
      </div>

      {result && (
        <>
          <div className="section-panel">
            <h2 className="text-[13.5px] font-semibold">内容设定</h2>
            <ul className="mt-1.5 space-y-1 text-[12.5px]">
              {([
                ['话题类型', result.setting.topicType],
                ['写给谁', result.setting.audience],
                ['核心问题', result.setting.coreProblem],
                ['目标交付', result.setting.deliverable],
              ] as const).map(([k, v]) => (
                <li key={k} className="flex gap-2"><span className="w-16 shrink-0 text-muted">{k}</span><span className="min-w-0 flex-1 text-ink/85">{v || '—'}</span></li>
              ))}
            </ul>
            {result.setting.neededMaterial.length > 0 && (
              <p className="mt-2 text-[11.5px] text-muted">需要准备的素材：{result.setting.neededMaterial.join('；')}</p>
            )}
            <p className="mt-2 text-[11.5px] text-muted">
              {result.candidates.length} 个候选 · 模型 {result.model} · 生成于 {new Date(result.generatedAt).toLocaleTimeString()}
              {result.matchFallback && ' · 匹配为兜底结果（模型未给出理由）'}
            </p>
          </div>

          <div className="flex gap-1.5">
            {result.candidates.map((_, i) => (
              <button key={i} type="button" onClick={() => setOpenIdx(i)}
                className={`rounded-md border px-2.5 py-1 text-[12px] ${openIdx === i ? 'border-brand bg-brand/10 text-brand' : 'border-line bg-white text-muted hover:text-ink'}`}>
                候选 {String.fromCharCode(65 + i)}
              </button>
            ))}
          </div>

          {result.candidates.map((c, i) => {
            if (i !== openIdx) return null;
            return (
              <div key={i} className="section-panel space-y-3">
                <div>
                  <h2 className="text-[13.5px] font-semibold">{c.cardTitle}</h2>
                  <p className="mt-1 text-[12px] leading-5 text-muted">匹配理由：{c.matchReason}</p>
                  {c.framework && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11.5px]">
                      {c.framework.map((f, k) => (
                        <span key={k} className="flex items-center gap-1">
                          {k > 0 && <span className="text-muted">→</span>}
                          <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-ink/75">{f}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {c.error && <p className="text-[12.5px] text-red-600">生成失败：{c.error}</p>}

                {c.script && (
                  <>
                    <div className="flex flex-wrap gap-2 text-[11.5px] text-muted">
                      <span>共 {c.script.totalChars} 字 · {c.script.blocks.length} 段</span>
                      {c.review && (
                        <span className={`rounded border px-1.5 py-0.5 ${c.review.verdict === '可用' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                          核查：{c.review.verdict}（{c.review.issues.length} 个问题）
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {c.script.blocks.map((b, k) => (
                        <div key={k} className="rounded-md border border-line p-2.5">
                          <div className="flex flex-wrap items-baseline gap-2 text-[12px]">
                            <span className="font-medium">{b.label}</span>
                            <span className="tabular-nums text-ink">{b.chars} 字</span>
                            <span className="tabular-nums text-muted">{(b.ratio * 100).toFixed(1)}%</span>
                            {b.targetChars && <span className="text-[11px] text-muted">目标 {b.targetChars}</span>}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-6 text-ink/85">{b.text}</p>
                          {b.shot && <p className="mt-1 text-[11.5px] text-muted">画面：{b.shot}</p>}
                        </div>
                      ))}
                    </div>

                    {c.script.missingMaterial.length > 0 && (
                      <p className="text-[11.5px] text-amber-700">还缺素材：{c.script.missingMaterial.join('；')}</p>
                    )}

                    {c.review && c.review.issues.length > 0 && (
                      <section>
                        <h3 className="text-[12.5px] font-medium">核查发现的问题</h3>
                        <ul className="mt-1 space-y-1.5">
                          {c.review.issues.map((x, k) => (
                            <li key={k} className="text-[12px] leading-5">
                              <span className="rounded bg-[#f4f6f9] px-1.5 py-0.5 text-[10.5px] text-muted">{x.dimension}</span>
                              <span className="ml-1.5 text-ink/85">{x.problem}</span>
                              {x.fix && <span className="ml-1 text-muted">→ {x.fix}</span>}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
