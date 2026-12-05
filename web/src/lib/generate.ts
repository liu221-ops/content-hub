import { draftSeeds } from '../data/mock';
import type { Profile } from '../data/entities';
import type { Draft, Template, Topic } from '../types';
import { subjectFromIntent } from './intent';

const clip = (value: string, length: number) => Array.from(value).slice(0, length).join('');
const stripPrefix = (value: string) => value.replace(/^用「[^」]+」重做：/, '');

// 按空格和标点回退截断，避免把英文或数字从中间切断
function shorten(value: string, max: number) {
  const chars = Array.from(value);
  if (chars.length <= max) return value;
  let cut = max;
  for (let index = max; index > Math.floor(max / 2); index -= 1) {
    if (/[\s，。、：·]/.test(chars[index] ?? '')) {
      cut = index;
      break;
    }
  }
  return chars.slice(0, cut).join('').trim();
}

const audienceOf = (profile: Profile) => profile.audience.trim();

// 账号资源决定拍摄方式是录屏还是静态截图，避免生成拍不出来的方案
function recordingStyle(profile: Profile) {
  const noRecording = /不能录屏|不可录屏|不便录屏|无法录屏|零拍摄|纯截图/.test(profile.resources);
  return {
    task: noRecording
      ? '挑一个真实任务，用截图记录输入材料与关键结果；不依赖录屏，保留原始文件和耗时。'
      : '挑一个真实任务，从准备材料、输入工具到取得结果全程录屏；记录耗时，再让人检查结果有没有漏项。',
    evidence: noRecording
      ? '截图展示原始任务和输入材料\n截图展示工具完成任务的关键步骤\n展示输出结果，并圈出人工核查的位置'
      : '录屏展示原始任务和输入材料\n展示工具完成任务的关键步骤\n展示输出结果，并圈出人工核查的位置',
    steps: noRecording
      ? '准备一个真实任务与原始材料\n用截图记录完整操作过程\n检查输出中的事实和数字\n记录人工修改所花的时间'
      : '准备一个真实任务与原始材料\n录屏跑完整个流程\n检查输出中的事实和数字\n记录人工修改所花的时间',
    shot2: noRecording ? '切静态截图，展示真实任务和输入材料' : '切录屏，展示真实任务和输入材料',
    shot3: noRecording ? '按步骤展示截图，关键结果局部放大' : '按步骤录屏，关键结果局部放大',
  };
}

// 账号语气影响开场句式和结尾引导
function toneStyle(tone: string) {
  if (/犀利|直接|干脆|硬核/.test(tone)) {
    return { hook: (subject: string) => `别绕弯子：${subject}，直接看结果`, cta: '你会怎么用？直接说你的真实场景' };
  }
  if (/轻松|幽默|口语|活泼/.test(tone)) {
    return { hook: (subject: string) => `先说结论：${subject}这事没那么复杂`, cta: '你平时会怎么用？评论区聊聊' };
  }
  if (/专业|理性|严谨|冷静/.test(tone)) {
    return { hook: (subject: string) => `先给判断：${subject}的边界到底在哪`, cta: '如果你有更严谨的验证方法，欢迎补充' };
  }
  return { hook: (subject: string) => `先看${subject}的结果`, cta: '你会怎么用？说说你的真实场景' };
}

const filler: Record<string, (topic: Topic, profile: Profile) => string> = {
  hook: (topic, profile) => toneStyle(profile.tone).hook(shorten(stripPrefix(topic.title).split('：')[0], 12)),
  task: (_topic, profile) => recordingStyle(profile).task,
  evidence: (_topic, profile) => recordingStyle(profile).evidence,
  pitfall: () => '演示中可能出现结果不稳定、资料不完整的问题，需要先复测，再说结论。',
  cta: (_topic, profile) => {
    const audience = audienceOf(profile);
    return audience ? `如果你是${audience}，你会怎么用？说说你的真实场景` : toneStyle(profile.tone).cta;
  },
  items: (topic) => `01 先看这条消息的原始出处\n02 分清事实和观点\n03 看它具体解决谁的问题\n04 拿一个真实任务验证\n05 对比过去的做法\n06 记下时间和成本\n07 最后再下判断：${topic.layer}`,
  ending: (_topic, profile) => {
    const audience = audienceOf(profile);
    return audience ? `如果你是${audience}，先把这条留作判断参考` : '这只是初步判断，实际使用前还需要核查来源和结果';
  },
  card1: () => '01 把任务目标、输入资料和输出格式写清楚。',
  card2: () => '02 给出一条可核验的示例，让工具按例子输出。',
  card3: () => '03 检查事实、数字和遗漏，保留人工修改。',
  thesis: (topic) => `这条${topic.motif}消息值得讨论的是实际使用场景，而不只是发布时的数字`,
  counter: () => '反方会说：公开案例仍然太少，个别展示不代表普遍可用。这个质疑成立，需要补充可重复的真实任务和多方来源。',
  result: (topic) => `先展示“${topic.title.slice(0, 12)}”的实际结果`,
  numbers: () => '原来 40 分钟 → 现在 10 分钟 + 5 分钟检查',
  steps: (_topic, profile) => recordingStyle(profile).steps,
  cost: () => '本次只用一组任务做演示，结果可能随输入变化；正式发布前需要复测和核对公开来源。',
};

