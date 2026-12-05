import { useState } from 'react';
import type { DecisionStatus } from '../data/entities';
import type { Candidate } from '../lib/score';

const skipReasons = ['撞题', '不够热', '做不动', '不感兴趣'];
const decisionText: Record<DecisionStatus, string> = { shoot: '已采用', skip: '已跳过', off: '不符合' };

type Props = {
  candidate: Candidate;
  light?: boolean;
  decision?: { id: string; status: DecisionStatus; reason: string };
  onRestore?: (id: string) => void;
  onAdopt: () => void;
  onSkip: (reason: string) => void;
  onOff: (reason: string) => void;
};

export function CandidateCard({ candidate, light = false, decision, onRestore, onAdopt, onSkip, onOff }: Props) {
  const [panel, setPanel] = useState<'skip' | 'off' | null>(null);
  const [showFactors, setShowFactors] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [custom, setCustom] = useState('');
  const score = candidate.score;

  const tone = light
    ? score === null ? null
      : score >= 80 ? { text: 'text-emerald-600', bar: 'bg-emerald-500' }
        : score >= 60 ? { text: 'text-brand', bar: 'bg-brand' }
          : { text: 'text-muted', bar: 'bg-gray-400' }
    : score === null ? null
      : score >= 80 ? { text: 'text-[#7ce3b4]', bar: 'bg-[#6ae0ad]' }
        : score >= 60 ? { text: 'text-[#9eb3ff]', bar: 'bg-[#8fa7ff]' }
          : { text: 'text-[#b7c1cd]', bar: 'bg-gray-400' };

  const cardClass = light
    ? 'rounded-[12px] border border-line bg-white px-4 py-3.5 transition-colors hover:border-[#b9c6da] sm:px-5'
    : 'rounded-[12px] border border-white/10 bg-[#242c38] px-4 py-3.5 transition-colors hover:border-[#63789d] sm:px-5';
  const titleClass = light ? 'text-ink' : 'text-white';
  const reasonClass = light ? 'text-muted' : 'text-[#aeb9c7]';
  const metaClass = light ? 'text-muted' : 'text-[#8998a9]';
  const sepClass = light ? 'text-[#c8d0db]' : 'text-[#566576]';
  const linkClass = light ? 'text-brand hover:underline' : 'text-brand-soft hover:underline';
  const warnClass = light ? 'text-amber-700' : 'text-[#d3b27a]';
  const dividerClass = light ? 'border-line' : 'border-white/10';
  const subtleClass = light ? 'text-muted' : 'text-[#8793a3]';
  const actionClass = light
    ? 'rounded-md border border-line px-3 py-1.5 text-[12px] text-ink hover:border-[#b9c6da] hover:bg-[#f7f8fa]'
    : 'rounded-md border border-white/15 px-3 py-1.5 text-[12px] text-[#c1cad6] hover:border-white/35';
  const inputClass = light
    ? 'h-7 rounded border border-line bg-white px-2 text-ink outline-none focus:border-brand'
    : 'h-7 rounded border border-white/15 bg-[#1a222c] px-2 text-white outline-none focus:border-[#849fff]';
  const chipClass = light
    ? 'rounded border border-line px-2 py-1 text-[12px] text-ink hover:border-[#b9c6da] hover:bg-[#f7f8fa]'
    : 'rounded border border-white/15 px-2 py-1 text-[12px] text-[#b9c4d0] hover:border-[#849fff]';

  function toggle(next: 'skip' | 'off') {
    setPanel((current) => (current === next ? null : next));
    setCustom('');
  }

  return (
    <article className={cardClass}>
      <div className="flex gap-4">
        <div className="flex w-14 shrink-0 flex-col items-start gap-1.5">
          {score === null ? (
            <span
              className={`text-[13px] leading-[26px] ${light ? 'text-muted' : 'text-[#9da9b7]'}`}
              title="可用评分因子不足 2 条（缺播放量、发布时间或账号定位），补齐后再评分"
            >
              待评估
            </span>
          ) : (
            <>
              <span className={`num text-[26px] font-semibold leading-none ${tone!.text}`}>{score}</span>
              <div className={`h-1 w-12 overflow-hidden rounded-full ${light ? 'bg-black/5' : 'bg-white/10'}`}>
                <div className={`h-full ${tone!.bar}`} style={{ width: `${score}%` }} />
              </div>
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className={`text-[15px] font-semibold leading-[1.45] ${titleClass}`}>{candidate.title}</h3>
            {candidate.blocked && (
              <span className={`rounded border px-1.5 py-0.5 text-[11px] ${light ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-amber-400/40 text-amber-200'}`}>不符合策略</span>
            )}
            {decision && (
              <span className={`rounded border px-1.5 py-0.5 text-[11px] ${light ? 'border-line bg-[#f5f6f8] text-muted' : 'border-white/15 bg-white/5 text-[#9da9b7]'}`}>{decisionText[decision.status]}</span>
            )}
          </div>
          <p className={`mt-1 text-[13px] leading-5 ${reasonClass}`}>{candidate.reason}</p>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] ${metaClass}`}>
              <span>{candidate.motif}</span>
              <span className={sepClass}>·</span>
              <span>{candidate.layer}</span>
              <span className={sepClass}>·</span>
              <span title="候选来自素材库话题，话题为空时不参与热度与时效打分">来源话题 · {candidate.materialIds.length ? `${candidate.materialIds.length} 条素材` : '暂无已发布样本'}</span>
              <span className={sepClass}>·</span>
              {candidate.sources.length ? (
                <button className={linkClass} onClick={() => setShowSources((value) => !value)} aria-expanded={showSources}>
                  {candidate.sources.length} 条真实素材 {showSources ? '收起' : '展开'}
                </button>
              ) : (
                <span className={warnClass}>待补来源</span>
              )}
              <span className={sepClass}>·</span>
              <span>预计 {candidate.estMinutes} 分钟</span>
              <span className={sepClass}>·</span>
              <button className={linkClass} onClick={() => setShowFactors((value) => !value)} aria-expanded={showFactors}>
                打分依据 {showFactors ? '收起' : '展开'}
              </button>
            </div>
            <div className="flex gap-2">
              {decision ? (
                <button className={actionClass} onClick={() => onRestore?.(decision.id)}>撤销处理</button>
              ) : (
                <>
                  <button className={actionClass} onClick={() => toggle('skip')}>跳过</button>
                  <button className={actionClass} onClick={() => toggle('off')}>不符合</button>
                  <button className={`rounded-md px-3 py-1.5 text-[12px] font-medium text-white ${light ? 'bg-brand hover:bg-brand/90' : 'bg-[#6e8af5] hover:bg-[#819bff]'}`} onClick={onAdopt}>采用 →</button>
                </>
              )}
            </div>
          </div>

          {showFactors && (
            <div className={`mt-3 space-y-1.5 border-t pt-3 text-[12px] ${dividerClass}`}>
              <div className={`mb-1 ${subtleClass}`}>分项得分 · 权重来自「账号设置」· 缺数据时显示待评估</div>
              {candidate.factors.map((factor) => (
                <div key={factor.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className={`w-16 shrink-0 ${light ? 'text-ink' : 'text-[#c8d1dd]'}`}>{factor.label}</span>
                  <span className={`num w-14 shrink-0 text-right ${light ? 'text-ink' : 'text-white'}`}>{factor.score === null ? '待评估' : factor.score}</span>
                  <span className={`w-12 shrink-0 text-[11px] ${light ? 'text-muted' : 'text-[#6f7c8e]'}`}>权重 {factor.weight}</span>
                  <span className={`min-w-0 flex-1 ${light ? 'text-muted' : 'text-[#9da9b7]'}`}>{factor.note}</span>
                </div>
              ))}
            </div>
          )}

          {showSources && (
            <div className={`mt-3 border-t pt-2 text-[12px] ${dividerClass}`}>
              <div className={`mb-1 ${subtleClass}`}>来源来自素材库，可点开核对</div>
              {candidate.sources.map((source, index) => (
                <div key={`${source.url}-${index}`} className="py-0.5">
                  <span className={subtleClass}>{index + 1}. [{source.platform}]</span>{' '}
                  <a className={light ? 'text-ink hover:underline' : 'text-[#b6c1cf] hover:underline'} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                </div>
              ))}
            </div>
          )}

          {panel === 'skip' && (
            <div className={`mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-[12px] ${dividerClass}`}>
              <span className={subtleClass}>跳过原因（会保存，刷新后仍可查）</span>
              {skipReasons.map((reason) => (
                <button className={chipClass} key={reason} onClick={() => onSkip(reason)}>{reason}</button>
              ))}
              <input
                className={`${inputClass} w-36`}
                placeholder="其他原因"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && custom.trim()) onSkip(custom.trim()); }}
                aria-label="其他跳过原因"
              />
              <button className={`${chipClass} disabled:opacity-40`} disabled={!custom.trim()} onClick={() => onSkip(custom.trim())}>确认</button>
            </div>
          )}

          {panel === 'off' && (
            <div className={`mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-[12px] ${dividerClass}`}>
              <span className={subtleClass}>为什么不符合账号定位？</span>
              <input
                className={`${inputClass} w-48`}
                placeholder="例如：受众对不上 / 素材成本太高"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') onOff(custom.trim() || '不符合账号定位'); }}
                aria-label="不符合原因"
              />
              <button className={chipClass} onClick={() => onOff(custom.trim() || '不符合账号定位')}>确认不符合</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
