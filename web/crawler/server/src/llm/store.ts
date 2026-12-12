import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';

export type LlmRole = 'light' | 'deep' | 'fallback';

export interface LlmEndpoint {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface LlmConfig {
  endpoints: LlmEndpoint[];
  roles: Record<LlmRole, string | null>;
}

export interface LlmEndpointView {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyHint: string;
}

export interface LlmConfigView {
  endpoints: LlmEndpointView[];
  roles: Record<LlmRole, string | null>;
}

const file = path.join(paths.config, 'llm.json');
let state: LlmConfig | null = null;

function persist(): void {
  fs.mkdirSync(paths.config, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function loadLlmConfig(): LlmConfig {
  if (state) return state;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as LlmConfig;
    state = {
      endpoints: Array.isArray(raw.endpoints) ? raw.endpoints : [],
      roles: { light: raw.roles?.light ?? null, deep: raw.roles?.deep ?? null, fallback: raw.roles?.fallback ?? null },
    };
  } catch {
    state = { endpoints: [], roles: { light: null, deep: null, fallback: null } };
  }
  return state;
}

function keyHint(key: string): string {
  if (!key) return '未设置';
  return key.length <= 8 ? '****' : `${key.slice(0, 4)}…${key.slice(-4)}`;
}

export function llmConfigView(): LlmConfigView {
  const config = loadLlmConfig();
  return {
    endpoints: config.endpoints.map((endpoint) => ({
      id: endpoint.id,
      name: endpoint.name,
      baseUrl: endpoint.baseUrl,
      model: endpoint.model,
      keyHint: keyHint(endpoint.apiKey),
    })),
    roles: config.roles,
  };
}

export function upsertEndpoint(input: {
  id?: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
}): LlmEndpointView {
  const config = loadLlmConfig();
  const existing = input.id ? config.endpoints.find((endpoint) => endpoint.id === input.id) : undefined;

  if (existing) {
    existing.name = input.name;
    existing.baseUrl = input.baseUrl;
    existing.model = input.model;
    if (input.apiKey) existing.apiKey = input.apiKey;
  } else {
    config.endpoints.push({
      id: crypto.randomUUID(),
      name: input.name,
      baseUrl: input.baseUrl,
      apiKey: input.apiKey ?? '',
      model: input.model,
    });
  }
  persist();
  return llmConfigView().endpoints.find((endpoint) => endpoint.name === input.name)!;
}

export function deleteEndpoint(id: string): void {
  const config = loadLlmConfig();
  config.endpoints = config.endpoints.filter((endpoint) => endpoint.id !== id);
  for (const role of Object.keys(config.roles) as LlmRole[]) {
    if (config.roles[role] === id) config.roles[role] = null;
  }
  persist();
}

export function setRoles(roles: Partial<Record<LlmRole, string | null>>): LlmConfigView {
  const config = loadLlmConfig();
  for (const role of Object.keys(roles) as LlmRole[]) {
    const id = roles[role] ?? null;
    config.roles[role] = id && config.endpoints.some((endpoint) => endpoint.id === id) ? id : null;
  }
  persist();
  return llmConfigView();
}

export function resolveEndpoint(role: LlmRole): LlmEndpoint | null {
  const config = loadLlmConfig();
  const byId = (id: string | null): LlmEndpoint | null =>
    id ? (config.endpoints.find((endpoint) => endpoint.id === id) ?? null) : null;
  // 角色没配时回落到第一个端点：
  // 只配了一个端点却不设角色，是最常见的配置状态，这时不该让分析直接报 llm_not_configured。
  return byId(config.roles[role]) ?? byId(config.roles.fallback) ?? config.endpoints[0] ?? null;
}
