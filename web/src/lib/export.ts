import type { ParagraphMeta } from '../data/entities';
import type { Draft, Source, Template } from '../types';

export type DraftExportOptions = {
  sources?: Source[];
  /** key = TemplateField.key */
  meta?: Record<string, ParagraphMeta>;
  prep?: { crew: string; materials: string };
};

export function draftToMarkdown(draft: Draft, template: Template, options: DraftExportOptions = {}): string {
  const { sources = [], meta = {}, prep } = options;
  const title = draft.titles[draft.selectedTitle].trim();
  const sections = template.fields.map((field) => {
    const value = (draft.blocks[field.key] ?? '').trim();
    if (!value) return '';
    const paragraph = meta[field.key];
    const source = paragraph?.sourceIndex !== undefined ? sources[paragraph.sourceIndex] : undefined;
    const annotation = paragraph
      ? `> ${paragraph.kind === 'fact' ? '已知事实' : '建议 / 判断'}${source ? ` · 来源：${source.title}` : ''}`
      : '';
    const body = field.type === 'list'
      ? value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => `- ${line}`).join('\n')
      : value;
    return [`## ${field.label}`, annotation, body].filter(Boolean).join('\n\n');
  }).filter(Boolean);
  const shots = (draft.shots ?? []).map((shot) => {
    const extra = (draft.shotColumns ?? [])
      .map((column) => `- ${column.label}：${shot.extras?.[column.id] ?? ''}`)
      .join('\n');
    return `### ${shot.time}\n\n- 画面：${shot.visual}\n- 台词：${shot.line}\n- 字幕 / 动效：${shot.caption}${extra ? `\n${extra}` : ''}`;
  }).join('\n\n');
  const prepSection = prep
    ? `## 拍摄准备\n\n### 人员安排\n\n${prep.crew}\n\n### 物料清单\n\n${prep.materials}`
    : '';
  const sourceSection = sources.length > 0
    ? `## 参考来源\n\n${sources.map((source) => `- [${source.platform}] ${source.title}（${source.url}）`).join('\n')}`
    : '';
  return [
    `# ${title}`,
    `封面文案：${draft.coverText ?? '待填写'}\n\n封面构图：${draft.coverLayout ?? '待填写'}\n\n目标时长：${draft.targetDuration ?? '待填写'}`,
    ...sections,
    shots ? `## 分镜拍摄稿\n\n${shots}` : '',
    prepSection,
    sourceSection,
  ].filter(Boolean).join('\n\n') + '\n';
}
