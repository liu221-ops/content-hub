import type { Draft } from '../types';

/** 比较两个草稿在可见内容上是否一致，忽略对象字段顺序 */
export function draftSignature(draft: Draft): string {
  return JSON.stringify({
    titles: draft.titles,
    selectedTitle: draft.selectedTitle,
    blocks: draft.blocks,
    coverText: draft.coverText ?? '',
    coverLayout: draft.coverLayout ?? '',
    targetDuration: draft.targetDuration ?? '',
    shots: (draft.shots ?? []).map((shot) => ({
      id: shot.id,
      time: shot.time,
      visual: shot.visual,
      line: shot.line,
      caption: shot.caption,
      extras: shot.extras ?? {},
    })),
    shotColumns: draft.shotColumns ?? [],
  });
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (input: number) => String(input).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
