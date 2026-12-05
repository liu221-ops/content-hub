// 全部 mock 数据。数据按真实 schema 造，改了字段名要同步 types.ts。
import type { Topic, Template, Draft } from '../types';
import type { Profile } from './entities';
import type { HotWord } from './entities';

export const TODAY = '2026-12-02';

export const topics: Topic[] = [
  {
    id: 't1',
    title: '某 AI 办公产品上线 3 个月，第一批用它的人不是白领',
    score: 86,
    reason: '同类都在讲参数和跑分，这条讲"谁真的在用它干活"；近 30 天只有 2 条碰过企业侧切口（选题 4、钩子 5）',
    motif: '产品发布',
    layer: '解读',
    sources: [
      { title: '某 AI 办公产品官方发布：三个月 ARR 突破 20 亿（演示数据）', url: 'https://example.com/a1', platform: '公众号' },
      { title: '工厂老板用 AI 排产，省了 3 个人', url: 'https://example.com/a2', platform: '抖音' },
      { title: '企业侧 AI 采购的三个变化', url: 'https://example.com/a3', platform: '网页' },
    ],
    estMinutes: 35,
    suggestedTemplate: 'screenshot_opinion',
    sponsoredRisk: true,
  },
  {
    id: 't2',
    title: '我把会议录音丢给 AI，让它自己写成周报，省了 40 分钟',
    score: 78,
    reason: '需求明确（周一写周报），且能现场录屏给证据；钩子是场景痛点 + 工时账本（选题 3、钩子 4）',
    motif: '工具实测',
    layer: '方法',
    sources: [
      { title: '周报到底该写什么', url: 'https://example.com/b1', platform: '公众号' },
      { title: '语音转写工具的实测对比', url: 'https://example.com/b2', platform: 'B站' },
    ],
    estMinutes: 40,
    suggestedTemplate: 'effect_first',
  },
  {
    id: 't3',
    title: '同一个需求丢给 3 个 AI 编程工具：一个能交付，一个只能演示，一个只能道歉',
    score: 73,
    reason: '横向对比自带胜负悬念，首帧可同屏三个结果（钩子 5、结构 4）；但同类横评近 30 天已有 3–5 条，选题压到 4',
    motif: '横向对比',
    layer: '方法',
    sources: [
      { title: 'AI 编程工具横评：谁能真正交付', url: 'https://example.com/c1', platform: '网页' },
      { title: '用一个真实需求测四款工具', url: 'https://example.com/c2', platform: 'B站' },
      { title: '为什么 demo 好看上线就崩', url: 'https://example.com/c3', platform: '小红书' },
    ],
    estMinutes: 50,
    suggestedTemplate: 'single_feature_test',
  },
  {
    id: 't4',
    title: 'AI 视频的价格战打到 9 块 9，真正被挤掉的是谁',
    score: 68,
    reason: '价格数字自带冲击（钩子 4），但属于资讯层，容易被同类账号先发（时效 3、选题 3）',
    motif: '行业事件',
    layer: '资讯',
    sources: [
      { title: '某厂商宣布视频生成 9.9 元包月', url: 'https://example.com/d1', platform: '公众号' },
      { title: '创作者怎么选视频工具', url: 'https://example.com/d2', platform: '小红书' },
    ],
    estMinutes: 25,
    suggestedTemplate: 'list_roundup',
  },
  {
    id: 't5',
    title: '为什么你的 Prompt 越写越长，效果反而越差',
    score: 61,
    reason: '反常识断言开场（钩子 4），但观点层已被讲透，近 30 天同切口 ≥5 条（选题 2）',
    motif: '观点争论',
    layer: '观点',
    sources: [
      { title: '提示词工程的三个误区', url: 'https://example.com/e1', platform: '公众号' },
      { title: '长 Prompt 为什么失效', url: 'https://example.com/e2', platform: '网页' },
    ],
    estMinutes: 30,
    suggestedTemplate: 'prompt_card',
  },
];

