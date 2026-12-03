import { useState } from 'react';
import type { Decision, DecisionStatus } from '../data/entities';
import type { ContentFormat } from '../lib/intent';
import { candidateToTopic } from '../lib/score';
import type { Candidate } from '../lib/score';
import type { TemplateId } from '../types';
import { CandidateCard } from '../components/CandidateCard';
import { TemplatePicker } from '../components/TemplatePicker';

type TodayProps = {
  candidates: Candidate[];
  blockedCandidates: Candidate[];
  clusterCount: number;
  ideaCandidates: Candidate[];
  decisions: Decision[];
  intent: string;
  submittedIntent: string;
  contentFormat: ContentFormat;
  onFormatChange: (value: ContentFormat) => void;
  onIntentChange: (value: string) => void;
  onSubmitIntent: (value: string) => void;
  onAdopt: (candidate: Candidate, templateId: TemplateId) => void;
  onDecision: (candidate: Candidate, status: DecisionStatus, reason: string) => void;
  onRestore: (id: string) => void;
  onGoTopics: () => void;
};

const examples = [
  '我想做一条 AI 会议纪要工具的实测视频',
  '想讲 AI 视频生成，给新手一个选择建议',
  '我想把最近的 AI 产品新闻讲得有意思',
];

const statusText: Record<DecisionStatus, string> = { shoot: '已采用', skip: '已跳过', off: '不符合' };
const statusTone: Record<DecisionStatus, string> = { shoot: 'text-[#7ce3b4]', skip: 'text-[#9eb3ff]', off: 'text-amber-200' };

