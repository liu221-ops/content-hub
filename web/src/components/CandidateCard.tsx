import { useState } from 'react';
import type { Candidate } from '../lib/score';

const skipReasons = ['撞题', '不够热', '做不动', '不感兴趣'];

function scoreTone(score: number) {
  if (score >= 80) return { text: 'text-[#7ce3b4]', bar: 'bg-[#6ae0ad]' };
  if (score >= 60) return { text: 'text-[#9eb3ff]', bar: 'bg-[#8fa7ff]' };
  return { text: 'text-[#b7c1cd]', bar: 'bg-gray-400' };
}

type Props = {
  candidate: Candidate;
  onAdopt: () => void;
  onSkip: (reason: string) => void;
  onOff: (reason: string) => void;
};

export function CandidateCard({ candidate, onAdopt, onSkip, onOff }: Props) {
  const [panel, setPanel] = useState<'skip' | 'off' | null>(null);
  const [showFactors, setShowFactors] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [custom, setCustom] = useState('');
  const score = candidate.score;
  const tone = score === null ? null : scoreTone(score);

  function toggle(next: 'skip' | 'off') {
    setPanel((current) => (current === next ? null : next));
    setCustom('');
  }

  return (
    <article className="rounded-[12px] border border-white/10 bg-[#242c38] px-4 py-3.5 transition-colors hover:border-[#63789d] sm:px-5">
      <div className="flex gap-4">
        <div className="flex w-14 shrink-0 flex-col items-start gap-1.5">
          {score === null ? (
            <span className="text-[13px] leading-[26px] text-[#9da9b7]">待评估</span>
          ) : (
            <>
              <span className={`num text-[26px] font-semibold leading-none ${tone!.text}`}>{score}</span>
              <div className="h-1 w-12 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full ${tone!.bar}`} style={{ width: `${score}%` }} />
              </div>
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className="text-[15px] font-semibold leading-[1.45] text-white">{candidate.title}</h3>
            {candidate.blocked && (
              <span className="rounded border border-amber-400/40 px-1.5 py-0.5 text-[11px] text-amber-200">不符合策略</span>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-[#aeb9c7]">{candidate.reason}</p>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#8998a9]">
              <span>{candidate.motif}</span>
              <span className="text-[#566576]">·</span>
              <span>{candidate.layer}</span>
              <span className="text-[#566576]">·</span>
              {candidate.sources.length ? (
                <button className="text-brand-soft hover:underline" onClick={() => setShowSources((value) => !value)} aria-expanded={showSources}>
                  {candidate.sources.length} 条真实素材 {showSources ? '收起' : '展开'}
                </button>
              ) : (
                <span className="text-[#d3b27a]">待补来源</span>
              )}
              <span className="text-[#566576]">·</span>
              <span>预计 {candidate.estMinutes} 分钟</span>
              <span className="text-[#566576]">·</span>
              <button className="text-brand-soft hover:underline" onClick={() => setShowFactors((value) => !value)} aria-expanded={showFactors}>
                打分依据 {showFactors ? '收起' : '展开'}
              </button>
            </div>
            <div className="flex gap-2">
              <button className="rounded-md border border-white/15 px-3 py-1.5 text-[12px] text-[#c1cad6] hover:border-white/35" onClick={() => toggle('skip')}>跳过</button>
              <button className="rounded-md border border-white/15 px-3 py-1.5 text-[12px] text-[#c1cad6] hover:border-white/35" onClick={() => toggle('off')}>不符合</button>
              <button className="rounded-md bg-[#6e8af5] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#819bff]" onClick={onAdopt}>采用 →</button>
            </div>
          </div>

          {showFactors && (
            <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3 text-[12px]">
              <div className="mb-1 text-[#8793a3]">分项得分 · 权重来自「账号设置」· 缺数据时显示待评估</div>
              {candidate.factors.map((factor) => (
                <div key={factor.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="w-16 shrink-0 text-[#c8d1dd]">{factor.label}</span>
                  <span className="num w-14 shrink-0 text-right text-white">{factor.score === null ? '待评估' : factor.score}</span>
                  <span className="w-12 shrink-0 text-[11px] text-[#6f7c8e]">权重 {factor.weight}</span>
                  <span className="min-w-0 flex-1 text-[#9da9b7]">{factor.note}</span>
                </div>
              ))}
            </div>
          )}

          {showSources && (
            <div className="mt-3 border-t border-white/10 pt-2 text-[12px]">
              <div className="mb-1 text-[#8793a3]">来源来自素材库，可点开核对</div>
              {candidate.sources.map((source, index) => (
                <div key={`${source.url}-${index}`} className="py-0.5">
                  <span className="text-[#7f8c9d]">{index + 1}. [{source.platform}]</span>{' '}
                  <a className="text-[#b6c1cf] hover:underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                </div>
              ))}
            </div>
          )}

          {panel === 'skip' && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[12px]">
              <span className="text-[#9da9b7]">跳过原因（会保存，刷新后仍可查）</span>
              {skipReasons.map((reason) => (
                <button className="rounded border border-white/15 px-2 py-1 text-[#b9c4d0] hover:border-[#849fff]" key={reason} onClick={() => onSkip(reason)}>{reason}</button>
              ))}
              <input
                className="h-7 w-36 rounded border border-white/15 bg-[#1a222c] px-2 text-white outline-none focus:border-[#849fff]"
                placeholder="其他原因"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && custom.trim()) onSkip(custom.trim()); }}
                aria-label="其他跳过原因"
              />
              <button className="rounded border border-white/15 px-2 py-1 text-white disabled:opacity-40" disabled={!custom.trim()} onClick={() => onSkip(custom.trim())}>确认</button>
            </div>
          )}

          {panel === 'off' && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[12px]">
              <span className="text-[#9da9b7]">为什么不符合账号定位？</span>
              <input
                className="h-7 w-48 rounded border border-white/15 bg-[#1a222c] px-2 text-white outline-none focus:border-[#849fff]"
                placeholder="例如：受众对不上 / 素材成本太高"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') onOff(custom.trim() || '不符合账号定位'); }}
                aria-label="不符合原因"
              />
              <button className="rounded border border-white/15 px-2 py-1 text-white" onClick={() => onOff(custom.trim() || '不符合账号定位')}>确认不符合</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
