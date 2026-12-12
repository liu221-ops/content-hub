import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(args) {
  const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit' });
  return result.status === 0;
}

function ffmpegBinaryPath() {
  const binary = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return path.join(root, 'node_modules', 'ffmpeg-static', binary);
}

console.log('[setup] installing dependencies');
if (!run(['install', '--no-audit', '--no-fund'])) process.exit(1);

if (!fs.existsSync(ffmpegBinaryPath())) {
  console.log('[setup] ffmpeg-static binary missing, approving its install script');
  run(['install-scripts', 'approve', 'ffmpeg-static']);
  run(['rebuild', 'ffmpeg-static']);
  if (!fs.existsSync(ffmpegBinaryPath())) {
    console.warn('[setup] ffmpeg-static still unavailable; a system ffmpeg will be used if present');
  }
}

console.log('[setup] building web client');
if (!run(['run', 'build'])) process.exit(1);

console.log('[setup] ready');
