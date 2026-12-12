import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';

export interface AsrConfig {
  whisperCpp: { binaryPath: string; modelPath: string };
  cloud: { baseUrl: string; apiKey: string; model: string };
}

export interface AsrConfigView {
  whisperCpp: { binaryPath: string; modelPath: string };
  cloud: { baseUrl: string; model: string; keyHint: string };
}

const file = path.join(paths.config, 'asr.json');
let state: AsrConfig | null = null;

function persist(): void {
  fs.mkdirSync(paths.config, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function loadAsrConfig(): AsrConfig {
  if (state) return state;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as AsrConfig;
    state = {
      whisperCpp: { binaryPath: raw.whisperCpp?.binaryPath ?? '', modelPath: raw.whisperCpp?.modelPath ?? '' },
      cloud: { baseUrl: raw.cloud?.baseUrl ?? '', apiKey: raw.cloud?.apiKey ?? '', model: raw.cloud?.model ?? '' },
    };
  } catch {
    state = { whisperCpp: { binaryPath: '', modelPath: '' }, cloud: { baseUrl: '', apiKey: '', model: '' } };
  }
  return state;
}

function keyHint(key: string): string {
  if (!key) return '未设置';
  return key.length <= 8 ? '****' : `${key.slice(0, 4)}…${key.slice(-4)}`;
}

export function asrConfigView(): AsrConfigView {
  const config = loadAsrConfig();
  return {
    whisperCpp: { ...config.whisperCpp },
    cloud: { baseUrl: config.cloud.baseUrl, model: config.cloud.model, keyHint: keyHint(config.cloud.apiKey) },
  };
}

export function updateAsrConfig(patch: {
  whisperCpp?: { binaryPath?: string; modelPath?: string };
  cloud?: { baseUrl?: string; apiKey?: string; model?: string };
}): AsrConfigView {
  const config = loadAsrConfig();
  if (patch.whisperCpp) {
    if (patch.whisperCpp.binaryPath !== undefined) config.whisperCpp.binaryPath = patch.whisperCpp.binaryPath;
    if (patch.whisperCpp.modelPath !== undefined) config.whisperCpp.modelPath = patch.whisperCpp.modelPath;
  }
  if (patch.cloud) {
    if (patch.cloud.baseUrl !== undefined) config.cloud.baseUrl = patch.cloud.baseUrl;
    if (patch.cloud.model !== undefined) config.cloud.model = patch.cloud.model;
    if (patch.cloud.apiKey) config.cloud.apiKey = patch.cloud.apiKey;
  }
  persist();
  return asrConfigView();
}
