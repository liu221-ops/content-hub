// 反馈标注：用户在产出物旁边标注「这里好 / 这里不好 / 为什么改」
//
// 讨论稿/会议纪要的要求：
//   · 结构化保存，不是散落的一句话
//   · 能按产出物与方法卡聚合
//   · 下一次生成时作为约束带回 prompt（反哺）
//
// 存储：web/server/feedback.json（创作侧数据）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FEEDBACK_FILE = path.join(HERE, 'feedback.json');

const VERDICTS = ['好', '不好', '待改'];

function readAll() {
  try {
    const j = JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8'));
    return Array.isArray(j.items) ? j.items : [];
  } catch {
    return [];
  }
}

function writeAll(items) {
  fs.writeFileSync(FEEDBACK_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), count: items.length, items }, null, 2), 'utf8');
}

/** 新增一条标注 */
export function addFeedback(input) {
  const verdict = VERDICTS.includes(String(input.verdict)) ? String(input.verdict) : '待改';
  const comment = String(input.comment ?? '').trim();
  if (!comment) throw new Error('comment_required');

  const item = {
    id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    targetType: ['script', 'report'].includes(String(input.targetType)) ? String(input.targetType) : 'script',
    targetId: input.targetId == null ? null : String(input.targetId),
    cardId: input.cardId ? String(input.cardId) : null,
    blockLabel: input.blockLabel ? String(input.blockLabel).slice(0, 40) : null,
    verdict,
    comment: comment.slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  const items = readAll();
  items.push(item);
  writeAll(items);
  return item;
}

export function listFeedback(filter = {}) {
  let items = readAll();
  if (filter.cardId) items = items.filter((x) => x.cardId === filter.cardId);
  if (filter.targetId) items = items.filter((x) => x.targetId === String(filter.targetId));
  if (filter.targetType) items = items.filter((x) => x.targetType === filter.targetType);
  return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function deleteFeedback(id) {
  const items = readAll();
  const next = items.filter((x) => x.id !== id);
  if (next.length === items.length) return false;
  writeAll(next);
  return true;
}

/**
 * 反哺：把一个方法卡下「不好 / 待改」的标注整理成给模型看的约束。
 * 只取最近的若干条，避免 prompt 膨胀；「好」的标注不进约束（已经做对了）。
 */
export function constraintsForCard(cardId, limit = 8) {
  const items = listFeedback({ cardId }).filter((x) => x.verdict !== '好');
  if (!items.length) return '';
  return items
    .slice(0, limit)
    .map((x) => `- ${x.blockLabel ? `【${x.blockLabel}】` : ''}${x.comment}`)
    .join('\n');
}