export const seedTemplates: Template[] = [
  {
    id: 'single_feature_test',
    name: '单功能实测线',
    desc: '身份点名开场，只跑一个真实任务，回放机器证据，落地实拍',
    platforms: ['抖音', 'B站'],
    skeletons: ['工具实测'],
    fields: [
      { key: 'hook', label: '开头钩子（第一句）', type: 'text', min: 6, max: 20, required: true, hint: '≤12 字最好，不自我介绍' },
      { key: 'task', label: '要跑的那个任务', type: 'textarea', min: 20, max: 80, required: true, hint: '必须真实、具体、可复现' },
      { key: 'evidence', label: '机器证据（界面/结果）', type: 'list', required: true, hint: '每行一条，写清楚看什么' },
      { key: 'pitfall', label: '踩到的坑', type: 'textarea', min: 15, max: 60, required: true, hint: '写在步骤中间，不要放结尾' },
      { key: 'cta', label: '结尾动作', type: 'text', min: 5, max: 30, required: true },
    ],
  },
  {
    id: 'list_roundup',
    name: '清单速览',
    desc: '数字钩开场，6–8 秒一条，每条一句结论',
    platforms: ['抖音', '小红书'],
    skeletons: ['快讯速评'],
    fields: [
      { key: 'hook', label: '数字钩', type: 'text', min: 6, max: 20, required: true, hint: '带一个具体数字' },
      { key: 'items', label: '条目（每条一句结论）', type: 'list', required: true, hint: '6–9 条，每行一条' },
      { key: 'ending', label: '收口判断', type: 'text', min: 8, max: 40, required: true },
    ],
  },
  {
    id: 'prompt_card',
    name: '提示词卡三段式',
    desc: '01/02/03 三段，每段一张可截图卡',
    platforms: ['小红书', '抖音'],
    skeletons: ['工具实测'],
    fields: [
      { key: 'hook', label: '开头钩子', type: 'text', min: 6, max: 20, required: true },
      { key: 'card1', label: '01 卡内容', type: 'textarea', min: 10, max: 60, required: true },
      { key: 'card2', label: '02 卡内容', type: 'textarea', min: 10, max: 60, required: true },
      { key: 'card3', label: '03 卡内容', type: 'textarea', min: 10, max: 60, required: true },
      { key: 'cta', label: '结尾动作', type: 'text', min: 5, max: 30, required: true },
    ],
  },
  {
    id: 'screenshot_opinion',
    name: '截图观点片',
    desc: '每条结论挂一张来源截图，黄字字幕，全静态',
    platforms: ['抖音', 'B站', '公众号'],
    skeletons: ['深度拆解', '观点对垒'],
    fields: [
      { key: 'hook', label: '开头钩子', type: 'text', min: 6, max: 20, required: true },
      { key: 'thesis', label: '核心判断（一句话）', type: 'text', min: 10, max: 40, required: true },
      { key: 'evidence', label: '三条证据（每条都要有来源）', type: 'list', required: true, hint: '格式：结论｜来源链接' },
      { key: 'counter', label: '反方最强论点', type: 'textarea', min: 20, max: 80, required: true, hint: '不打稻草人' },
      { key: 'ending', label: '带条件的结论', type: 'text', min: 10, max: 50, required: true },
    ],
  },
  {
    id: 'effect_first',
    name: '效果前置 + 工时账本',
    desc: '先给成品，再报花了多久省了多少，最后拆过程',
    platforms: ['抖音', '公众号'],
    skeletons: ['深度拆解'],
    fields: [
      { key: 'result', label: '先给成品（一句话描述）', type: 'text', min: 8, max: 30, required: true },
      { key: 'numbers', label: '工时账本', type: 'text', min: 8, max: 40, required: true, hint: '原来多久 → 现在多久' },
      { key: 'steps', label: '过程拆解', type: 'list', required: true, hint: '3–5 步，每行一步' },
      { key: 'cost', label: '代价与限制', type: 'textarea', min: 15, max: 60, required: true, hint: '诚实写，增加可信度' },
      { key: 'cta', label: '结尾动作', type: 'text', min: 5, max: 30, required: true },
    ],
  },
];

/** 模板示例与制作成本：帮助判断这个结构能不能落地，自定义模板没有预置说明。 */
export type TemplateGuide = { example: string; cost: string };

