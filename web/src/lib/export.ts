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
  return [`# ${title}`, ...sections].join('\n\n') + '\n';
}
