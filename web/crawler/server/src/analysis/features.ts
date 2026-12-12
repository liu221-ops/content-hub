import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FeatureDegradation, LocalFeatures } from '@shared/types';
import { paths } from '../config/paths';
import { getItem } from '../db/repo';
import { detectPython, resolveFfmpeg } from '../env/probe';
import { logger } from '../logger';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/features_video.py');
const TIMEOUT_MS = 10 * 60 * 1000;

export interface LocalFeaturesResult {
  features: LocalFeatures | null;
  degraded: FeatureDegradation[];
}

interface ScriptPayload extends LocalFeatures {
  degraded?: FeatureDegradation[];
}

function run(command: string, args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stderr });
    });
  });
}

function unavailable(reason: string): LocalFeaturesResult {
  return { features: null, degraded: [{ layer: 'L1', reason }] };
}

export async function runLocalFeatures(itemId: number): Promise<LocalFeaturesResult> {
  const item = getItem(itemId);
  if (!item?.media_path || !fs.existsSync(item.media_path)) return unavailable('media_not_cached');

  const python = detectPython();
  if (!python.path) return unavailable('python_not_found');
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) return unavailable('ffmpeg_not_found');

  const dir = path.join(paths.artifacts, item.platform, item.platform_id);
  fs.mkdirSync(dir, { recursive: true });
  const output = path.join(dir, 'features.json');

  const result = await run(python.path, [SCRIPT, '--video', item.media_path, '--out', output, '--ffmpeg', ffmpeg.path]);
  if (result.code !== 0) return unavailable(`features_failed: ${result.stderr.slice(-200)}`);

  const payload = JSON.parse(fs.readFileSync(output, 'utf8')) as ScriptPayload;
  const degraded = payload.degraded ?? [];
  const { degraded: _ignored, ...features } = payload;
  logger.info('local features extracted', {
    itemId,
    cuts: features.sceneCuts.length,
    ocr: features.ocr.length,
    degraded: degraded.length,
  });
  return { features, degraded };
}