function withShootingPlan(draft: Draft, topic: Topic, profile: Profile): Draft {
  const firstLine = draft.blocks.hook ?? draft.blocks.result ?? draft.titles[draft.selectedTitle];
  const evidence = draft.blocks.evidence ?? draft.blocks.items ?? draft.blocks.steps ?? draft.blocks.card1 ?? '展示关键过程与结果';
  const ending = draft.blocks.cta ?? draft.blocks.ending ?? '回到核心判断，邀请观众留言';
  const media = recordingStyle(profile);
  return {
    ...draft,
    coverText: draft.coverText ?? clip(topic.title.replace(/^用「[^」]+」重做：/, ''), 16),
    coverLayout: draft.coverLayout ?? '封面构图：左侧大字结论，右侧放任务界面 / 结果截图，字幕只压截图下缘',
    targetDuration: draft.targetDuration ?? '60–90 秒',
    shots: draft.shots ?? [
      { id: 'shot-1', time: '00:00–00:05', visual: '首帧直接展示结果或核心问题，人物口播入镜', line: firstLine, caption: '大字突出结果，不铺垫' },
      { id: 'shot-2', time: '00:05–00:20', visual: media.shot2, line: draft.blocks.task ?? draft.blocks.thesis ?? '先说明今天要验证的问题和判断标准', caption: '标注任务与工具名称' },
      { id: 'shot-3', time: '00:20–00:50', visual: media.shot3, line: evidence, caption: '每一步只保留一个结论' },
      { id: 'shot-4', time: '00:50–01:00', visual: '回到结果画面或人物口播收尾', line: ending, caption: '保留限制说明和评论引导' },
    ],
  };
}

// 受众影响结尾的称呼对象；已有 cta / ending 字段时直接替换
function applyAudience(draft: Draft, profile: Profile): Draft {
  const audience = audienceOf(profile);
  if (!audience) return draft;
  const blocks = { ...draft.blocks };
  if ('cta' in blocks) blocks.cta = `如果你是${audience}，你会怎么用？说说你的真实场景`;
  if ('ending' in blocks) blocks.ending = `如果你是${audience}，先把这条留作判断参考`;
  return { ...draft, blocks };
}

function scrubText(value: string, profile: Profile) {
  let out = value;
  for (const raw of profile.banned) {
    const word = raw.trim();
    if (word) out = out.split(word).join('');
  }
  return out.replace(/([，。；：、])\1+/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
}

// 禁忌词不进入生成结果，避免文案里出现账号明确规避的说法
function applyProfile(draft: Draft, profile: Profile): Draft {
  const blocks = Object.fromEntries(Object.entries(draft.blocks).map(([key, value]) => [key, scrubText(value, profile)]));
  const titles = draft.titles.map((title) => scrubText(title, profile)) as Draft['titles'];
  const shots = draft.shots?.map((shot) => ({
    ...shot,
    visual: scrubText(shot.visual, profile),
    line: scrubText(shot.line, profile),
    caption: scrubText(shot.caption, profile),
  }));
  return { ...draft, blocks, titles, shots, coverText: draft.coverText ? scrubText(draft.coverText, profile) : draft.coverText, coverLayout: draft.coverLayout ? scrubText(draft.coverLayout, profile) : draft.coverLayout };
}

export function generateDraft(topic: Topic, template: Template, profile: Profile): Draft {
  const seed = draftSeeds.find((item) => item.topicId === topic.id && item.templateId === template.id);
  if (seed) {
    const prepared = applyAudience({ ...seed, blocks: { ...seed.blocks }, titles: [...seed.titles] as Draft['titles'] }, profile);
    return applyProfile(withShootingPlan(prepared, topic, profile), profile);
  }
  const blocks: Record<string, string> = {};
  for (const field of template.fields) blocks[field.key] = filler[field.key]?.(topic, profile) ?? `围绕“${topic.title}”补充可核验的细节。`;
  const rawSubject = topic.id.startsWith('idea-') ? subjectFromIntent(topic.id.replace(/^idea-\d+-/, '')) : shorten(stripPrefix(topic.title).split('：')[0], 14).replace(/\s\d+$/, '');
  const subject = rawSubject || '这个工具';
  const audience = audienceOf(profile);
  const titles: Draft['titles'] = topic.motif === '行业事件'
    ? [shorten(stripPrefix(topic.title), 30), shorten(`${subject}：哪些人会改变做法？`, 30), shorten(audience ? `给${audience}：${subject}先看这 3 件事` : `关于${subject}，先核对这 3 件事`, 30)]
    : [shorten(stripPrefix(topic.title), 30), shorten(`一个真实任务，测出「${subject}」的边界`, 30), shorten(audience ? `给${audience}：「${subject}」值不值得用？` : `「${subject}」值不值得用？先看结果`, 30)];
  const draft: Draft = {
    topicId: topic.id,
    templateId: template.id,
    titles,
    selectedTitle: 0,
    blocks,
  };
  return applyProfile(withShootingPlan(applyAudience(draft, profile), topic, profile), profile);
}
