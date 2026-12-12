// 数据目录解析：crawler 和我们自己的代码共用同一套规则
//
// 优先级：
//   1. 环境变量 SOCIAL_HUB_DATA_DIR（crawler 原生支持的就是这个）
//   2. 仓库根目录的 hub-data-dir.txt（一行路径，便于非技术用户改盘符）
//   3. 平台默认位置（Windows 下是 %LOCALAPPDATA%\social-hub）
//
// 为什么需要第 2 条：让用户改盘符不用碰环境变量，改一个文本文件就行。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = 'social-hub';

/** hub-data-dir.txt 的位置：web/ 根目录 */
export const POINTER_FILE = path.resolve(HERE, '..', 'hub-data-dir.txt');

export function pointerPath() {
  try {
    if (!fs.existsSync(POINTER_FILE)) return null;
    const raw = fs.readFileSync(POINTER_FILE, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw || raw.startsWith('#')) return null;
    return path.resolve(raw);
  } catch {
    return null;
  }
}

export function dataRoot() {
  if (process.env.SOCIAL_HUB_DATA_DIR) return path.resolve(process.env.SOCIAL_HUB_DATA_DIR);
  const fromPointer = pointerPath();
  if (fromPointer) return fromPointer;
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA ?? process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, APP_DIR);
  }
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', APP_DIR);
  return path.join(os.homedir(), '.local', 'share', APP_DIR);
}

export const dbPath = () => path.join(dataRoot(), 'data', 'social-hub.db');
export const tokenPath = () => path.join(dataRoot(), 'config', 'access.json');
export const llmPath = () => path.join(dataRoot(), 'config', 'llm.json');
export const asrPath = () => path.join(dataRoot(), 'config', 'asr.json');
