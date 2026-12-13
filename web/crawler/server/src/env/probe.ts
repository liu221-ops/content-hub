import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import type { EnvStatus } from '@shared/types';
import { config } from '../config';
import { paths } from '../config/paths';

function firstExisting(candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function chromeCandidates(): string[] {
  const override = process.env.SOCIAL_HUB_CHROME_PATH ?? '';
  if (process.platform === 'darwin') {
    return [
      override,
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    ];
  }
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const localAppData = process.env.LOCALAPPDATA ?? '';
    return [
      override,
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
  }
  return [
    override,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
}

function which(command: string): string | null {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], { encoding: 'utf8' });
  if (probe.status !== 0) return null;
  const first = probe.stdout.split(/\r?\n/).find((line) => line.trim());
  return first ? first.trim() : null;
}

export function resolveChromePath(): string | null {
  return firstExisting(chromeCandidates());
}

let ffmpegCache: { path: string | null; source: string | null } | null = null;

export function resolveFfmpeg(): { path: string | null; source: string | null } {
  if (ffmpegCache) return ffmpegCache;
  // 优先系统 ffmpeg。内置 ffmpeg-static 的 6.1.1 在本机写任何输出文件都会报
  // "Error opening output ... Permission denied"（切音频、抽封面、转码全挂），
  // 表现就是「视频缓存了但分析不了」。系统 ffmpeg 正常时不要再回退到它。
  const system = which('ffmpeg');
  if (system) {
    ffmpegCache = { path: system, source: 'system' };
    return ffmpegCache;
  }
  if (ffmpegStatic && fs.existsSync(ffmpegStatic)) {
    ffmpegCache = { path: ffmpegStatic, source: 'ffmpeg-static' };
    return ffmpegCache;
  }
  ffmpegCache = { path: null, source: null };
  return ffmpegCache;
}

export function detectPython(): { path: string | null; version: string | null } {
  for (const command of ['python3', 'python']) {
    const probe = spawnSync(command, ['-V'], { encoding: 'utf8' });
    if (probe.status === 0) {
      const output = `${probe.stdout}${probe.stderr}`.trim();
      return { path: which(command) ?? command, version: output.replace(/^Python\s+/i, '') };
    }
  }
  return { path: null, version: null };
}

export function envStatus(): EnvStatus {
  const chrome = resolveChromePath();
  const ffmpeg = resolveFfmpeg();
  const python = detectPython();
  return {
    node: { version: process.version, ok: true },
    chrome: { path: chrome, source: chrome ? (process.env.SOCIAL_HUB_CHROME_PATH ? 'env' : 'system') : null },
    ffmpeg,
    python,
    cdpPort: config.cdpPort,
    dataDir: paths.root,
  };
}
