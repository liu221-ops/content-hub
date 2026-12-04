import { draftSeeds } from '../data/mock';
import type { Draft, Template, Topic } from '../types';
import { subjectFromIntent } from './intent';

const clip = (value: string, length: number) => Array.from(value).slice(0, length).join('');

const filler: Record<string, (topic: Topic) => string> = {
  hook: (topic) => `先看${clip(topic.title.split('：')[0], 9)}的结果`,
  task: () => '挑一个真实任务，从准备材料、输入工具到取得结果全程录屏；记录耗时，再让人检查结果有没有漏项。',
  evidence: () => '录屏展示原始任务和输入材料\n展示工具完成任务的关键步骤\n展示输出结果，并圈出人工核查的位置',
  pitfall: () => '演示中可能出现结果不稳定、资料不完整的问题，需要先复测，再说结论。',
  cta: () => '你会怎么用？说说你的真实场景',
  items: (topic) => `01 先看这条消息的原始出处\n02 分清事实和观点\n03 看它具体解决谁的问题\n04 拿一个真实任务验证\n05 对比过去的做法\n06 记下时间和成本\n07 最后再下判断：${topic.layer}`,
  ending: () => '这只是初步判断，实际使用前还需要核查来源和结果',
  card1: () => '01 把任务目标、输入资料和输出格式写清楚。',
  card2: () => '02 给出一条可核验的示例，让工具按例子输出。',
  card3: () => '03 检查事实、数字和遗漏，保留人工修改。',
  thesis: (topic) => `这条${topic.motif}消息值得讨论的是实际使用场景，而不只是发布时的数字`,
  counter: () => '反方会说：公开案例仍然太少，个别展示不代表普遍可用。这个质疑成立，需要补充可重复的真实任务和多方来源。',
  result: (topic) => `先展示“${topic.title.slice(0, 12)}”的实际结果`,
  numbers: () => '原来 40 分钟 → 现在 10 分钟 + 5 分钟检查',
  steps: () => '准备一个真实任务与原始材料\n录屏跑完整个流程\n检查输出中的事实和数字\n记录人工修改所花的时间',
  cost: () => '本次只用一组任务做演示，结果可能随输入变化；正式发布前需要复测和核对公开来源。',
};

function withShootingPlan(draft: Draft, topic: Topic): Draft {
  const firstLine = draft.blocks.hook ?? draft.blocks.result ?? draft.titles[draft.selectedTitle];
  const evidence = draft.blocks.evidence ?? draft.blocks.items ?? draft.blocks.steps ?? draft.blocks.card1 ?? '展示关键过程与结果';
  const ending = draft.blocks.cta ?? draft.blocks.ending ?? '回到核心判断，邀请观众留言';
  return {
    ...draft,
    coverText: draft.coverText ?? clip(topic.title.replace(/^用「[^」]+」重做：/, ''), 16),
    targetDuration: draft.targetDuration ?? '60–90 秒',
    shots: draft.shots ?? [
      { id: 'shot-1', time: '00:00–00:05', visual: '首帧直接展示结果或核心问题，人物口播入镜', line: firstLine, caption: '大字突出结果，不铺垫' },
      { id: 'shot-2', time: '00:05–00:20', visual: '切录屏，展示真实任务和输入材料', line: draft.blocks.task ?? draft.blocks.thesis ?? '先说明今天要验证的问题和判断标准', caption: '标注任务与工具名称' },
      { id: 'shot-3', time: '00:20–00:50', visual: '按步骤录屏，关键结果局部放大', line: evidence, caption: '每一步只保留一个结论' },
      { id: 'shot-4', time: '00:50–01:00', visual: '回到结果画面或人物口播收尾', line: ending, caption: '保留限制说明和评论引导' },
    ],
  };
}

export function generateDraft(topic: Topic, template: Template): Draft {
  const seed = draftSeeds.find((item) => item.topicId === topic.id && item.templateId === template.id);
  if (seed) return withShootingPlan({ ...seed, blocks: { ...seed.blocks }, titles: [...seed.titles] as Draft['titles'] }, topic);
  const blocks: Record<string, string> = {};
  for (const field of template.fields) blocks[field.key] = filler[field.key]?.(topic) ?? `围绕“${topic.title}”补充可核验的细节。`;
  const subject = topic.id.startsWith('idea-') ? subjectFromIntent(topic.id.replace(/^idea-\d+-/, '')) : clip(topic.title.split('：')[0], 12);
  const titles: Draft['titles'] = topic.motif === '行业事件'
    ? [clip(topic.title, 30), clip(`${subject}：哪些人会改变做法？`, 30), clip(`关于${subject}，先核对这 3 件事`, 30)]
    : [clip(topic.title, 30), clip(`一个真实任务，测出${subject}的边界`, 30), clip(`${subject}值不值得用？先看结果`, 30)];
  return withShootingPlan({
    topicId: topic.id,
    templateId: template.id,
    titles,
    selectedTitle: 0,
    blocks,
  }, topic);
}
