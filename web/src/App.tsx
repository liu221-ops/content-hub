import { useEffect, useMemo, useState } from 'react';
import { templates } from './data/mock';
import type { AppState, DecisionStatus } from './data/entities';
import { ideasFromIntent } from './lib/intent';
import type { ContentFormat } from './lib/intent';
import { buildCandidate, candidateToTopic, ideaCandidate, sortCandidates } from './lib/score';
import type { Candidate } from './lib/score';
import { newId } from './lib/storage';
import { defaultState, loadState, saveState } from './lib/store';
import { Editor } from './pages/Editor';
import { Settings } from './pages/Settings';
import { Today } from './pages/Today';
import { Works } from './pages/Works';
import type { WorksTab } from './pages/Works';
import type { Page, TemplateId, Topic } from './types';

export default function App() {
  const [state, setState] = useState<AppState>(defaultState);
  const [ready, setReady] = useState(false);
  const [backend, setBackend] = useState<'file' | 'local'>('local');
  const [page, setPage] = useState<Page>('today');
  const [worksTab, setWorksTab] = useState<WorksTab>('cards');
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateId | null>(null);
  const [intent, setIntent] = useState('');
  const [submittedIntent, setSubmittedIntent] = useState('');
  const [contentFormat, setContentFormat] = useState<ContentFormat>('口播视频');

  useEffect(() => {
    let alive = true;
    loadState().then((result) => {
      if (!alive) return;
      setState(result.state);
      setBackend(result.backend ? 'file' : 'local');
      setReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      void saveState(state).then((ok) => setBackend(ok ? 'file' : 'local'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state, ready]);

  const context = useMemo(
    () => ({ materials: state.materials, workCards: state.workCards, profile: state.profile }),
    [state.materials, state.workCards, state.profile],
  );
  const decided = useMemo(() => new Set(state.decisions.map((decision) => decision.clusterId)), [state.decisions]);

  const activeCandidates = useMemo(
    () => sortCandidates(state.clusters.map((cluster) => buildCandidate(cluster, context))).filter((candidate) => !decided.has(candidate.clusterId)),
    [state.clusters, context, decided],
  );
  const candidates = activeCandidates.filter((candidate) => !candidate.blocked);
  const blockedCandidates = activeCandidates.filter((candidate) => Boolean(candidate.blocked));

  const ideaCandidates = useMemo(() => {
    if (!submittedIntent) return [];
    return ideasFromIntent(submittedIntent, contentFormat)
      .map((idea) => ideaCandidate(idea, context))
      .filter((candidate) => !decided.has(candidate.clusterId));
  }, [submittedIntent, contentFormat, context, decided]);

  function recordDecision(candidate: Candidate, status: DecisionStatus, reason: string) {
    const decision = {
      id: newId(),
      clusterId: candidate.clusterId,
      title: candidate.title,
      status,
      reason,
      at: new Date().toISOString(),
    };
    setState((previous) => ({
      ...previous,
      decisions: [decision, ...previous.decisions.filter((item) => item.clusterId !== candidate.clusterId)],
    }));
  }

  function adopt(candidate: Candidate, templateId: TemplateId) {
    recordDecision(candidate, 'shoot', '已采用');
    setSelectedTopic(candidateToTopic(candidate));
    setSelectedTemplateId(templateId);
    setPage('editor');
  }

  const template = templates.find((item) => item.id === selectedTemplateId) ?? null;

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center bg-[#10141b] text-[13px] text-[#8e9aab]">正在读取本地数据…</div>;
  }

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
        <header className={`flex flex-wrap items-center justify-between gap-2 border-b px-6 py-3 text-[12px] sm:px-10 ${page === 'today' ? 'border-white/10 text-white/55' : 'border-line bg-white text-muted'}`}>
          <span>工作空间 <span className="mx-2 opacity-40">/</span> {page === 'today' ? '创作' : page === 'works' ? '作品卡' : page === 'editor' ? '我的草稿' : '账号设置'}</span>
          <span className={`rounded-full border px-2.5 py-1 text-[11px] ${backend === 'file' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : page === 'today' ? 'border-white/10 bg-white/5 text-white/60' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
            {backend === 'file' ? '数据已写入 server/data.json' : '本地服务未连接 · 数据暂存浏览器'}
          </span>
        </header>
        <main className={`min-h-[calc(100vh-50px)] px-5 pb-12 pt-7 sm:px-10 ${page === 'today' ? 'bg-[#10141b] text-white' : 'bg-[#f7f8fa] text-ink'}`}>
          {page === 'today' && (
            <Today
              candidates={candidates}
              blockedCandidates={blockedCandidates}
              clusterCount={state.clusters.length}
              ideaCandidates={ideaCandidates}
              decisions={state.decisions}
              intent={intent}
              submittedIntent={submittedIntent}
              contentFormat={contentFormat}
              onFormatChange={setContentFormat}
              onIntentChange={setIntent}
              onSubmitIntent={(value) => { setSubmittedIntent(value); }}
              onAdopt={adopt}
              onDecision={recordDecision}
              onRestore={(id) => setState((previous) => ({ ...previous, decisions: previous.decisions.filter((item) => item.id !== id) }))}
              onGoTopics={() => { setWorksTab('topics'); setPage('works'); }}
            />
          )}
          {page === 'works' && (
            <Works
              tab={worksTab}
              onTabChange={setWorksTab}
              cards={state.workCards}
              materials={state.materials}
              clusters={state.clusters}
              onCardsChange={(next) => setState((previous) => ({ ...previous, workCards: next }))}
              onMaterialsChange={(next) => setState((previous) => ({ ...previous, materials: next }))}
              onClustersChange={(next) => setState((previous) => ({ ...previous, clusters: next }))}
            />
          )}
          {page === 'editor' && selectedTopic && template && (
            <Editor key={`${selectedTopic.id}:${template.id}`} topic={selectedTopic} template={template} profile={state.profile} onBack={() => setPage('today')} />
          )}
          {page === 'settings' && <Settings profile={state.profile} onChange={(value) => setState((previous) => ({ ...previous, profile: value }))} />}
          <div className={`mx-auto mt-12 max-w-6xl border-t pt-3 text-[11px] ${page === 'today' ? 'border-white/10 text-white/35' : 'border-line text-muted'}`}>演示原型 · 推荐分数由已入库素材与账号设置计算 · 发布前核查事实与来源</div>
        </main>
      </div>
    </div>
  );
}
