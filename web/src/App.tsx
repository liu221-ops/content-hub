import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { hotWordSeeds, workShowcase } from './data/mock';
import type { AppState, DecisionStatus, HotWord, ScriptProject, TopicCluster, WorkCard } from './data/entities';
import { ideasFromIntent } from './lib/intent';
import type { ContentFormat } from './lib/intent';
import { buildCandidate, candidateToTopic, ideaCandidate, sortCandidates } from './lib/score';
import type { Candidate } from './lib/score';
import { generateDraft } from './lib/generate';
import { newId } from './lib/storage';
import { defaultState, loadState, saveState } from './lib/store';
import { applyTheme, readTheme, resolveTheme, saveTheme } from './lib/theme';
import type { AccentKey, ThemeMode } from './lib/theme';
import { Calendar } from './pages/Calendar';
import { Drafts } from './pages/Drafts';
import { Editor } from './pages/Editor';
import { Settings } from './pages/Settings';
import type { SettingsTab } from './pages/Settings';
import { Studio } from './pages/Studio';
import { Today } from './pages/Today';
import { Works } from './pages/Works';
import { Analysis } from './pages/Analysis';
import { MethodLibrary } from './pages/MethodLibrary';
import { Generator } from './pages/Generator';
import { Collection } from './pages/Collection';
import type { WorksTab } from './pages/Works';
import type { Layer, Motif, Page, Template, TemplateId, Topic } from './types';

const contentFormats: ContentFormat[] = ['口播视频', '图文'];

const searchSuggestions = Array.from(new Set([
  ...hotWordSeeds.slice(0, 4).map((item) => `${item.word} 实测怎么做`),
  '一周 AI 大事盘点',
  'AI 会议纪要工具实测',
]));

