import { useState } from 'react';
import type { TemplateId, Topic } from '../types';
import { TopicCard } from '../components/TopicCard';
import { TemplatePicker } from '../components/TemplatePicker';
import type { ContentFormat } from '../lib/intent';

type TodayProps = {
  topics: Topic[];
  suggestedTopics: Topic[];
  intent: string;
  submittedIntent: string;
  contentFormat: ContentFormat;
  onFormatChange: (value: ContentFormat) => void;
  onIntentChange: (value: string) => void;
  onSubmitIntent: (value: string) => void;
  onAdopt: (topic: Topic, templateId: TemplateId) => void;
  onSkip: (id: string, reason: string) => void;
};

const examples = [
  '我想做一条 AI 会议纪要工具的实测视频',
  '想讲 AI 视频生成，给新手一个选择建议',
  '我想把最近的 AI 产品新闻讲得有意思',
];

export function Today({ topics, suggestedTopics, intent, submittedIntent, contentFormat, onFormatChange, onIntentChange, onSubmitIntent, onAdopt, onSkip }: TodayProps) {
  const [picking, setPicking] = useState<Topic | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('single_feature_test');
  const [working, setWorking] = useState(false);
  const sorted = [...topics].sort((a, b) => b.score - a.score);
  function pick(topic: Topic) { setPicking(topic); setSelectedTemplate(topic.suggestedTemplate); }
  function submit() {
    const value = intent.trim();
    if (!value || working) return;
    setWorking(true);
    window.setTimeout(() => { onSubmitIntent(value); setWorking(false); }, 650);
  }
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
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><div className="text-[12px] text-[#8ea5d4]">基于你的描述 · {contentFormat} · 规则模拟</div><h2 className="mt-1 text-[18px] font-semibold">给你 3 个可继续打磨的切口</h2><p className="mt-1 text-[12px] text-[#95a0af]">输入：{submittedIntent}</p></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-[#8998a9]">匹配分仅用于演示</span></div>
      <div className="space-y-2.5">{suggestedTopics.map((topic) => <TopicCard key={topic.id} topic={topic} onAdopt={() => pick(topic)} onSkip={(reason) => onSkip(topic.id, reason)} />)}</div>
      {suggestedTopics.length === 0 && <p className="py-4 text-center text-[12px] text-[#9ca9b8]">这些切口都已跳过。改一下描述，再生成新的方向。</p>}
    </div>}
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-white/10 pb-3"><div><div className="mb-1 text-[11px] tracking-[0.16em] text-[#8290a4]">TODAY'S INSPIRATION</div><h2 className="text-[20px] font-semibold">今日灵感 <span className="ml-1 text-[12px] font-normal text-[#8693a5]">{sorted.length} 条演示候选</span></h2></div><span className="text-[12px] text-[#8693a5]">按模拟分数排序 · 采用后可选择模板</span></div>
    <div className="space-y-2.5">{sorted.map((topic) => <TopicCard key={topic.id} topic={topic} onAdopt={() => pick(topic)} onSkip={(reason) => onSkip(topic.id, reason)} />)}</div>
    {sorted.length === 0 && <div className="rounded-[14px] border border-white/10 p-8 text-center text-[#97a2b0]">今日演示候选已全部跳过，试试输入自己的创作想法。</div>}
    {picking && <TemplatePicker topic={picking} selected={selectedTemplate} onSelect={setSelectedTemplate} onClose={() => setPicking(null)} onConfirm={() => { onAdopt(picking, selectedTemplate); setPicking(null); }} />}
  </section>;
}
