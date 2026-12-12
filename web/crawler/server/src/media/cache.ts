import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';
import { getSetting, listCachedItems, setItemCache, setSetting } from '../db/repo';
import { logger } from '../logger';

const QUOTA_KEY = 'media_cache_quota_gb';
const DEFAULT_QUOTA_GB = 20;

export interface CacheUsage {
  bytes: number;
  files: number;
  quotaBytes: number;
  quotaGb: number;
}

export function quotaGb(): number {
  const stored = Number(getSetting(QUOTA_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_QUOTA_GB;
}

export function setQuotaGb(gb: number): void {
  setSetting(QUOTA_KEY, String(gb));
}

export function itemDir(platform: string, platformId: string): string {
  return path.join(paths.mediaCache, platform, platformId);
}

export function resolveCachedPath(relativeOrAbsolute: string): string | null {
  return resolveInside(paths.mediaCache, relativeOrAbsolute);
}

export function resolveArtifactPath(relativeOrAbsolute: string): string | null {
  return resolveInside(paths.artifacts, relativeOrAbsolute);
}

function resolveInside(root: string, target: string): string | null {
  const resolved = path.resolve(target);
  const base = path.resolve(root);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

export function cacheUsage(): CacheUsage {
  let bytes = 0;
  let files = 0;
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        bytes += fs.statSync(full).size;
        files += 1;
      }
    }
  };
  walk(paths.mediaCache);
  const gb = quotaGb();
  return { bytes, files, quotaBytes: gb * 1024 ** 3, quotaGb: gb };
}

export function enforceQuota(): number {
  const { bytes, quotaBytes } = cacheUsage();
  if (bytes <= quotaBytes) return 0;

  const entries = listCachedItems()
    .map((item) => ({ id: item.id, path: item.media_path, mtime: safeMtime(item.media_path) }))
    .sort((a, b) => a.mtime - b.mtime);

  let freed = bytes - quotaBytes;
  let evicted = 0;
  for (const entry of entries) {
    if (freed <= 0) break;
    const size = safeSize(entry.path);
    fs.rmSync(path.dirname(entry.path), { recursive: true, force: true });
    setItemCache(entry.id, 'evicted', null);
    freed -= size;
    evicted += 1;
  }

  if (evicted > 0) logger.info('media cache evicted', { evicted, quotaGb: quotaGb() });
  return evicted;
}

export function clearCache(): number {
  const entries = listCachedItems();
  fs.rmSync(paths.mediaCache, { recursive: true, force: true });
  fs.mkdirSync(paths.mediaCache, { recursive: true });
  for (const entry of entries) setItemCache(entry.id, 'none', null);
  logger.info('media cache cleared', { items: entries.length });
  return entries.length;
}

function safeMtime(file: string): number {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function safeSize(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}
