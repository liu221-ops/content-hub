// 从 crawler 服务的配置文件读取模型与语音配置 —— 单一真源
//
// 为什么这么做：以前 teardown 自己有一份 config.json，界面改一次 Key 就要改两处，
// 一定漏。现在统一从 crawler 的配置文件读：
//   %LOCALAPPDATA%\social-hub\config\llm.json
//   %LOCALAPPDATA%\social-hub\config\asr.json
//
// 本地 config.json 仍然优先（用于临时覆盖或跑测试），没有时才回落到这里。

import fs from 'node:fs';
import path from 'node:path';

function configDir() {
  const base = process.env.LOCALAPPDATA || process.env.HOME || '';
  return path.join(base, 'social-hub', 'config');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

/**
 * 选一个用于对话的端点：优先 roles.deep，其次 roles.light，最后第一个。
 * @returns {{baseUrl:string, apiKey:string, model:string, name:string}|null}
 */
export function readHubLlm() {
  const j = readJson(path.join(configDir(), 'llm.json'));
  if (!j || !Array.isArray(j.endpoints) || !j.endpoints.length) return null;
  const roles = j.roles || {};
  const pick = (id) => (id ? j.endpoints.find((e) => e.id === id) : null);
  const ep = pick(roles.deep) || pick(roles.light) || pick(roles.fallback) || j.endpoints[0];
  if (!ep || !ep.baseUrl || !ep.model) return null;
  return { baseUrl: ep.baseUrl, apiKey: ep.apiKey || '', model: ep.model, name: ep.name || '' };
}

/**
 * 云端语音识别配置。本地 whisper.cpp 的路径也一并带出来，供上层判断。
 * @returns {{baseUrl:string, apiKey:string, model:string, whisperCpp?:object}|null}
 */
export function readHubAsr() {
  const j = readJson(path.join(configDir(), 'asr.json'));
  if (!j) return null;
  const cloud = j.cloud || {};
  if (!cloud.baseUrl || !cloud.apiKey) {
    // 没有云端配置也返回 whisper 信息，让上层知道有没有本地通道
    return j.whisperCpp?.binaryPath ? { baseUrl: '', apiKey: '', model: '', whisperCpp: j.whisperCpp } : null;
  }
  return {
    baseUrl: cloud.baseUrl,
    apiKey: cloud.apiKey,
    model: cloud.model || 'whisper-1',
    whisperCpp: j.whisperCpp || undefined,
  };
}

/** crawler 配置文件是否存在（用于提示） */
export function hubConfigInfo() {
  const dir = configDir();
  return {
    dir,
    llm: fs.existsSync(path.join(dir, 'llm.json')),
    asr: fs.existsSync(path.join(dir, 'asr.json')),
  };
}
