import { useState } from 'react';
import { ipProfile, templates, topics } from './data/mock';
import { ideasFromIntent } from './lib/intent';
import type { ContentFormat } from './lib/intent';
import { Today } from './pages/Today';
import { Editor } from './pages/Editor';
import { Settings } from './pages/Settings';
import { Works } from './pages/Works';
import type { Page, TemplateId, Topic } from './types';

export default function App() {
  const [page, setPage] = useState<Page>('today');
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateId | null>(null);
  const [skipped, setSkipped] = useState<Record<string, string>>({});
  const [profile, setProfile] = useState({ ...ipProfile, banned: [...ipProfile.banned] });
  const [intent, setIntent] = useState('');
  const [submittedIntent, setSubmittedIntent] = useState('');
  const [contentFormat, setContentFormat] = useState<ContentFormat>('口播视频');

  function adopt(topic: Topic, templateId: TemplateId) {
    setSelectedTopic(topic);
    setSelectedTemplateId(templateId);
    setPage('editor');
  }

  const template = templates.find((item) => item.id === selectedTemplateId) ?? null;
  const suggestedTopics = submittedIntent ? ideasFromIntent(submittedIntent, contentFormat).filter((topic) => !skipped[topic.id]) : [];

  return (
    <div className="min-h-screen bg-[#10141b] md:flex">
      <aside className="flex shrink-0 flex-col border-b border-white/10 bg-[#15191f] text-white md:min-h-screen md:w-[218px] md:border-b-0 md:border-r">
        <div className="flex items-center gap-3 px-5 py-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#5d7fff] text-[17px] font-bold">✦</span>
          <div><div className="text-[16px] font-semibold tracking-wide">内容中台</div><div className="text-[11px] text-white/40">创作者工作台 · DEMO</div></div>
        </div>
        <nav aria-label="主导航" className="flex flex-wrap gap-1 px-3 pb-3 text-[13px] md:flex-col">
          <button className={`side-nav ${page === 'today' ? 'side-active' : ''}`} onClick={() => setPage('today')}><span className="side-icon">✧</span>创作</button>
          <button className={`side-nav ${page === 'works' ? 'side-active' : ''}`} onClick={() => setPage('works')}><span className="side-icon">▦</span>作品卡</button>
          <button className={`side-nav ${page === 'editor' ? 'side-active' : ''}`} onClick={() => selectedTopic && setPage('editor')} disabled={!selectedTopic} title={!selectedTopic ? '请先采用一条选题' : undefined}><span className="side-icon">▤</span>我的草稿</button>
          <button className={`side-nav ${page === 'settings' ? 'side-active' : ''}`} onClick={() => setPage('settings')}><span className="side-icon">⚙</span>账号设置</button>
        </nav>
        <div className="mt-auto hidden border-t border-white/10 px-5 py-5 text-[11px] leading-5 text-white/40 md:block">从一个念头开始<br />把选题变成可修改的初稿</div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className={`flex items-center justify-between border-b px-6 py-3 text-[12px] sm:px-10 ${page === 'today' ? 'border-white/10 text-white/55' : 'border-line bg-white text-muted'}`}>
          <span>工作空间 <span className="mx-2 opacity-40">/</span> {page === 'today' ? '创作' : page === 'works' ? '作品卡' : page === 'editor' ? '我的草稿' : '账号设置'}</span>
          <span className={`rounded-full border px-2.5 py-1 text-[11px] ${page === 'today' ? 'border-white/10 bg-white/5 text-white/60' : 'border-line bg-[#fafafa]'}`}>本地演示 · 无真实 AI 调用</span>
        </header>
      <main className={`min-h-[calc(100vh-50px)] px-5 pb-12 pt-7 sm:px-10 ${page === 'today' ? 'bg-[#10141b] text-white' : 'bg-[#f7f8fa] text-ink'}`}>
        {page === 'today' && (
          <Today
            topics={topics.filter((topic) => !skipped[topic.id])}
            suggestedTopics={suggestedTopics}
            intent={intent}
            submittedIntent={submittedIntent}
            contentFormat={contentFormat}
            onFormatChange={setContentFormat}
            onIntentChange={setIntent}
            onSubmitIntent={(value) => { setSubmittedIntent(value); setSkipped({}); }}
            onAdopt={adopt}
            onSkip={(id, reason) => setSkipped((previous) => ({ ...previous, [id]: reason }))}
          />
        )}
        {page === 'works' && <Works />}
        {page === 'editor' && selectedTopic && template && (
          <Editor key={`${selectedTopic.id}:${template.id}`} topic={selectedTopic} template={template} onBack={() => setPage('today')} />
        )}
        {page === 'settings' && <Settings profile={profile} onChange={setProfile} />}
        <div className={`mx-auto mt-12 max-w-6xl border-t pt-3 text-[11px] ${page === 'today' ? 'border-white/10 text-white/35' : 'border-line text-muted'}`}>演示原型 · 推荐、分数、来源及文案为本地模拟数据 · 发布前核查事实与来源</div>
      </main>
      </div>
    </div>
  );
}
