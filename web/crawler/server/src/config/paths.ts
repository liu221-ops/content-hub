import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP_DIR = 'social-hub';

function dataRoot(): string {
  const override = process.env.SOCIAL_HUB_DATA_DIR;
  if (override) return path.resolve(override);
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA ?? process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, APP_DIR);
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', APP_DIR);
  }
  return path.join(os.homedir(), '.local', 'share', APP_DIR);
}

const root = dataRoot();

export const paths = {
  root,
  data: path.join(root, 'data'),
  db: path.join(root, 'data', 'social-hub.db'),
  raw: path.join(root, 'raw'),
  mediaCache: path.join(root, 'cache', 'media'),
  artifacts: path.join(root, 'artifacts'),
  chromeProfiles: path.join(root, 'chrome-profiles'),
  logs: path.join(root, 'logs'),
  config: path.join(root, 'config'),
};

export function ensureDirs(): void {
  for (const dir of [paths.data, paths.raw, paths.mediaCache, paths.artifacts, paths.chromeProfiles, paths.logs, paths.config]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