export const templateGuides: Record<string, TemplateGuide> = {
  single_feature_test: {
    example: '「我把会议录音丢给 AI 写周报」：只跑一个真实任务，回放界面证据，最后给出边界判断。',
    cost: '约 40–60 分钟 · 一人一机，录屏即可',
  },
  list_roundup: {
    example: '「一周 AI 大事」：9 条 × 6 秒，每条一句结论，适合周更。',
    cost: '约 25–35 分钟 · 截图 + 口播，零外拍',
  },
  prompt_card: {
    example: '「三段提示词卡」：01 目标、02 示例、03 校验，每段一张可截图卡。',
    cost: '约 30–45 分钟 · 图文即可',
  },
  screenshot_opinion: {
    example: '「20 亿 ARR 背后」：每条结论挂一张来源截图，黄字字幕，全静态。',
    cost: '约 45–70 分钟 · 主要成本是查来源和核对事实',
  },
  effect_first: {
    example: '「会议录音变周报」：先给成品，再报工时账本，最后拆过程。',
    cost: '约 40–60 分钟 · 需要真实任务与录屏',
  },
};

// 预置的"AI 生成结果"，按 topic+template 返回。只做了前两条的完整体，其余用通用填充。
export const draftSeeds: Draft[] = [
  {
    topicId: 't1',
    templateId: 'screenshot_opinion',
    titles: [
      '某 AI 办公产品 3 个月做到 20 亿，用它的人不是白领',
      '20 亿 ARR 背后：第一批 AI 用户是厂长',
      'AI 办公真正的客户，不在写字楼里',
    ],
    selectedTitle: 0,
    blocks: {
      hook: '20 亿，3 个月，用户不是白领',
      thesis: '企业侧 AI 的买单人，正在从 IT 部门变成业务老板',
      evidence:
        '工厂排产把 3 个人的活压到 1 个人｜https://example.com/a1\n兽医手机自动收数据，不用回办公室录表｜https://example.com/a2\n财务报销从 2 天缩到 4 小时｜https://example.com/a3',
      counter:
        '反方会说：这些都是定制项目，不是标准产品，规模化不了。这个反驳有道理——目前公开的案例确实集中在有 IT 能力的中型制造企业，小微商户还用不上。',
      ending: '如果你在制造业，先看排产；如果在服务业，再等一年',
    },
  },
  {
    topicId: 't2',
    templateId: 'effect_first',
    titles: [
      '会议录音丢给 AI，周报自己写完了',
      '周一不再写周报：40 分钟省下来的流程',
      '我把周报外包给了 AI，代价是 3 分钟检查',
    ],
    selectedTitle: 0,
    blocks: {
      result: '一段 47 分钟的会议录音，5 分钟后变成一份能发的周报',
      numbers: '原来 40 分钟 → 现在 5 分钟 + 3 分钟检查',
      steps:
        '录屏打开转写工具，直接上传录音\n让模型按"进展/问题/下周计划"三段输出\n人工只改三处：人名、数字、锅的归属',
      cost: '它会把闲聊也写进去，得手动删；人名经常错，尤其是同音字；如果会议里有多人抢话，转写会串。',
      cta: '你卡在哪一步，评论区说',
    },
  },
];

export const ipProfile: Profile = {
  domain: 'AI / 科技垂类',
  audience: '开发者、产品经理、中小企业主',
  tone: '冷静、给判断、不说废话',
  banned: ['赋能', '抓手', '闭环', '颠覆', '革命性'],
  platforms: ['抖音', '小红书'],
  defaultDuration: '60–90 秒',
  speakingRate: '中等偏快',
  taste: '均衡',
  benchmarks: '数字生命卡兹克、AI 进化论',
  cadence: '每周 3 条',
  cta: '评论区说说你最想先试哪个',
  resources: '一人 + 一台电脑，可录屏，不外拍',
  durationLimit: 120,
  weights: { heat: 30, fit: 25, fresh: 20, evidence: 15, cost: 10 },
};

export type WorkShowcase = {
  likes: string;
  comments: string;
  publishedAt: string;
  heat: number;
  coverText: string;
  color: string;
};

