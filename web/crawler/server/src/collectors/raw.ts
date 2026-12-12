import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';

export function saveRaw(kind: string, payload: unknown, html?: string): string {
  const dir = path.join(paths.raw, new Date().toISOString().slice(0, 10));
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonPath = path.join(dir, `${kind}-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');
  if (html) fs.writeFileSync(jsonPath.replace(/\.json$/, '.html'), html, 'utf8');
  return jsonPath;
}
