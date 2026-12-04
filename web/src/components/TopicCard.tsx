import { useState } from 'react';
import type { SkipReason, Topic } from '../types';
import { ScoreBar } from './ScoreBar';

const reasons: SkipReason[] = ['撞题', '不够热', '做不动', '不感兴趣'];

export function TopicCard({ topic, onAdopt, onSkip }: { topic: Topic; onAdopt: () => void; onSkip: (reason: string) => void }) {
  const [showSources, setShowSources] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const [customReason, setCustomReason] = useState('');
  return (
    <article className="rounded-[12px] border border-white/10 bg-[#242c38] px-4 py-3.5 transition-colors hover:border-[#63789d] sm:px-5">
      <div className="flex gap-4">
        <ScoreBar score={topic.score} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className="text-[15px] font-semibold leading-[1.45] text-white">{topic.title}</h3>
            {topic.sponsoredRisk && <span className="rounded border border-white/15 px-1.5 py-0.5 text-[11px] text-[#9da9b7]">可能商单</span>}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-[#aeb9c7]">{topic.reason}</p>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#8998a9]">
              <span>{topic.motif}</span><span className="text-[#566576]">·</span><span>{topic.layer}</span><span className="text-[#566576]">·</span>
              {topic.sources.length ? <button className="text-brand-soft hover:underline" onClick={() => setShowSources((value) => !value)} aria-expanded={showSources}>{topic.sources.length} 个来源 {showSources ? '收起' : '展开'}</button> : <span>待补来源</span>}
              <span className="text-[#566576]">·</span><span>预计 {topic.estMinutes} 分钟</span>
            </div>
            <div className="flex gap-2">
              <button className="rounded-md border border-white/15 px-3 py-1.5 text-[12px] text-[#c1cad6] hover:border-white/35" onClick={() => setShowSkip((value) => !value)}>跳过</button>
              <button className="rounded-md bg-[#6e8af5] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#819bff]" onClick={onAdopt}>采用 →</button>
            </div>
          </div>
          {showSources && <div className="mt-3 border-t border-white/10 pt-2 text-[12px]">
            <div className="mb-1 text-[#8793a3]">以下为演示占位链接，不能用于事实核查</div>
            {topic.sources.map((source, index) => <div key={`${source.url}-${index}`} className="py-0.5 text-[#b6c1cf]">{index + 1}. [{source.platform}] {source.title}</div>)}
          </div>}
          {showSkip && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[12px]">
            <span className="text-[#9da9b7]">跳过原因</span>
            {reasons.map((reason) => <button className="rounded border border-white/15 px-2 py-1 text-[#b9c4d0] hover:border-[#849fff]" key={reason} onClick={() => onSkip(reason)}>{reason}</button>)}
            <input className="h-7 w-36 rounded border border-white/15 bg-[#1a222c] px-2 text-white outline-none focus:border-[#849fff]" placeholder="其他原因" value={customReason} onChange={(event) => setCustomReason(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && customReason.trim()) onSkip(customReason.trim()); }} aria-label="其他跳过原因" />
            <button className="rounded border border-white/15 px-2 py-1 text-white disabled:opacity-40" disabled={!customReason.trim()} onClick={() => onSkip(customReason.trim())}>确认</button>
          </div>}
        </div>
      </div>
    </article>
  );
}
