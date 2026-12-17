import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { AppState, LocalTrashEntry, Material, ScriptSchedule, TopicCluster } from './data/entities';
import { defaultState, loadState, saveState } from './lib/store';
import { applyTheme, readTheme, resolveTheme, saveTheme } from './lib/theme';
import type { AccentKey, ThemeMode } from './lib/theme';
import { Calendar } from './pages/Calendar';
import { ScriptLibrary } from './pages/ScriptLibrary';
import { Home } from './pages/Home';
import { Settings } from './pages/Settings';
import type { SettingsTab } from './pages/Settings';
import { Studio } from './pages/Studio';
import { Works } from './pages/Works';
import { Analysis } from './pages/Analysis';
import { MethodWorkbench } from './pages/MethodWorkbench';
import type { MethodTab } from './pages/MethodWorkbench';
import { Collection } from './pages/Collection';
import { Trash } from './pages/Trash';
import type { WorksTab } from './pages/Works';

import type { Page } from './types';

const NAV_COLLAPSE_KEY = 'contenthub.nav.collapsed';

export default function App() {
  const [state, setState] = useState<AppState>(defaultState);
  const [ready, setReady] = useState(false);
  const [backend, setBackend] = useState<'file' | 'local'>('local');
  const [page, setPage] = useState<Page>('today');
  const [pendingTopic, setPendingTopic] = useState<string | undefined>(undefined);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account');
  const [worksTab, setWorksTab] = useState<WorksTab>('cards');
  const [analysisItemId, setAnalysisItemId] = useState<number | null>(null);
  const [analysisQuery, setAnalysisQuery] = useState<{ q: string; at: number } | null>(null);
  const [methodTab, setMethodTab] = useState<MethodTab>('cards');
  const [scriptId, setScriptId] = useState<string | null>(null);
  const [navCollapsed, setNavCollapsed] = useState(() => window.localStorage.getItem(NAV_COLLAPSE_KEY) === '1');
  const initialTheme = useMemo(() => readTheme(), []);
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialTheme.mode);
  const [accent, setAccent] = useState<AccentKey>(initialTheme.accent);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => resolveTheme(initialTheme.mode));

  useEffect(() => {
    window.localStorage.setItem(NAV_COLLAPSE_KEY, navCollapsed ? '1' : '0');
  }, [navCollapsed]);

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






  const scheduledCount = Object.keys(state.schedules ?? {}).length;








  /** 删除素材：移入回收站而不是直接丢弃 */
  function removeMaterials(next: Material[]) {
    setState((previous) => {
      const removed = previous.materials.filter((item) => !next.some((kept) => kept.id === item.id));
      if (!removed.length) return { ...previous, materials: next };
      const now = new Date().toISOString();
      const entries: LocalTrashEntry[] = removed.map((item) => ({ kind: 'material', id: item.id, deletedAt: now, name: item.title || item.url, data: item }));
      return { ...previous, materials: next, trash: [...entries, ...previous.trash] };
    });
  }

  /** 删除话题：移入回收站，素材本身不动 */
  function removeClusters(next: TopicCluster[]) {
    setState((previous) => {
      const removed = previous.clusters.filter((item) => !next.some((kept) => kept.id === item.id));
      if (!removed.length) return { ...previous, clusters: next };
      const now = new Date().toISOString();
      const entries: LocalTrashEntry[] = removed.map((item) => ({ kind: 'cluster', id: item.id, deletedAt: now, name: item.title, data: item }));
      return { ...previous, clusters: next, trash: [...entries, ...previous.trash] };
    });
  }

  function restoreLocalTrash(entry: LocalTrashEntry) {
    setState((previous) => {
      const trash = previous.trash.filter((item) => !(item.kind === entry.kind && item.id === entry.id));
      if (entry.kind === 'material') {
        if (previous.materials.some((item) => item.id === entry.id)) return { ...previous, trash };
        return { ...previous, materials: [entry.data, ...previous.materials], trash };
      }
      if (previous.clusters.some((item) => item.id === entry.id)) return { ...previous, trash };
      return { ...previous, clusters: [entry.data, ...previous.clusters], trash };
    });
  }

  function purgeLocalTrash(entry: LocalTrashEntry) {
    setState((previous) => ({ ...previous, trash: previous.trash.filter((item) => !(item.kind === entry.kind && item.id === entry.id)) }));
  }

  function clearLocalTrash() {
    setState((previous) => ({ ...previous, trash: [] }));
  }


  function openMethods(tab: MethodTab = 'cards') {
    setMethodTab(tab);
    setPage('methods');
  }

  function openItem(id: number) {
    setAnalysisItemId(id);
    setPage('analysis');
  }

  /** 拍摄日历：给真实脚本排期 / 改状态 / 取消 */
  function updateSchedule(id: string, patch: ScriptSchedule | null) {
    setState((previous) => {
      const schedules = { ...(previous.schedules ?? {}) };
      if (patch) schedules[id] = patch;
      else delete schedules[id];
      return { ...previous, schedules };
    });
  }

  function openScript(id: string) {
    setScriptId(id);
    setPage('drafts');
  }

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center bg-[#10141b] text-[13px] text-[#8e9aab]">正在读取本地数据…</div>;
  }

  const darkMode = resolvedTheme === 'dark';
  const pageDark = page === 'today' && darkMode;
  const navClass = (active: boolean) => `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition ${active ? (pageDark ? 'bg-white/10 font-medium text-white' : 'bg-brand/10 font-medium text-brand') : pageDark ? 'text-white/60 hover:bg-white/10 hover:text-white' : 'text-muted hover:bg-[#f2f4f7] hover:text-ink'}`;
  const navLabelClass = navCollapsed ? 'hidden' : 'hidden lg:inline';
  type NavEntry = { key: string; icon: string; label: string; go: () => void; active: boolean; badge?: number };
  const mainNav: NavEntry[] = [
    { key: 'today', icon: '⌂', label: '创作首页', go: () => setPage('today'), active: page === 'today' },
    { key: 'works', icon: '▤', label: '内容资产', go: () => { setWorksTab('cards'); setPage('works'); }, active: page === 'works' },
    { key: 'analysis', icon: '◎', label: '视频拆解', go: () => { setAnalysisItemId(null); setAnalysisQuery(null); setPage('analysis'); }, active: page === 'analysis' },
    { key: 'methods', icon: '✎', label: '方法工作台', go: () => openMethods(methodTab), active: page === 'methods' },
    { key: 'collection', icon: '⤓', label: '抓取管理', go: () => setPage('collection'), active: page === 'collection' },
  ];
  const toolNav: NavEntry[] = [
    { key: 'drafts', icon: '▦', label: '脚本库', go: () => { setScriptId(null); setPage('drafts'); }, active: page === 'drafts' || page === 'editor' },
    { key: 'calendar', icon: '▣', label: '拍摄日历', go: () => setPage('calendar'), active: page === 'calendar', badge: scheduledCount },
    { key: 'studio', icon: '✦', label: '创作画布', go: () => setPage('studio'), active: page === 'studio' },
    { key: 'settings', icon: '⚙', label: '设置', go: () => { setSettingsTab('account'); setPage('settings'); }, active: page === 'settings' },
  ];

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* 左侧纵向导航：可在「图标模式 / 完整」之间收起展开 */}
      <aside className={`sticky top-0 z-50 flex h-screen shrink-0 flex-col border-r ${navCollapsed ? 'w-[60px]' : 'w-[60px] lg:w-[204px]'} ${pageDark ? 'border-white/10 bg-[#0d1117]' : 'border-line bg-card'}`}>
        <div className="flex items-center px-2.5 py-3">
          <button type="button" onClick={() => setPage('today')} className="flex min-w-0 items-center gap-2" aria-label="回到创作首页">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-brand to-hot text-[16px] font-bold text-white shadow-[0_2px_8px_-2px_rgba(22,119,255,0.55)]">✦</span>
            <span className={`truncate text-[14px] font-semibold tracking-wide ${navLabelClass} ${pageDark ? 'text-white' : 'text-ink'}`}>内容中台</span>
          </button>
        </div>

        <nav aria-label="主导航" className="flex-1 space-y-0.5 overflow-y-auto px-2">
          {mainNav.map((item) => (
            <button key={item.key} type="button" title={item.label} onClick={item.go} className={navClass(item.active)}>
              <span className="w-4 shrink-0 text-center text-[14px]">{item.icon}</span>
              <span className={`truncate ${navLabelClass}`}>{item.label}</span>
            </button>
          ))}

          <div className={`my-2 border-t ${pageDark ? 'border-white/10' : 'border-line'}`} />

          {toolNav.map((item) => (
            <button key={item.key} type="button" title={item.label} onClick={item.go} className={navClass(item.active)}>
              <span className="w-4 shrink-0 text-center text-[14px]">{item.icon}</span>
              <span className={`truncate ${navLabelClass}`}>{item.label}</span>
              {item.badge ? (
                <span className={`ml-auto rounded-full px-1.5 text-[10px] ${navLabelClass} ${pageDark ? 'bg-white/10 text-white/60' : 'bg-hot/10 text-hot'}`}>{item.badge}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="space-y-1.5 px-2 pb-2">
          <button type="button" title="回收站" onClick={() => setPage('trash')} className={navClass(page === 'trash')}>
            <span className="w-4 shrink-0 text-center text-[14px]">♲</span>
            <span className={`truncate ${navLabelClass}`}>回收站</span>
          </button>

          <div className={`flex items-center gap-1 border-t pt-2 ${pageDark ? 'border-white/10' : 'border-line'}`}>
            <button
              type="button"
              onClick={() => setNavCollapsed((value) => !value)}
              title={navCollapsed ? '展开导航' : '收起导航'}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 text-[11.5px] ${pageDark ? 'text-white/45 hover:bg-white/10 hover:text-white' : 'text-muted hover:bg-[#f2f4f7] hover:text-ink'}`}
            >
              <span className="w-4 shrink-0 text-center text-[12px]">{navCollapsed ? '»' : '«'}</span>
              <span className={`truncate ${navLabelClass}`}>收起导航</span>
            </button>
            <span
              title={backend === 'file' ? '更改已自动保存到本地文件' : '本地服务未连接，数据暂存浏览器'}
              aria-label={backend === 'file' ? '数据已自动保存' : '数据暂存浏览器'}
              className={`h-2 w-2 shrink-0 rounded-full ${backend === 'file' ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
      <main className={`flex-1 px-4 pb-12 ${page === 'today' ? 'pt-0' : 'pt-6'} sm:px-6 xl:px-8 ${page === 'today' ? (darkMode ? 'bg-canvas text-white' : 'bg-canvas text-ink') : 'bg-canvas text-ink'}`}>
        {page === 'today' && (
          <Home
            onGoAnalysis={() => { setAnalysisItemId(null); setAnalysisQuery(null); setPage('analysis'); }}
            onGoGenerate={() => openMethods('generate')}
            onGoScripts={() => setPage('drafts')}
            onGoCollection={() => setPage('collection')}
            onOpenItem={openItem}
            onGenerateTopic={(topic) => { setPendingTopic(topic); openMethods('generate'); }}
            onFindSimilar={(query) => { setAnalysisItemId(null); setAnalysisQuery({ q: query, at: Date.now() }); setPage('analysis'); }}
            onGoSettings={() => { setSettingsTab('ai'); setPage('settings'); }}
          />
        )}
        {page === 'works' && (
          <Works
            tab={worksTab}
            onTabChange={setWorksTab}
            materials={state.materials}
            clusters={state.clusters}
            onMaterialsChange={removeMaterials}
            onClustersChange={removeClusters}
            onOpenItem={openItem}
            onWriteWith={(topic) => { setPendingTopic(topic); openMethods('generate'); }}
          />
        )}
        {page === 'drafts' && <ScriptLibrary initialId={scriptId} onGenerateAgain={(topic) => { setPendingTopic(topic); openMethods('generate'); }} />}
        {page === 'calendar' && <Calendar schedules={state.schedules ?? {}} onSchedule={updateSchedule} onOpenScript={openScript} weekPlans={state.weekPlans ?? {}} onWeekPlanChange={(weekKey, value) => setState((previous) => ({ ...previous, weekPlans: { ...(previous.weekPlans ?? {}), [weekKey]: value } }))} />}
        {page === 'trash' && <Trash trash={state.trash} onRestore={restoreLocalTrash} onPurge={purgeLocalTrash} onClearLocal={clearLocalTrash} />}
        {page === 'analysis' && <Analysis initialItemId={analysisItemId} initialQuery={analysisQuery} />}
        {page === 'methods' && <MethodWorkbench tab={methodTab} onTabChange={setMethodTab} initialTopic={pendingTopic} clusters={state.clusters} materials={state.materials} profile={state.profile} />}
        {page === 'collection' && <Collection />}
        {page === 'settings' && <Settings tab={settingsTab} onTabChange={setSettingsTab} account={state.account} profile={state.profile} themeMode={themeMode} accent={accent} onAccountChange={(account) => setState((previous) => ({ ...previous, account }))} onThemeModeChange={setThemeMode} onAccentChange={setAccent} onChange={(value) => setState((previous) => ({ ...previous, profile: value }))} />}
        {page === 'studio' && (
          <Studio
            schedules={state.schedules ?? {}}
            clusters={state.clusters}
            canvasPositions={state.canvasPositions ?? {}}
            canvasEdges={state.canvasEdges ?? []}
            onCanvasLayout={(patch) => setState((previous) => ({
              ...previous,
              canvasPositions: patch.positions ?? previous.canvasPositions ?? {},
              canvasEdges: patch.edges ?? previous.canvasEdges ?? [],
            }))}
            onOpenScript={openScript}
            onOpenTopics={() => { setWorksTab('topics'); setPage('works'); }}
            onOpenCalendar={() => setPage('calendar')}
            onGoCreate={() => setPage('today')}
          />
        )}
      </main>
      </div>
    </div>
  );
}
