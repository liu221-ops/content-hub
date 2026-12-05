// 工作区状态：优先读写本地 Node 服务（server/data.json），
// 服务没启动时降级到 localStorage，保证页面仍可用。
import { accountSeed, clusterSeeds, materialSeeds } from '../data/entities';
import type { AppState, WorkCard } from '../data/entities';
import type { Template } from '../types';
import { ipProfile, seedTemplates } from '../data/mock';
import { works as seedWorks } from '../data/works';
import { withDemoPlans } from '../data/demoPlans';

const LOCAL_KEY = 'content-hub:v1:app-state';

export const defaultState: AppState = {
  account: { ...accountSeed, platforms: [...accountSeed.platforms] },
  profile: {
    ...ipProfile,
    banned: [...ipProfile.banned],
    weights: { ...ipProfile.weights },
  },
  materials: materialSeeds.map((material) => ({ ...material, metrics: { ...material.metrics } })),
  workCards: seedWorks,
  templates: seedTemplates,
  clusters: clusterSeeds,
  decisions: [],
  projects: withDemoPlans([]),
  activeProjectId: null,
  weekPlans: {},
  canvasPositions: {},
  canvasEdges: [],
};

function readLocal(): AppState | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeLocal(state: AppState) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  } catch {
    // 忽略：写不进去就只依赖本地服务
  }
}

function mergeWorkCards(stored: WorkCard[]): WorkCard[] {
  const known = new Set(stored.map((card) => card.id));
  const missing = seedWorks.filter((card) => !known.has(card.id));
  return missing.length ? [...stored, ...missing] : stored;
}

function mergeTemplates(stored: Template[]): Template[] {
  const valid = stored.filter((template) => template?.id && template.name && Array.isArray(template.fields) && template.fields.length > 0);
  const seedById = new Map(seedTemplates.map((template) => [template.id, template]));
  // 旧存档里的内置模板没有骨架字段，补齐后再展示
  const merged = valid.map((template) => {
    const seed = seedById.get(template.id);
    return seed?.skeletons && !template.skeletons ? { ...template, skeletons: seed.skeletons } : template;
  });
  const known = new Set(merged.map((template) => template.id));
  const missing = seedTemplates.filter((template) => !known.has(template.id));
  return merged.length === 0 ? seedTemplates : [...merged, ...missing];
}

function normalize(input: unknown): AppState {
  const raw = (input ?? {}) as Partial<AppState>;
  const profile = (raw.profile ?? {}) as Partial<AppState['profile']>;
  const account = (raw.account ?? {}) as Partial<AppState['account']>;
  return {
    account: {
      ...defaultState.account,
      ...account,
      platforms: Array.isArray(account.platforms) ? account.platforms : [...defaultState.account.platforms],
    },
    profile: {
      ...defaultState.profile,
      ...profile,
      banned: Array.isArray(profile.banned) ? profile.banned : [...defaultState.profile.banned],
      weights: { ...defaultState.profile.weights, ...(profile.weights ?? {}) },
    },
    materials: Array.isArray(raw.materials) ? raw.materials : defaultState.materials,
    workCards: Array.isArray(raw.workCards) ? mergeWorkCards(raw.workCards) : defaultState.workCards,
    templates: Array.isArray(raw.templates) ? mergeTemplates(raw.templates) : defaultState.templates,
    clusters: Array.isArray(raw.clusters) ? raw.clusters : defaultState.clusters,
    decisions: Array.isArray(raw.decisions) ? raw.decisions : [],
    projects: withDemoPlans(Array.isArray(raw.projects) ? raw.projects : []),
    activeProjectId: typeof raw.activeProjectId === 'string' ? raw.activeProjectId : null,
    weekPlans: raw.weekPlans && typeof raw.weekPlans === 'object' ? raw.weekPlans : {},
    canvasPositions: raw.canvasPositions && typeof raw.canvasPositions === 'object' ? raw.canvasPositions : {},
    canvasEdges: Array.isArray(raw.canvasEdges) ? raw.canvasEdges : [],
  };
}

export type LoadResult = { state: AppState; backend: boolean };

/** 读取工作区：优先本地文件，失败则用浏览器备份 / 种子数据 */
export async function loadState(): Promise<LoadResult> {
  try {
    const response = await fetch('/api/state', { headers: { Accept: 'application/json' } });
    if (response.ok) {
      const payload = await response.json();
      if (payload?.state) return { state: normalize(payload.state), backend: true };
      // 服务在，但还没有 data.json：先落到浏览器备份，稍后会自动写入文件
      return { state: readLocal() ?? defaultState, backend: true };
    }
  } catch {
    // 服务未启动，走本地备份
  }
  return { state: readLocal() ?? defaultState, backend: false };
}

/** 保存工作区：写本地文件，同时留一份浏览器备份 */
export async function saveState(state: AppState): Promise<boolean> {
  writeLocal(state);
  try {
    const response = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
