import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';
import { getArtifact, getItem, upsertArtifact } from '../db/repo';
import { resolveFfmpeg } from '../env/probe';
import { logger } from '../logger';
import { runFfmpeg } from './artifacts';

export interface PreviewResult {
  path: string;
  transcoded: boolean;
}

async function videoCodec(file: string): Promise<string | null> {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) return null;
  const { stderr } = await runFfmpeg(ffmpeg.path, ['-hide_banner', '-i', file]);
  const match = stderr.match(/Stream #\d+:\d+.*Video:\s*([a-z0-9]+)/i);
  return match ? match[1].toLowerCase() : null;
}

export async function ensurePreview(itemId: number): Promise<PreviewResult> {
  const item = getItem(itemId);
  if (!item?.media_path || !fs.existsSync(item.media_path)) throw new Error('media_not_cached');

  const codec = await videoCodec(item.media_path);
  if (codec === 'h264') return { path: item.media_path, transcoded: false };

  const existing = getArtifact(itemId, 'preview');
  if (existing && fs.existsSync(existing.path) && fs.statSync(existing.path).mtimeMs >= fs.statSync(item.media_path).mtimeMs) {
    return { path: existing.path, transcoded: true };
  }

  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) throw new Error('ffmpeg_not_found');

  const dir = path.join(paths.artifacts, item.platform, item.platform_id);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'preview.mp4');

  const result = await runFfmpeg(ffmpeg.path, [
    '-y',
    '-hide_banner',
    '-i',
    item.media_path,
    '-vf',
    "scale='min(854,iw)':-2",
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-crf',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '96k',
    '-movflags',
    '+faststart',
    target,
  ]);
  if (result.code !== 0) throw new Error(`preview_failed: ${result.stderr.slice(-200)}`);

  upsertArtifact(itemId, 'preview', target, fs.statSync(target).size);
  logger.info('preview transcoded', { itemId, codec, bytes: fs.statSync(target).size });
  return { path: target, transcoded: true };
}
