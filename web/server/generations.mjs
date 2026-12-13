// 生成结果的存档
//
// 为什么需要：生成一次要 1–2 分钟，结果只在前端内存里，刷新就没了。
// 反馈标注又挂在具体某一版脚本上，不存下来标注就无从对应。
//
// 存储：web/server/generations.json（保留最近 50 次，避免无限增长）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GENERATIONS_FILE = path.join(HERE, 'generations.json');
const MAX_KEEP = 50;

function readAll() {
  try {
    const j = JSON.parse(fs.readFileSync(GENERATIONS_FILE, 'utf8'));
    return Array.isArray(j.items) ? j.items : [];
  } catch {
    return [];
  }
}

function writeAll(items) {
  fs.writeFileSync(
    GENERATIONS_FILE,
    JSON.stringify({ updatedAt: new Date().toISOString(), count: items.length, items }, null, 2),
    'utf8',
  );
}

/** 保存一次生成，返回带 id 的记录 */
export function saveGeneration(result) {
  const items = readAll();
  const record = {
    id: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    ...result,
  };
  items.unshift(record);
  writeAll(items.slice(0, MAX_KEEP));
  return record;
}

/** 只返回摘要，列表用（回收站里的不出现） */
export function listGenerations() {
  return readAll().filter((g) => !g.deletedAt).map((g) => ({
    id: g.id,
    savedAt: g.savedAt,
    topic: g.input?.topic ?? null,
    audience: g.input?.audience ?? null,
    lengthWords: g.input?.lengthWords ?? null,
    candidateCount: g.candidates?.length ?? 0,
    model: g.model ?? null,
    // 便于列表直接看：每版的方法卡标题与核查结论
    candidates: (g.candidates ?? []).map((c) => ({
      cardTitle: c.cardTitle,
      verdict: c.review?.verdict ?? null,
      issueCount: c.review?.issues?.length ?? 0,
      totalChars: c.script?.totalChars ?? null,
      durationSec: c.shots?.totalDurationSec ?? null,
      error: c.error ?? null,
    })),
  }));
}

export function getGeneration(id) {
  return readAll().find((g) => g.id === id && !g.deletedAt) ?? null;
}

/** 把一次重复生成对比挂到记录上，便于回看 */
export function attachComparison(id, comparison) {
  const items = readAll();
  const index = items.findIndex((g) => g.id === id);
  if (index < 0) return null;
  items[index].comparison = comparison;
  writeAll(items);
  return items[index];
}

/** 软删除：先放进回收站，可恢复 */
export function deleteGeneration(id) {
  const items = readAll();
  const index = items.findIndex((g) => g.id === id);
  if (index < 0) return false;
  if (!items[index].deletedAt) items[index].deletedAt = new Date().toISOString();
  writeAll(items);
  return true;
}

/** 回收站列表 */
export function listTrash() {
  return readAll()
    .filter((g) => g.deletedAt)
    .map((g) => ({
      id: g.id,
      deletedAt: g.deletedAt,
      savedAt: g.savedAt,
      topic: g.input?.topic ?? null,
      audience: g.input?.audience ?? null,
      candidateCount: g.candidates?.length ?? 0,
      model: g.model ?? null,
    }))
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
}

/** 从回收站恢复 */
export function restoreGeneration(id) {
  const items = readAll();
  const index = items.findIndex((g) => g.id === id && g.deletedAt);
  if (index < 0) return false;
  delete items[index].deletedAt;
  writeAll(items);
  return true;
}

/** 彻底删除一条 */
export function purgeGeneration(id) {
  const items = readAll();
  const next = items.filter((g) => g.id !== id);
  if (next.length === items.length) return false;
  writeAll(next);
  return true;
}

/** 清空回收站 */
export function emptyTrash() {
  const items = readAll();
  const next = items.filter((g) => !g.deletedAt);
  const removed = items.length - next.length;
  writeAll(next);
  return removed;
}

/** 给旧记录补上分镜稿 */
export function applyCandidateShots(id, list) {
  const items = readAll();
  const index = items.findIndex((g) => g.id === id);
  if (index < 0) return null;
  const gen = items[index];
  for (const item of list) {
    const candidate = gen.candidates?.[item.index];
    if (candidate) candidate.shots = item.shots;
  }
  gen.shotsAt = new Date().toISOString();
  writeAll(items);
  return gen;
}

/** 保存编辑后的脚本：只允许改 blocks 的文字与画面，不能改结构 */
export function updateCandidateScript(id, candidateIndex, blocks) {
  const items = readAll();
  const index = items.findIndex((g) => g.id === id);
  if (index < 0) return null;
  const gen = items[index];
  const candidate = gen.candidates?.[candidateIndex];
  if (!candidate?.script) return null;
  let changed = 0;
  const nextBlocks = candidate.script.blocks.map((b, i) => {
    const patch = blocks.find((x) => x.index === i);
    if (!patch) return b;
    const text = typeof patch.text === 'string' ? patch.text : b.text;
    const shot = typeof patch.shot === 'string' ? patch.shot : b.shot;
    if (text === b.text && shot === b.shot) return b;
    changed++;
    const chars = text.replace(/\\s/g, '').length;
    return { ...b, text, shot, chars };
  });
  const total = nextBlocks.reduce((a, b) => a + (b.chars ?? 0), 0) || 1;
  candidate.script.blocks = nextBlocks.map((b) => ({ ...b, ratio: Math.round(((b.chars ?? 0) / total) * 1000) / 1000 }));
  candidate.script.totalChars = total;
  if (changed > 0) {
    gen.editedAt = new Date().toISOString();
    gen.editedCount = (gen.editedCount ?? 0) + changed;
    writeAll(items);
  }
  return { changed, generation: gen };
}
