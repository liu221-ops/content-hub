import { useMemo, useState } from 'react';
import type { Decision, DecisionStatus, WorkCard } from '../data/entities';
import type { ContentFormat } from '../lib/intent';
import { candidateToTopic } from '../lib/score';
import type { Candidate } from '../lib/score';
import type { TemplateId } from '../types';
import { CandidateCard } from '../components/CandidateCard';
import { TemplatePicker } from '../components/TemplatePicker';
import { templates, workShowcase } from '../data/mock';

type TodayProps = {
  candidates: Candidate[];
  blockedCandidates: Candidate[];
  clusterCount: number;
  ideaCandidates: Candidate[];
  decisions: Decision[];
  works: WorkCard[];
  intent: string;
  submittedIntent: string;
  contentFormat: ContentFormat;
  onFormatChange: (value: ContentFormat) => void;
  onIntentChange: (value: string) => void;
  onSubmitIntent: (value: string) => void;
  onAdopt: (candidate: Candidate, templateId: TemplateId) => void;
  onAdoptWork: (work: WorkCard, templateId: TemplateId) => void;
  onDecision: (candidate: Candidate, status: DecisionStatus, reason: string) => void;
  onRestore: (id: string) => void;
  onGoTopics: () => void;
};

const examples = [
  '我想做一条 AI 会议纪要工具的实测视频',
  '想讲 AI 视频生成，给新手一个选择建议',
  '我想把最近的 AI 产品新闻讲得有意思',
];
const hotWords = ['AI 编程', 'AI 视频', '智能体', 'AI 办公', '提示词'];
const filters = ['全部', '工具实测', '教程方法', '行业事件', '零拍摄'] as const;
const statusText: Record<DecisionStatus, string> = { shoot: '已采用', skip: '已跳过', off: '不符合' };
const statusTone: Record<DecisionStatus, string> = { shoot: 'text-[#7ce3b4]', skip: 'text-[#9eb3ff]', off: 'text-amber-200' };

