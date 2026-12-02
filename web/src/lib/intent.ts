import type { Topic } from '../types';

/** A transparent, local-only demonstration of how an idea can become three angles. */
export type ContentFormat = '口播视频' | '图文';

export function subjectFromIntent(raw: string): string {
  const firstClause = raw.trim().split(/[，,。；;！!？?]/)[0];
  const subject = firstClause
    .replace(/^(?:我)?(?:想|要|准备|打算)?(?:做|拍|写|讲|聊|介绍|分享|把)(?:一条|一期|一个|一篇)?\s*/, '')
    .replace(/^给[^，,]{1,16}看的\s*/, '')
    .replace(/讲得.{0,10}$/, '')
    .replace(/(?:实测|口播|短视频|视频|图文|文章)$/, '')
    .trim();
  return Array.from(subject || firstClause).slice(0, 14).join('');
}

export function ideasFromIntent(raw: string, format: ContentFormat): Topic[] {
  const idea = raw.trim().replace(/[。！？!?]+$/, '');
  const subject = subjectFromIntent(idea);
  const news = /新闻|发布|融资|价格|行业|事件/.test(subject);
  const titles = news ? [
    `${subject}，真正受影响的是谁？`,
    `${subject}：3 个值得关注的变化`,
    `${subject}，还有什么没被说清楚？`,
  ] : [
    `${subject}实测：到底能省多少事？`,
    `${subject}怎么用？先看 3 个关键点`,
    `使用${subject}前，要先确认什么？`,
  ];
  const reasons = news ? [
    '从“谁受影响”切入，先找原始消息和可核验的变化，再给判断。',
    '把信息拆成 3 个变化，适合逐点解释，不重复新闻标题。',
    '补充反方与未知项，让结论保留条件。',
  ] : format === '口播视频' ? [
    '开场先给结果，再录屏展示一个可验证的任务；适合 60–120 秒口播。',
    '把宽泛想法拆成 3 个镜头段落，每段给一个明确判断。',
    '用反方视角制造讨论，但结论仍要回到可核查的事实。',
  ] : [
    '先给一张结果图，再用图文解释操作和限制。',
    '把宽泛想法拆成可收藏的清单，适合图文逐页阅读。',
    '用截图支持一个观点，避免只复述产品卖点。',
  ];
  return titles.map((title, index) => ({
    id: `idea-${index}-${idea}`,
    title,
    score: [82, 76, 70][index],
    reason: reasons[index],
    motif: news && index === 0 ? '行业事件' : index === 0 ? '工具实测' : index === 1 ? '教程方法' : '观点争论',
    layer: index === 2 ? '观点' : news ? '解读' : '方法',
    sources: [],
    estMinutes: [35, 25, 30][index],
    suggestedTemplate: index === 0 ? (news ? 'screenshot_opinion' : format === '口播视频' ? 'single_feature_test' : 'effect_first') : index === 1 ? 'list_roundup' : 'screenshot_opinion',
  }));
}