/** 首页视觉与互动指标均为演示数据；作品结构仍来自人工拆解。 */
export const workShowcase: Record<string, WorkShowcase> = {
  w1: { likes: '8.6万', comments: '1,204', publishedAt: '11-28', heat: 86, coverText: '电影感 AI 视频', color: '#31446a' },
  w2: { likes: '12.4万', comments: '2,318', publishedAt: '11-30', heat: 91, coverText: '私人助理实测', color: '#38554f' },
  w3: { likes: '18.9万', comments: '3,106', publishedAt: '11-29', heat: 96, coverText: '一周 AI 大事', color: '#544438' },
  w4: { likes: '6.2万', comments: '986', publishedAt: '10-16', heat: 68, coverText: '折叠屏真机', color: '#414853' },
  w5: { likes: '9.7万', comments: '1,882', publishedAt: '11-27', heat: 88, coverText: 'AI 个人助理', color: '#4d3d59' },
  w6: { likes: '15.3万', comments: '2,764', publishedAt: '11-24', heat: 93, coverText: '超级智能奇点', color: '#574834' },
  w7: { likes: '21.1万', comments: '4,012', publishedAt: '11-29', heat: 95, coverText: '三段提示词卡', color: '#324f56' },
  w8: { likes: '5.9万', comments: '742', publishedAt: '11-27', heat: 73, coverText: '反向改造公司', color: '#4c3e3e' },
  w9: { likes: '2.1万', comments: '518', publishedAt: '11-28', heat: 55, coverText: 'Harness 拆解', color: '#394a3e' },
  w10: { likes: '1.8万', comments: '366', publishedAt: '08-12', heat: 52, coverText: 'ES 与 Lucene', color: '#38465b' },
  w11: { likes: '7.4万', comments: '1,025', publishedAt: '11-26', heat: 82, coverText: '测评发布会', color: '#53405a' },
  w12: { likes: '11.2万', comments: '2,043', publishedAt: '11-30', heat: 89, coverText: '接进工作流', color: '#2f4657' },
  w13: { likes: '9.8万', comments: '1,764', publishedAt: '11-28', heat: 84, coverText: '12 个工具横评', color: '#3d4c3a' },
  w14: { likes: '6.7万', comments: '1,318', publishedAt: '11-27', heat: 78, coverText: '财报变口播', color: '#4a3f5c' },
  w15: { likes: '8.1万', comments: '2,911', publishedAt: '11-26', heat: 81, coverText: 'AI 与程序员', color: '#554433' },
  w16: { likes: '7.9万', comments: '1,486', publishedAt: '11-25', heat: 76, coverText: '旧笔记本跑模型', color: '#33505a' },
  w17: { likes: '13.6万', comments: '2,675', publishedAt: '11-30', heat: 90, coverText: '智能体替我上班', color: '#4f3c47' },
  w18: { likes: '16.8万', comments: '3,420', publishedAt: '11-29', heat: 94, coverText: '别只学提示词', color: '#3f4a33' },
  w19: { likes: '14.2万', comments: '2,208', publishedAt: '11-29', heat: 93, coverText: '一周 AI 大事', color: '#56432f' },
  w20: { likes: '5.4万', comments: '903', publishedAt: '11-24', heat: 72, coverText: '钱投给了谁', color: '#37414f' },
  w21: { likes: '19.6万', comments: '3,882', publishedAt: '11-30', heat: 97, coverText: '发布会速览', color: '#42394f' },
  w22: { likes: '10.3万', comments: '2,517', publishedAt: '11-28', heat: 87, coverText: '一个模板', color: '#31514b' },
  w23: { likes: '9.1万', comments: '1,662', publishedAt: '11-27', heat: 85, coverText: '4 个模型同题', color: '#3c4356' },
  w24: { likes: '', comments: '', publishedAt: '', heat: 71, coverText: '新卡拆解', color: '#44403a' },
  w25: { likes: '8.4万', comments: '1,930', publishedAt: '11-26', heat: 83, coverText: '活不过明年', color: '#4b3844' },
};

