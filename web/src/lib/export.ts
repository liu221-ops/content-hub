import type { Draft, Template } from '../types';

export function draftToMarkdown(draft: Draft, template: Template): string {
  const title = draft.titles[draft.selectedTitle].trim();
  const sections = template.fields.map((field) => {
    const value = (draft.blocks[field.key] ?? '').trim();
    if (!value) return '';
    if (field.type === 'list') {
      return `## ${field.label}\n\n${value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => `- ${line}`).join('\n')}`;
    }
    return `## ${field.label}\n\n${value}`;
  }).filter(Boolean);
  const shots = (draft.shots ?? []).map((shot) => `### ${shot.time}\n\n- 画面：${shot.visual}\n- 台词：${shot.line}\n- 字幕 / 动效：${shot.caption}`).join('\n\n');
  return [
    `# ${title}`,
    `封面文案：${draft.coverText ?? '待填写'}\n\n目标时长：${draft.targetDuration ?? '待填写'}`,
    ...sections,
    shots ? `## 分镜拍摄稿\n\n${shots}` : '',
  ].filter(Boolean).join('\n\n') + '\n';
}