export function Today({
  candidates,
  blockedCandidates,
  clusterCount,
  ideaCandidates,
  decisions,
  intent,
  submittedIntent,
  contentFormat,
  onFormatChange,
  onIntentChange,
  onSubmitIntent,
  onAdopt,
  onDecision,
  onRestore,
  onGoTopics,
}: TodayProps) {
  const [picking, setPicking] = useState<Candidate | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('single_feature_test');
  const [working, setWorking] = useState(false);

  function pick(candidate: Candidate) {
    setPicking(candidate);
    setSelectedTemplate(candidate.suggestedTemplate);
  }

  function submit() {
    const value = intent.trim();
    if (!value || working) return;
    setWorking(true);
    window.setTimeout(() => { onSubmitIntent(value); setWorking(false); }, 650);
  }

  const noIdeaSource = ideaCandidates.length > 0 && ideaCandidates.every((candidate) => candidate.sources.length === 0);

  return <section className="mx-auto max-w-[1040px]">
    <div className="mx-auto max-w-[860px] pb-10 pt-8 text-center sm:pt-16">
      <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#3b4658] bg-[#1a2230] px-3 py-1 text-[11px] text-[#9cb9ff]"><span className="text-[14px]">✦</span> 从想法到选题，再到初稿</div>
      <h1 className="text-[31px] font-semibold tracking-tight sm:text-[40px]">今天，你想创作什么？</h1>
      <p className="mt-3 text-[14px] text-[#a1aab9]">用一句话说出主题、受众或你想验证的问题，先找到值得做的切口。</p>
      <div className="mt-8 rounded-[18px] border border-[#3b4552] bg-[#202732] p-2 text-left focus-within:border-[#7895ff]">
        <textarea aria-label="描述你想创作的内容" autoFocus value={intent} onChange={(event) => onIntentChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } }} placeholder="例如：我想做一条给产品经理看的 AI 会议纪要工具实测，重点讲它到底能省多少时间…" className="min-h-[94px] w-full resize-none bg-transparent px-4 pt-3 text-[15px] leading-6 text-white outline-none placeholder:text-[#768294]" />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-3 pt-2">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#9eabba]"><span className="rounded-full bg-[#303a49] px-2.5 py-1 text-white/85">✧ 找选题</span><select aria-label="内容形态" className="rounded-full border border-white/10 bg-[#27303c] px-2.5 py-1 text-[#d5deec] outline-none" value={contentFormat} onChange={(event) => onFormatChange(event.target.value as ContentFormat)}><option value="口播视频">口播视频</option><option value="图文">图文</option></select><span className="hidden sm:inline">Enter 开始 · Shift+Enter 换行</span></div>
          <button className="rounded-full bg-[#ecf1ff] px-5 py-2 text-[13px] font-semibold text-[#1b2b4d] hover:bg-white disabled:cursor-not-allowed disabled:opacity-40" onClick={submit} disabled={!intent.trim() || working}>{working ? '正在整理…' : '生成选题 ↗'}</button>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[12px]"><span className="text-[#798595]">试试这样说</span>{examples.map((example) => <button key={example} onClick={() => onIntentChange(example)} className="rounded-full border border-white/10 bg-[#1b212b] px-3 py-1.5 text-[#bac3d0] hover:border-[#6586ee] hover:text-white">{example}</button>)}</div>
    </div>

    {submittedIntent && <div className="mb-10 rounded-[18px] border border-[#39475b] bg-[#19212d] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><div className="text-[12px] text-[#8ea5d4]">基于你的描述 · {contentFormat} · 关键词匹配素材库</div><h2 className="mt-1 text-[18px] font-semibold">给你 3 个可继续打磨的切口</h2><p className="mt-1 text-[12px] text-[#95a0af]">输入：{submittedIntent}</p></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-[#8998a9]">切口来自本地规则，素材来自素材库</span></div>
      <div className="space-y-2.5">{ideaCandidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {ideaCandidates.length === 0 && <p className="py-4 text-center text-[12px] text-[#9ca9b8]">这些切口都已处理。改一下描述，再生成新的方向。</p>}
      {noIdeaSource && <div className="mt-4 rounded-[12px] border border-[#5b4a2c] bg-[#2a2419] px-4 py-3 text-[12px] leading-5 text-[#d8bd8d]">这些切口还没有匹配到素材库里的真实参考。先去素材库补一条相关链接，评分和来源才有依据。</div>}
    </div>}

    <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-white/10 pb-3"><div><div className="mb-1 text-[11px] tracking-[0.16em] text-[#8290a4]">TODAY'S CANDIDATES</div><h2 className="text-[20px] font-semibold">今日候选 <span className="ml-1 text-[12px] font-normal text-[#8693a5]">{candidates.length} 条</span></h2></div><span className="text-[12px] text-[#8693a5]">分数由素材指标与账号设置实时计算 · 成本按作品卡估算</span></div>
    <div className="space-y-2.5">{candidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>

    {candidates.length === 0 && blockedCandidates.length === 0 && <div className="rounded-[14px] border border-dashed border-white/15 p-8 text-center text-[#97a2b0]">
      <p>{clusterCount === 0 ? '还没有可评估的话题分组。先在素材库里勾选素材建一个话题，候选会按真实指标算分。' : '现有话题都已处理。可以在下方「已处理」里撤销，或建一个新话题继续。'}</p>
      <button className="mt-3 rounded-md border border-white/20 px-3 py-1.5 text-[12px] text-white hover:border-white/50" onClick={onGoTopics}>去建话题 →</button>
    </div>}

    {blockedCandidates.length > 0 && <div className="mt-4 rounded-[14px] border border-[#5b4a2c] bg-[#2a2419] p-4">
      <div className="text-[12px] text-[#d8bd8d]">不符合账号策略 {blockedCandidates.length} 条（已按禁忌词 / 时长上限过滤，不参与排序）</div>
      {blockedCandidates.map((candidate) => <div key={candidate.clusterId} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[12px] text-[#c8b18a]">
        <span>{candidate.title} · {candidate.blocked}</span>
        <button className="rounded border border-white/15 px-2 py-1 text-white/80 hover:border-white/40" onClick={() => onDecision(candidate, 'off', candidate.blocked)}>标为不符合</button>
      </div>)}
    </div>}

    {decisions.length > 0 && <details className="mt-5 rounded-[14px] border border-white/10 bg-[#1a212b] p-4">
      <summary className="cursor-pointer text-[13px] text-[#c3ccd8]">已处理 {decisions.length} 条（跳过原因已保存，刷新后仍可查）</summary>
      <ul className="mt-3 space-y-2">
        {decisions.map((decision) => <li key={decision.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2 text-[12px] text-[#9da9b7] last:border-0 last:pb-0">
          <span className="min-w-0">
            <span className={`${statusTone[decision.status]} mr-1`}>{statusText[decision.status]}</span>
            <span className="text-[#cfd7e2]">{decision.title}</span>
            <span className="mx-1 text-[#4f5c6d]">·</span>{decision.reason}
            <span className="mx-1 text-[#4f5c6d]">·</span>{decision.at.slice(0, 16).replace('T', ' ')}
          </span>
          <button className="shrink-0 text-[#a1b9ff] hover:underline" onClick={() => onRestore(decision.id)}>撤销</button>
        </li>)}
      </ul>
    </details>}

    {picking && <TemplatePicker topic={candidateToTopic(picking)} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPicking(null)} onConfirm={() => { onAdopt(picking, selectedTemplate); setPicking(null); }} />}
  </section>;
}