/** 热词不是“趋势标签”，每条都带来源类型、观察时间和判断依据。 */
export const hotWordSeeds: HotWord[] = [
  {
    id: 'hw1',
    word: 'AI 编程',
    sourceType: '平台热榜',
    platform: '抖音',
    observedAt: '2026-12-03',
    rank: 3,
    heat: '986 万',
    url: 'https://www.douyin.com/search/AI%E7%BC%96%E7%A8%8B',
    basis: '连续 3 天上榜，且同题作品卡 w13（12 个工具横评）热度 84，说明“横评 + 交付结果”结构还能迁移。',
  },
  {
    id: 'hw2',
    word: 'AI 视频',
    sourceType: '平台热榜',
    platform: '抖音',
    observedAt: '2026-12-03',
    rank: 7,
    heat: '612 万',
    url: 'https://www.douyin.com/search/AI%E8%A7%86%E9%A2%91',
    basis: '热度高但近 30 天同类发布密集；适合用“价格/成本”切口，不建议再做纯效果展示。',
  },
  {
    id: 'hw3',
    word: '智能体',
    sourceType: '搜索趋势',
    platform: '百度指数',
    observedAt: '2026-12-02',
    heat: '较上周 +38%',
    url: 'https://index.baidu.com/',
    basis: '搜索量上升来自“替我上班”类场景；作品卡 w17 已验证该钩子（热度 90），可复用任务实测结构。',
  },
  {
    id: 'hw4',
    word: 'AI 办公',
    sourceType: '作品卡归纳',
    platform: '作品池',
    observedAt: '2026-11-30',
    heat: '6 条相关作品',
    url: 'https://example.com/works/ai-office',
    basis: '作品池内 6 条相关作品中 4 条采用“工时账本”开场；但企业侧使用场景仍少，选题 4 建议从具体岗位切入。',
  },
  {
    id: 'hw5',
    word: '提示词',
    sourceType: '搜索趋势',
    platform: '小红书',
    observedAt: '2026-12-01',
    heat: '较上周 -12%',
    url: 'https://www.xiaohongshu.com/search_result?keyword=%E6%8F%90%E7%A4%BA%E8%AF%8D',
    basis: '热度下滑，观点层已被讲透；仅建议作为“横向对比”中的辅助素材，不建议单独成篇。',
  },
  {
    id: 'hw6',
    word: 'AI 绘画',
    sourceType: '平台热榜',
    platform: '抖音',
    observedAt: '2026-12-03',
    rank: 12,
    heat: '438 万',
    url: 'https://www.douyin.com/search/AI%E7%BB%98%E7%94%BB',
    basis: '模板化教程仍占主流，真机对比和成本账更有差异；可复用作品卡 w13 的横评结构。',
  },
  {
    id: 'hw7',
    word: '大模型价格',
    sourceType: '搜索趋势',
    platform: '百度指数',
    observedAt: '2026-12-02',
    heat: '较上周 +26%',
    url: 'https://index.baidu.com/',
    basis: '价格战每轮都有流量，适合“一张表看懂”的速览结构，注意区分 API 与订阅价。',
  },
  {
    id: 'hw8',
    word: '数字人',
    sourceType: '平台热榜',
    platform: '抖音',
    observedAt: '2026-12-01',
    rank: 18,
    heat: '327 万',
    url: 'https://www.douyin.com/search/%E6%95%B0%E5%AD%97%E4%BA%BA',
    basis: '同质化严重，除非有真实出镜对比或成本拆解，否则不建议跟。',
  },
  {
    id: 'hw9',
    word: 'AI 搜索',
    sourceType: '搜索趋势',
    platform: '小红书',
    observedAt: '2026-12-02',
    heat: '较上周 +19%',
    url: 'https://www.xiaohongshu.com/search_result?keyword=AI%E6%90%9C%E7%B4%A2',
    basis: '“替代搜索引擎”类标题疲劳，改从具体工作任务切入，避免泛泛而谈。',
  },
  {
    id: 'hw10',
    word: '具身智能',
    sourceType: '平台热榜',
    platform: 'B站',
    observedAt: '2026-11-30',
    rank: 9,
    heat: '215 万',
    url: 'https://search.bilibili.com/all?keyword=%E5%85%B7%E8%BA%AB%E6%99%BA%E8%83%BD',
    basis: '硬件画面门槛高，纯口播难以承接，更适合做资料整合与观点解读。',
  },
  {
    id: 'hw11',
    word: 'AI 陪伴',
    sourceType: '搜索趋势',
    platform: '抖音',
    observedAt: '2026-12-01',
    heat: '较上周 -8%',
    url: 'https://www.douyin.com/search/AI%E9%99%AA%E4%BC%B4',
    basis: '情绪向内容多，观点层已拥挤；可做产品横评中的辅助素材，不建议单独成篇。',
  },
  {
    id: 'hw12',
    word: '开源模型',
    sourceType: '作品卡归纳',
    platform: '作品池',
    observedAt: '2026-11-29',
    heat: '4 条相关作品',
    url: 'https://example.com/works/open-source-model',
    basis: '作品池内 4 条均为版本速览，缺少实测；本地部署实测仍是空位。',
  },
];
