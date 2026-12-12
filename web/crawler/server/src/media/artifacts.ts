import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config/paths';
import { type ArtifactRow, getItem, upsertArtifact } from '../db/repo';
import { resolveFfmpeg } from '../env/probe';
import { logger } from '../logger';

const CLIP_SECONDS = 10;

interface FfmpegResult {
  code: number;
  stderr: string;
}

export function runFfmpeg(binary: string, args: string[]): Promise<FfmpegResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stderr }));
  });
}

export async function probeDuration(file: string): Promise<number | null> {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) return null;
  const { stderr } = await runFfmpeg(ffmpeg.path, ['-hide_banner', '-i', file]);
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export async function extractAudio(itemId: number): Promise<string> {
  const item = getItem(itemId);
  if (!item?.media_path || !fs.existsSync(item.media_path)) throw new Error('media_not_cached');

  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) throw new Error('ffmpeg_not_found');

  // 音频写到独立的临时目录，不落在 artifacts/<platform>/<id>/ 里。
  // 原因：那个目录可能因为历史文件、ACL 或占用导致 ffmpeg 写不进去（实测报
  // "Error opening output file ... Permission denied"），而缓存/日志目录是正常的。
  // 音频只是 ASR 的中间产物，放在临时目录更合适，测完即弃。
  const dir = path.join(paths.root, 'cache', 'tmp', String(itemId));
  fs.mkdirSync(dir, { recursive: true });
  const audioPath = path.join(dir, 'audio.wav');

  const result = await runFfmpeg(ffmpeg.path, [
    '-y',
    '-hide_banner',
    '-i',
    item.media_path,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    audioPath,
  ]);
  if (result.code !== 0) throw new Error(`audio_failed: ${result.stderr.slice(-200)}`);
  return audioPath;
}

export async function extractArtifacts(itemId: number): Promise<ArtifactRow[]> {
  const item = getItem(itemId);
  if (!item?.media_path || !fs.existsSync(item.media_path)) throw new Error('media_not_cached');

  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.path) throw new Error('ffmpeg_not_found');

  const dir = path.join(paths.artifacts, item.platform, item.platform_id);
  fs.mkdirSync(dir, { recursive: true });
  const coverPath = path.join(dir, 'cover.jpg');
  const clipPath = path.join(dir, 'first10s.mp4');

  // 抽封面。
  // -update 1：单帧输出到固定文件名时必须加，否则 image2 会抱怨缺少序列模式。
  // 重试：下载刚结束就抽帧时文件可能还没完全落盘，第一次会失败（Conversion failed）。
  const coverArgs = [
    '-y',
    '-hide_banner',
    '-i',
    item.media_path,
    '-frames:v',
    '1',
    '-update',
    '1',
    '-q:v',
    '3',
    coverPath,
  ];
  let cover = await runFfmpeg(ffmpeg.path, coverArgs);
  for (let attempt = 0; attempt < 3 && cover.code !== 0; attempt++) {
    await new Promise((r) => setTimeout(r, 1200));
    cover = await runFfmpeg(ffmpeg.path, coverArgs);
  }
  if (cover.code !== 0) throw new Error(`cover_failed: ${cover.stderr.slice(-200)}`);

  const clip = await runFfmpeg(ffmpeg.path, [
    '-y',
    '-hide_banner',
    '-i',
    item.media_path,
    '-t',
    String(CLIP_SECONDS),
    '-vf',
    'scale=854:-2',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '28',
    '-c:a',
    'aac',
    '-b:a',
    '96k',
    clipPath,
  ]);
  if (clip.code !== 0) throw new Error(`clip_failed: ${clip.stderr.slice(-200)}`);

  const artifacts = [
    upsertArtifact(itemId, 'cover', coverPath, fs.statSync(coverPath).size),
    upsertArtifact(itemId, 'first10s', clipPath, fs.statSync(clipPath).size),
  ];
  logger.info('artifacts extracted', { itemId, cover: artifacts[0].bytes, clip: artifacts[1].bytes });
  return artifacts;
}