export function Today({
  candidates,
  blockedCandidates,
  clusterCount,
  ideaCandidates,
  decisions,
  works,
  intent,
  submittedIntent,
  contentFormat,
  onFormatChange,
  onIntentChange,
  onSubmitIntent,
  onAdopt,
  onAdoptWork,
  onDecision,
  onRestore,
  onGoTopics,
}: TodayProps) {
  const [picking, setPicking] = useState<Candidate | null>(null);
  const [pickingWork, setPickingWork] = useState<WorkCard | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('single_feature_test');
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部');
  const [expandedWorkId, setExpandedWorkId] = useState<string | null>(null);

  const visibleWorks = useMemo(() => [...works]
    .filter((work) => filter === '全部' || (filter === '零拍摄' ? work.zeroShot : work.motif === filter))
    .sort((a, b) => (workShowcase[b.id]?.heat ?? 0) - (workShowcase[a.id]?.heat ?? 0))
    .slice(0, 8), [works, filter]);
  const expandedWork = works.find((work) => work.id === expandedWorkId) ?? null;

  function pick(candidate: Candidate) {
    setPicking(candidate);
    setSelectedTemplate(candidate.suggestedTemplate);
  }

  function pickWork(work: WorkCard) {
    if (!work.templateId) return;
    setPickingWork(work);
    setSelectedTemplate(work.templateId);
  }

  function submit() {
    const value = intent.trim();
    if (!value || working) return;
    setWorking(true);
    window.setTimeout(() => { onSubmitIntent(value); setWorking(false); }, 650);
  }

  const noIdeaSource = ideaCandidates.length > 0 && ideaCandidates.every((candidate) => candidate.sources.length === 0);

  return <section className="mx-auto max-w-[1280px]">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="mb-2 text-[11px] tracking-[0.16em] text-[#8290a4]">VIRAL REFERENCES · 爆款参考池</div>
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">今天，从哪条爆款开始？</h1>
        <p className="mt-2 text-[13px] text-[#9eabba]">先看已经验证过的内容，再借用结构做一条属于你的原创脚本。</p>
      </div>
      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-[#8998a9]">互动指标与热度为演示数据 · 拆解结论来自样本</span>
    </div>

    <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_310px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">{filters.map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-3 py-1 text-[12px] ${filter === item ? 'border-[#7895ff] bg-[#263450] text-white' : 'border-white/10 bg-white/5 text-[#9eabba] hover:text-white'}`}>{item}</button>)}</div>
          <span className="text-[11px] text-[#738094]">按演示热度排序 · {visibleWorks.length} 条</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {visibleWorks.map((work) => {
            const meta = workShowcase[work.id] ?? { likes: '—', comments: '—', publishedAt: '—', heat: 60, coverText: work.motif, color: '#354052' };
            return <article key={work.id} className="overflow-hidden rounded-[14px] border border-white/10 bg-[#181e27]">
              <button className="relative block aspect-[16/9] w-full overflow-hidden text-left" style={{ backgroundColor: meta.color }} onClick={() => setExpandedWorkId(expandedWorkId === work.id ? null : work.id)} aria-label={`查看${work.title}的拆解`}>
                <span className="absolute left-4 top-3 rounded bg-black/20 px-2 py-0.5 text-[10px] text-white/70">抖音 · {work.motif}</span>
                <span className="absolute right-4 top-3 rounded-full bg-black/25 px-2 py-0.5 text-[11px] text-white">热度 {meta.heat}</span>
                <span className="absolute inset-x-4 bottom-5 text-[22px] font-semibold leading-tight tracking-tight text-white">{meta.coverText}</span>
                <span className="absolute bottom-3 right-4 text-[10px] text-white/45">封面为演示视觉</span>
              </button>
              <div className="p-4">
                <div className="mb-2 flex items-center gap-2 text-[11px] text-[#8e9aab]"><span className="text-[#c7d0dc]">{work.account}</span><span>·</span><span>{work.followers} 粉丝</span><span>·</span><span>{meta.publishedAt}</span></div>
                <h2 className="min-h-[44px] text-[15px] font-medium leading-[1.5] text-[#f1f4f8]">{work.title}</h2>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]"><span className="rounded border border-white/10 px-1.5 py-0.5 text-[#a9b6c6]">{work.hookType}</span><span className="rounded border border-white/10 px-1.5 py-0.5 text-[#a9b6c6]">{work.layer}</span>{work.zeroShot && <span className="rounded border border-emerald-300/20 bg-emerald-300/10 px-1.5 py-0.5 text-[#91d9b6]">零拍摄</span>}</div>
                <div className="mt-3 flex items-center gap-4 border-t border-white/5 pt-3 text-[11px] text-[#8492a4]"><span>赞 {meta.likes}</span><span>评 {meta.comments}</span><span>{work.durationS}s</span><span className="ml-auto text-[#9eb3ff]">可迁移 {work.transferability}/5</span></div>
                <div className="mt-3 flex gap-2"><button className="flex-1 rounded-md border border-white/10 px-3 py-1.5 text-[12px] text-[#c3ccd8] hover:border-white/30" onClick={() => setExpandedWorkId(expandedWorkId === work.id ? null : work.id)}>{expandedWorkId === work.id ? '收起拆解' : '看拆解'}</button><button className="flex-1 rounded-md bg-[#dbe5ff] px-3 py-1.5 text-[12px] font-medium text-[#1b2b4d] hover:bg-white disabled:cursor-not-allowed disabled:opacity-35" disabled={!work.templateId} title={!work.templateId ? '该作品结构暂不建议复用' : undefined} onClick={() => pickWork(work)}>用这个结构</button></div>
              </div>
            </article>;
          })}
        </div>
        {visibleWorks.length === 0 && <div className="rounded-[14px] border border-dashed border-white/15 p-10 text-center text-[12px] text-[#97a2b0]">这个分类暂时没有作品，切换分类看看。</div>}

        {expandedWork && <div className="mt-4 rounded-[14px] border border-[#3b4d6c] bg-[#19212d] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[11px] text-[#8ea5d4]">作品拆解 · {expandedWork.account}</div><h2 className="mt-1 text-[17px] font-semibold">{expandedWork.title}</h2></div><button className="text-[#8998a9] hover:text-white" onClick={() => setExpandedWorkId(null)} aria-label="关闭拆解">×</button></div>
          <p className="mt-3 text-[13px] leading-6 text-[#c3ccd8]">{expandedWork.summary}</p>
          <div className="mt-4 grid gap-3 text-[12px] text-[#9eabba] sm:grid-cols-4"><span>钩子<br /><b className="font-medium text-white">{expandedWork.hookType}</b></span><span>节奏<br /><b className="font-medium text-white">{expandedWork.pacing} · {expandedWork.cutsPerMin} 切镜/分</b></span><span>中位镜头<br /><b className="font-medium text-white">{expandedWork.medianShotS}s</b></span><span>建议模板<br /><b className="font-medium text-white">{templates.find((item) => item.id === expandedWork.templateId)?.name ?? '暂不复用'}</b></span></div>
          <div className="mt-4 flex flex-wrap gap-3"><a className="text-[12px] text-[#a1b9ff] hover:underline" href={expandedWork.url} target="_blank" rel="noreferrer">打开原片 ↗</a>{expandedWork.templateId && <button className="text-[12px] text-[#a1b9ff] hover:underline" onClick={() => pickWork(expandedWork)}>选择模板并开始写 →</button>}</div>
        </div>}
      </div>

      <aside className="space-y-4">
        <div className="rounded-[14px] border border-[#3b4552] bg-[#202732] p-4">
          <div className="text-[12px] font-medium text-[#d5deec]">没有满意的参考？</div>
          <p className="mt-1 text-[11px] leading-5 text-[#8998a9]">用一句话补充你的主题，生成另外 3 个切口。</p>
          <textarea aria-label="描述你想创作的内容" value={intent} onChange={(event) => onIntentChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } }} placeholder="例如：给产品经理实测一款 AI 会议纪要工具…" className="mt-3 min-h-[92px] w-full resize-none rounded-md border border-white/10 bg-[#151b24] p-3 text-[13px] leading-6 text-white outline-none placeholder:text-[#667487] focus:border-[#7895ff]" />
          <div className="mt-2 flex items-center justify-between gap-2"><select aria-label="内容形态" className="rounded-full border border-white/10 bg-[#27303c] px-2.5 py-1 text-[11px] text-[#d5deec] outline-none" value={contentFormat} onChange={(event) => onFormatChange(event.target.value as ContentFormat)}><option value="口播视频">口播视频</option><option value="图文">图文</option></select><button className="rounded-full bg-[#ecf1ff] px-4 py-1.5 text-[12px] font-semibold text-[#1b2b4d] hover:bg-white disabled:opacity-40" onClick={submit} disabled={!intent.trim() || working}>{working ? '整理中…' : '生成切口 ↗'}</button></div>
          <div className="mt-3 flex flex-wrap gap-1.5">{examples.slice(0, 2).map((example, index) => <button key={example} onClick={() => onIntentChange(example)} className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-[#9eabba] hover:text-white">{index === 0 ? '工具实测' : '新手选择建议'}</button>)}</div>
        </div>
        <div className="rounded-[14px] border border-white/10 bg-[#181e27] p-4"><div className="text-[12px] font-medium text-[#d5deec]">热词辅助</div><p className="mt-1 text-[11px] text-[#738094]">只提供方向，不替代已验证的爆款参考。</p><div className="mt-3 flex flex-wrap gap-2">{hotWords.map((word) => <button key={word} onClick={() => onIntentChange(`我想做一条关于${word}的口播视频`)} className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-[#a9b6c6] hover:bg-white/10 hover:text-white">#{word}</button>)}</div></div>
        <div className="rounded-[14px] border border-white/10 p-4 text-[11px] leading-5 text-[#738094]">推荐逻辑：先看内容是否已经验证，再看结构能否迁移。最终稿由你编辑，产品不保证成片相似度或播放表现。</div>
      </aside>
    </div>

    {submittedIntent && <div className="mt-8 rounded-[18px] border border-[#39475b] bg-[#19212d] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><div className="text-[12px] text-[#8ea5d4]">辅助路径 · {contentFormat} · 本地规则模拟</div><h2 className="mt-1 text-[18px] font-semibold">给你 3 个可继续打磨的切口</h2><p className="mt-1 text-[12px] text-[#95a0af]">输入：{submittedIntent}</p></div></div>
      <div className="space-y-2.5">{ideaCandidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {ideaCandidates.length === 0 && <p className="py-4 text-center text-[12px] text-[#9ca9b8]">这些切口都已处理。改一下描述，再生成新的方向。</p>}
      {noIdeaSource && <div className="mt-4 rounded-[12px] border border-[#5b4a2c] bg-[#2a2419] px-4 py-3 text-[12px] text-[#d8bd8d]">这些切口还没有匹配到素材库里的真实参考，请补充来源后再核查。</div>}
    </div>}

    <details className="mt-8 rounded-[14px] border border-white/10 bg-[#151b24] p-4">
      <summary className="cursor-pointer text-[13px] text-[#aeb9c7]">查看按素材评分的候选与处理记录 <span className="text-[#738094]">（{candidates.length} 条候选）</span></summary>
      <div className="mt-4 space-y-2.5">{candidates.map((candidate) => <CandidateCard key={candidate.clusterId} candidate={candidate} onAdopt={() => pick(candidate)} onSkip={(reason) => onDecision(candidate, 'skip', reason)} onOff={(reason) => onDecision(candidate, 'off', reason)} />)}</div>
      {candidates.length === 0 && blockedCandidates.length === 0 && <div className="rounded-[14px] border border-dashed border-white/15 p-6 text-center text-[#97a2b0]"><p>{clusterCount === 0 ? '还没有可评估的话题分组。' : '现有话题都已处理。'}</p><button className="mt-3 rounded-md border border-white/20 px-3 py-1.5 text-[12px] text-white" onClick={onGoTopics}>去建话题 →</button></div>}
      {blockedCandidates.length > 0 && <div className="mt-4 text-[12px] text-[#d8bd8d]">另有 {blockedCandidates.length} 条被账号策略过滤，不参与排序。</div>}
      {decisions.length > 0 && <ul className="mt-4 space-y-2 border-t border-white/10 pt-3">{decisions.map((decision) => <li key={decision.id} className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#9da9b7]"><span><span className={`${statusTone[decision.status]} mr-1`}>{statusText[decision.status]}</span><span className="text-[#cfd7e2]">{decision.title}</span><span className="mx-1 text-[#4f5c6d]">·</span>{decision.reason}</span><button className="text-[#a1b9ff] hover:underline" onClick={() => onRestore(decision.id)}>撤销</button></li>)}</ul>}
    </details>

    {picking && <TemplatePicker topic={candidateToTopic(picking)} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPicking(null)} onConfirm={() => { onAdopt(picking, selectedTemplate); setPicking(null); }} />}
    {pickingWork && <TemplatePicker topic={{ title: `参考：${pickingWork.title}` }} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPickingWork(null)} onConfirm={() => { onAdoptWork(pickingWork, selectedTemplate); setPickingWork(null); }} />}
  </section>;
}