export default function App() {
  const [state, setState] = useState<AppState>(defaultState);
  const [ready, setReady] = useState(false);
  const [backend, setBackend] = useState<'file' | 'local'>('local');
  const [page, setPage] = useState<Page>('today');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account');
  const [worksTab, setWorksTab] = useState<WorksTab>('cards');
  const [worksFocus, setWorksFocus] = useState<{ workId: string; query: string; category: string } | null>(null);
  const [intent, setIntent] = useState('');
  const [submittedIntent, setSubmittedIntent] = useState('');
  const [contentFormat, setContentFormat] = useState<ContentFormat>('口播视频');
  const initialTheme = useMemo(() => readTheme(), []);
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialTheme.mode);
  const [accent, setAccent] = useState<AccentKey>(initialTheme.accent);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => resolveTheme(initialTheme.mode));
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    applyTheme(themeMode, accent);
    saveTheme(themeMode, accent);
    setResolvedTheme(resolveTheme(themeMode));
    if (themeMode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => { applyTheme('system', accent); setResolvedTheme(media.matches ? 'dark' : 'light'); };
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, [themeMode, accent]);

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

  const allCandidates = useMemo(
    () => sortCandidates(state.clusters.map((cluster) => buildCandidate(cluster, context))),
    [state.clusters, context],
  );
  const activeCandidates = allCandidates.filter((candidate) => !decided.has(candidate.clusterId));
  const candidates = allCandidates.filter((candidate) => !candidate.blocked);
  const blockedCandidates = activeCandidates.filter((candidate) => Boolean(candidate.blocked));

  const ideaCandidates = useMemo(() => {
    if (!submittedIntent) return [];
    return ideasFromIntent(submittedIntent, contentFormat)
      .map((idea) => ideaCandidate(idea, context))
      .filter((candidate) => !decided.has(candidate.clusterId));
  }, [submittedIntent, contentFormat, context, decided]);

  const activeProject = state.projects.find((project) => project.id === state.activeProjectId) ?? null;
  const activeTemplate = state.templates.find((item) => item.id === activeProject?.templateId) ?? null;
  const scheduledCount = state.projects.filter((project) => project.scheduledDate).length;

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

  function createProject(topic: Topic, templateId: TemplateId, sourceWorkId?: string) {
    // 重复采用同一选题 + 模板时，直接打开原项目，避免生成重复草稿
    const existing = state.projects.find((project) => project.topic.id === topic.id && project.templateId === templateId);
    if (existing) {
      openProject(existing);
      return;
    }
    const id = newId();
    const now = new Date().toISOString();
    const template = state.templates.find((item) => item.id === templateId) ?? state.templates[0];
    const draft = generateDraft(topic, template, state.profile);
    const project: ScriptProject = {
      id,
      topic,
      templateId,
      sourceWorkId,
      draft,
      initialDraft: { ...draft, titles: [...draft.titles], blocks: { ...draft.blocks }, shots: draft.shots?.map((shot) => ({ ...shot })) },
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    setState((previous) => ({ ...previous, projects: [project, ...previous.projects], activeProjectId: id }));
    setPage('editor');
  }

  function adopt(candidate: Candidate, templateId: TemplateId) {
    recordDecision(candidate, 'shoot', '已采用');
    createProject(candidateToTopic(candidate), templateId);
  }

  function adoptWork(work: WorkCard, templateId: TemplateId) {
    const topic: Topic = {
      id: `work-${work.id}`,
      title: `用「${work.hookType}」重做：${work.title}`,
      score: workShowcase[work.id]?.heat ?? work.transferability * 20,
      reason: work.summary,
      motif: work.motif as Motif,
      layer: work.layer as Layer,
      sources: [{ title: work.title, url: work.url, platform: '抖音' }],
      estMinutes: work.zeroShot ? 30 : 60,
      suggestedTemplate: work.templateId ?? templateId,
      sponsoredRisk: work.sponsored !== 'no',
    };
    createProject(topic, templateId, work.id);
  }

  function updateProject(next: ScriptProject) {
    setState((previous) => ({ ...previous, projects: previous.projects.map((project) => project.id === next.id ? next : project) }));
  }

  function saveTemplate(next: Template) {
    setState((previous) => ({
      ...previous,
      templates: previous.templates.some((item) => item.id === next.id)
        ? previous.templates.map((item) => item.id === next.id ? next : item)
        : [...previous.templates, next],
    }));
  }

  function openWorkInLibrary(work: WorkCard) {
    setWorksFocus({ workId: work.id, query: work.title, category: work.motif });
    setWorksTab('cards');
    setPage('works');
  }

  function openProject(project: ScriptProject) {
    setState((previous) => ({ ...previous, activeProjectId: project.id }));
    setPage('editor');
  }

  // 热词没有已发布样本时，先建一个空话题，后续再把素材/作品关联进来
  function createHotWordTopic(word: HotWord) {
    const title = `#${word.word} · 等待已发布样本`;
    setWorksTab('topics');
    setPage('works');
    if (state.clusters.some((cluster) => cluster.title === title)) return;
    const cluster: TopicCluster = {
      id: newId(),
      title,
      materialIds: [],
      note: `由热词「${word.word}」创建（${word.sourceType} · ${word.platform} · 观察于 ${word.observedAt}）。暂无已发布样本，先建话题，后续关联作品：${word.basis}`,
      createdAt: new Date().toISOString(),
    };
    setState((previous) => ({ ...previous, clusters: [cluster, ...previous.clusters] }));
  }

  function submitIntent(value?: string) {
    const text = (value ?? intent).trim();
    if (!text) return;
    setIntent(text);
    setSubmittedIntent(text);
    setSearchOpen(false);
    setPage('today');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center bg-[#10141b] text-[13px] text-[#8e9aab]">正在读取本地数据…</div>;
  }

  const darkMode = resolvedTheme === 'dark';
  const headerDark = page === 'today' && darkMode;
  const navClass = (active: boolean) => `shrink-0 rounded-md px-2.5 py-1.5 text-[12.5px] transition ${active ? (headerDark ? 'bg-white/10 font-medium text-white' : 'bg-brand/10 font-medium text-brand') : headerDark ? 'text-white/60 hover:bg-white/10 hover:text-white' : 'text-muted hover:bg-[#f2f4f7] hover:text-ink'}`;
  const taskClass = (active: boolean) => `inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[12.5px] ${active ? 'font-medium text-brand' : headerDark ? 'text-white/60 hover:bg-white/10 hover:text-white' : 'text-muted hover:bg-[#f2f4f7] hover:text-ink'}`;

  return (
    <div className={`min-h-screen ${headerDark ? 'bg-[#10141b]' : 'bg-[#f7f8fa]'}`}>
      <header className={`sticky top-0 z-40 border-b ${headerDark ? (scrolled ? 'border-transparent bg-[#10141b]/95' : 'border-transparent bg-gradient-to-b from-[#10141b]/95 via-[#10141b]/70 to-transparent') : 'border-line bg-white/95'}`}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-4 py-2 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,460px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(320px,520px)_minmax(0,1fr)] xl:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" onClick={() => setPage('today')} className="flex shrink-0 items-center gap-2" aria-label="回到创作首页">
              <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-brand text-[16px] font-bold text-white">✦</span>
              <span className={`hidden text-[15px] font-semibold tracking-wide sm:block ${headerDark ? 'text-white' : 'text-ink'}`}>内容中台</span>
            </button>

            <nav aria-label="主导航" className="flex shrink-0 items-center gap-0.5 overflow-x-auto py-0.5">
              <button type="button" className={navClass(page === 'today')} onClick={() => setPage('today')}>创作首页</button>
              <button type="button" className={navClass(page === 'works')} onClick={() => { setWorksTab('cards'); setPage('works'); }}>内容资产</button>
              <button type="button" className={navClass(page === 'analysis')} onClick={() => setPage('analysis')}>视频拆解</button>
              <button type="button" className={navClass(page === 'methods')} onClick={() => setPage('methods')}>方法库</button>
              <button type="button" className={navClass(page === 'generate')} onClick={() => setPage('generate')}>按方法生成</button>
              <button type="button" className={navClass(page === 'collection')} onClick={() => setPage('collection')}>抓取管理</button>
              <button type="button" className={navClass(page === 'settings' && (settingsTab === 'preferences' || settingsTab === 'templates'))} onClick={() => { setSettingsTab('preferences'); setPage('settings'); }}>创作配置</button>
            </nav>
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); submitIntent(); }}
            className="order-last flex w-full min-w-0 items-center gap-1.5 lg:order-none lg:w-full"
          >
            <div className={`hidden shrink-0 items-center rounded-full border p-0.5 text-[11px] lg:flex ${headerDark ? 'border-white/10 bg-white/5' : 'border-line bg-white'}`}>
              {contentFormats.map((format) => (
                <button key={format} type="button" onClick={() => setContentFormat(format)} className={`rounded-full px-2 py-1 ${contentFormat === format ? (headerDark ? 'bg-white/15 font-medium text-white' : 'bg-brand/10 font-medium text-brand') : headerDark ? 'text-white/55 hover:text-white' : 'text-muted hover:text-ink'}`}>{format}</button>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-muted" aria-hidden="true">⌕</span>
              <input
                value={intent}
                onChange={(event) => setIntent(event.target.value)}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 140)}
                onKeyDown={(event) => { if (event.key === 'Escape') setSearchOpen(false); }}
                className={`h-9 w-full rounded-full border pl-8 pr-3 text-[12.5px] outline-none transition ${headerDark ? 'border-white/10 bg-white/5 text-white placeholder:text-white/35 focus:border-white/25 focus:bg-white/10 focus:ring-2 focus:ring-white/10' : 'border-line bg-[#f7f8fa] text-ink focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15'}`}
                placeholder="一句话说清你想做什么，例如：AI 会议纪要工具实测"
                aria-label="一句话创作入口"
              />
              {searchOpen && (
                <div className={`absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border p-1.5 shadow-lg ${headerDark ? 'border-white/10 bg-[#171d26] text-white' : 'border-line bg-white text-ink'}`}>
                  <div className={`px-2 py-1 text-[10px] ${headerDark ? 'text-white/45' : 'text-muted'}`}>猜你想搜</div>
                  {searchSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => submitIntent(suggestion)}
                      className={`block w-full truncate rounded-lg px-2 py-1.5 text-left text-[12px] transition ${headerDark ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-ink hover:bg-[#f2f4f7]'}`}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="submit" className="btn-primary h-9 shrink-0 rounded-full px-3.5 text-[12px]">生成选题</button>
          </form>

          <div className={`flex shrink-0 items-center justify-end gap-0.5 lg:pl-3 xl:pl-6`}>
            <span className="hidden w-6 shrink-0 xl:block" aria-hidden="true" />
            <span
              title={backend === 'file' ? '更改已自动保存到本地文件' : '本地服务未连接，数据暂存浏览器'}
              aria-label={backend === 'file' ? '数据已自动保存' : '数据暂存浏览器'}
              className={`hidden h-2 w-2 shrink-0 rounded-full xl:inline-block ${backend === 'file' ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            <button type="button" title="我的草稿" className={taskClass(page === 'drafts' || page === 'editor')} onClick={() => setPage('drafts')}>
              <span>▤</span><span className="hidden 2xl:inline">我的草稿</span><span className={`rounded-full px-1.5 text-[10px] ${headerDark ? 'bg-white/10 text-white/70' : 'bg-brand/10 text-brand'}`}>{state.projects.length}</span>
            </button>
            <button type="button" title="拍摄日历" className={taskClass(page === 'calendar')} onClick={() => setPage('calendar')}>
              <span>▣</span><span className="hidden 2xl:inline">拍摄日历</span><span className={`rounded-full px-1.5 text-[10px] ${headerDark ? 'bg-white/10 text-white/60' : 'bg-[#f2f4f7] text-muted'}`}>{scheduledCount}</span>
            </button>
            <button type="button" title="设置" className={taskClass(page === 'settings' && settingsTab !== 'preferences' && settingsTab !== 'templates')} onClick={() => { setSettingsTab('account'); setPage('settings'); }}>
              <span>⚙</span><span className="hidden 2xl:inline">设置</span>
            </button>
            <button
              type="button"
              onClick={() => setPage('studio')}
              className={`ml-1 inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium text-white shadow-sm transition hover:brightness-105 ${page === 'studio' ? 'ring-2 ring-brand/30' : ''}`}
              style={{ backgroundImage: 'linear-gradient(90deg, rgb(var(--brand)), rgb(var(--brand-soft)))' }}
              title="打开创作中台画布"
            >
              <span className="text-[15px]">✦</span><span className="hidden sm:inline">创作中台</span>
            </button>
          </div>
        </div>
      </header>

      <main className={`min-h-[calc(100vh-58px)] px-4 pb-12 ${page === 'today' ? 'pt-0' : 'pt-6'} sm:px-6 xl:px-8 ${page === 'today' ? (darkMode ? 'bg-[#10141b] text-white' : 'bg-[#f7f8fa] text-ink') : 'bg-[#f7f8fa] text-ink'}`}>
        {page === 'today' && (
          <Today
            candidates={candidates}
            blockedCandidates={blockedCandidates}
            clusterCount={state.clusters.length}
            ideaCandidates={ideaCandidates}
            decisions={state.decisions}
            works={state.workCards}
            templates={state.templates}
            submittedIntent={submittedIntent}
            contentFormat={contentFormat}
            onIntentChange={setIntent}
            onAdopt={adopt}
            onAdoptWork={adoptWork}
            onOpenWork={openWorkInLibrary}
            onDecision={recordDecision}
            onRestore={(id) => setState((previous) => ({ ...previous, decisions: previous.decisions.filter((item) => item.id !== id) }))}
            onGoTopics={() => { setWorksTab('topics'); setPage('works'); }}
            onCreateHotWordTopic={createHotWordTopic}
            light={!darkMode}
          />
        )}
        {page === 'works' && (
          <Works
            tab={worksTab}
            onTabChange={setWorksTab}
            focus={worksFocus}
            cards={state.workCards}
            materials={state.materials}
            clusters={state.clusters}
            templates={state.templates}
            onCardsChange={(next) => setState((previous) => ({ ...previous, workCards: next }))}
            onMaterialsChange={(next) => setState((previous) => ({ ...previous, materials: next }))}
            onClustersChange={(next) => setState((previous) => ({ ...previous, clusters: next }))}
            onAdopt={adoptWork}
          />
        )}
        {page === 'drafts' && <Drafts projects={state.projects} templates={state.templates} onOpen={openProject} />}
        {page === 'editor' && activeProject && activeTemplate && (
          <Editor key={activeProject.id} project={activeProject} template={activeTemplate} profile={state.profile} onChange={updateProject} onBack={() => setPage('drafts')} />
        )}
        {page === 'calendar' && <Calendar projects={state.projects} templates={state.templates} weekPlans={state.weekPlans ?? {}} onOpen={openProject} onChange={updateProject} onWeekPlanChange={(weekKey, value) => setState((previous) => ({ ...previous, weekPlans: { ...(previous.weekPlans ?? {}), [weekKey]: value } }))} />}
        {page === 'analysis' && <Analysis onCreateTemplate={saveTemplate} />}
        {page === 'methods' && <MethodLibrary />}
        {page === 'generate' && <Generator />}
        {page === 'collection' && <Collection />}
        {page === 'settings' && <Settings tab={settingsTab} onTabChange={setSettingsTab} account={state.account} profile={state.profile} templates={state.templates} projects={state.projects} themeMode={themeMode} accent={accent} onAccountChange={(account) => setState((previous) => ({ ...previous, account }))} onThemeModeChange={setThemeMode} onAccentChange={setAccent} onChange={(value) => setState((previous) => ({ ...previous, profile: value }))} onTemplateSave={saveTemplate} />}
        {page === 'studio' && (
          <Studio
            projects={state.projects}
            clusters={state.clusters}
            templates={state.templates}
            activeProjectId={state.activeProjectId}
            canvasPositions={state.canvasPositions ?? {}}
            canvasEdges={state.canvasEdges ?? []}
            onCanvasLayout={(patch) => setState((previous) => ({
              ...previous,
              canvasPositions: patch.positions ?? previous.canvasPositions ?? {},
              canvasEdges: patch.edges ?? previous.canvasEdges ?? [],
            }))}
            onOpenProject={openProject}
            onOpenTopics={() => { setWorksTab('topics'); setPage('works'); }}
            onGoCreate={() => setPage('today')}
          />
        )}
      </main>
    </div>
  );
}
