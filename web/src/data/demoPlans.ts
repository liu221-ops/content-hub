import type { Draft, Layer, Motif, Source, TemplateId } from '../types';
import type { ScriptProject } from './entities';

type PlanSpec = {
  id: string;
  /** 1 = 周一 … 7 = 周日 */
  weekday: number;
  title: string;
  altTitles: [string, string];
  topicTitle: string;
  motif: Motif;
  layer: Layer;
  score: number;
  reason: string;
  estMinutes: number;
  templateId: TemplateId;
  sources: Source[];
  blocks: Record<string, string>;
  coverText: string;
  coverLayout: string;
  targetDuration: string;
  shots: { time: string; visual: string; line: string; caption: string }[];
  prep: { crew: string; materials: string };
};

/** 每周固定排期的示例任务；周一只做一周总结，周二到周四分别对应不同内容形态。 */
const planSpecs: PlanSpec[] = [
  {
    id: 'demo-plan-mon',
    weekday: 1,
    title: '任务：一周总结 文案',
    altTitles: ['一周 AI 大事，7 条讲完', '这周 AI 圈只发生了 7 件事'],
    topicTitle: '一周 AI 大事总结',
    motif: '行业事件',
    layer: '资讯',
    score: 88,
    reason: '周更固定选题，信息密度高，适合用清单结构快速交付',
    estMinutes: 35,
    templateId: 'list_roundup',
    sources: [
      { title: '本周 AI 新闻汇总', url: 'https://www.example.com/weekly-ai', platform: '网页' },
    ],
    blocks: {
      hook: '这周 AI 圈只发生了 7 件事',
      items: 'OpenAI 发布新的推理模型\nGemini CLI 更新批量任务\n比特币单周回撤 12%\n三家大厂开源智能体框架\nAI 视频工具上线口型同步\n国内算力价格继续下探\n监管草案进入征求意见',
      ending: '下周重点看智能体落地和算力价格。',
    },
    coverText: '一周 AI 大事 · 7 条',
    coverLayout: '左侧竖排 01–07 数字，右侧放本周最大新闻截图，字幕压在截图下缘',
    targetDuration: '60 秒',
    shots: [
      { time: '00:00–00:06', visual: '正面口播，背景是本周新闻墙', line: '这周 AI 圈只发生了 7 件事', caption: '7 件事' },
      { time: '00:06–00:42', visual: '每条一张截图，硬切', line: '逐条念结论，每条 5 秒', caption: '01–07 条目' },
      { time: '00:42–00:60', visual: '回到正面口播', line: '下周重点看智能体和算力', caption: '下周重点' },
    ],
    prep: { crew: '出镜 1 人 · 剪辑 1 人', materials: '新闻截图 7 张、提词器、补光灯' },
  },
  {
    id: 'demo-plan-tue',
    weekday: 2,
    title: '文案：Gemini 的 agr cli 用法',
    altTitles: ['一行命令跑完 Gemini CLI', 'Gemini CLI 到底该怎么用'],
    topicTitle: 'Gemini CLI 实测',
    motif: '工具实测',
    layer: '方法',
    score: 84,
    reason: '工具类搜索需求稳定，命令行演示有强证据画面',
    estMinutes: 50,
    templateId: 'single_feature_test',
    sources: [
      { title: 'Gemini CLI 官方文档', url: 'https://www.example.com/gemini-cli', platform: '网页' },
    ],
    blocks: {
      hook: '一行命令跑完整个流程',
      task: '用 Gemini CLI 在本地批量整理一周素材，并生成可直接拍摄的脚本目录',
      evidence: '终端执行结果\n生成的 markdown 目录结构\n批量任务耗时对比',
      pitfall: '首次登录要走 OAuth，网络不稳时容易卡在授权页',
      cta: '命令清单放在评论区，自取',
    },
    coverText: 'Gemini CLI · 一行命令',
    coverLayout: '左侧大字命令，右侧终端截图，红框标出执行结果',
    targetDuration: '75 秒',
    shots: [
      { time: '00:00–00:07', visual: '屏幕录制，终端窗口全屏', line: '一行命令，跑完整个流程', caption: '一行命令' },
      { time: '00:07–00:30', visual: '输入命令并回车，加速 2 倍', line: '把一周素材丢进去，让它自己整理', caption: '批量整理' },
      { time: '00:30–00:55', visual: '展示生成目录，逐项点开', line: '目录、标题、分镜都出来了', caption: '生成结果' },
      { time: '00:55–01:15', visual: '回到摄像头', line: '坑在授权，不在命令', caption: '踩坑提醒' },
    ],
    prep: { crew: '出镜 1 人 · 录屏 1 人', materials: '终端录屏、麦克风、命令清单截图' },
  },
  {
    id: 'demo-plan-wed',
    weekday: 3,
    title: '剧本和分镜：Step 5 免费使用',
    altTitles: ['Step 5 免费版够不够用', '5 分钟做完一条分镜稿'],
    topicTitle: 'Step 5 免费额度实测',
    motif: '产品发布',
    layer: '解读',
    score: 81,
    reason: '免费额度是明确利益点，适合效果前置结构',
    estMinutes: 45,
    templateId: 'effect_first',
    sources: [
      { title: 'Step 5 产品页', url: 'https://www.example.com/step5', platform: '网页' },
    ],
    blocks: {
      result: '5 分钟做完一条能直接拍的分镜稿',
      numbers: '原来 40 分钟 → 现在 5 分钟',
      steps: '输入主题和时长\n选择结构模板\n自动生成分镜表\n导出拍摄清单',
      cost: '复杂运镜仍需手改，免费额度每天有限',
      cta: '模板在主页置顶，直接抄',
    },
    coverText: 'Step 5 · 免费够用吗',
    coverLayout: '上半屏放成品分镜表，下半屏放计时器，右侧角标写“免费”',
    targetDuration: '70 秒',
    shots: [
      { time: '00:00–00:08', visual: '直接给成品分镜表', line: '5 分钟，做完一条分镜稿', caption: '先看成品' },
      { time: '00:08–00:20', visual: '计时器与操作界面同屏', line: '原来要 40 分钟，现在 5 分钟', caption: '工时账本' },
      { time: '00:20–00:50', visual: '四步操作录屏，加速', line: '输入主题、选模板、生成、导出', caption: '四步' },
      { time: '00:50–01:10', visual: '回到摄像头', line: '免费额度有限，复杂运镜还得手改', caption: '代价与限制' },
    ],
    prep: { crew: '出镜 1 人 · 剪辑 1 人', materials: '分镜表截图、计时器录屏、产品界面' },
  },
  {
    id: 'demo-plan-thu',
    weekday: 4,
    title: '热点跟踪：比特币危险了',
    altTitles: ['比特币这轮下跌不一样', '比特币的危险信号出现了吗'],
    topicTitle: '比特币回调风险',
    motif: '观点争论',
    layer: '观点',
    score: 86,
    reason: '热点争议强，静态截图即可完成，适合当天跟进',
    estMinutes: 55,
    templateId: 'screenshot_opinion',
    sources: [
      { title: '交易所余额数据', url: 'https://www.example.com/btc-exchange', platform: '网页' },
      { title: 'ETF 资金流向', url: 'https://www.example.com/btc-etf', platform: '网页' },
    ],
    blocks: {
      hook: '比特币这轮下跌不一样',
      thesis: '杠杆清算才是主因，不是长期资金撤退',
      evidence: '交易所余额快速上升｜来源链接\nETF 连续三日净流出｜来源链接\n永续资金费率转负｜来源链接',
      counter: '长期持有者地址仍在增持，说明筹码没有大规模换手',
      ending: '短线风险高，但长期逻辑暂时没变。',
    },
    coverText: '比特币危险了吗',
    coverLayout: '红色下跌曲线铺底，标题压在上方，右下角放三张数据截图缩略',
    targetDuration: '80 秒',
    shots: [
      { time: '00:00–00:08', visual: 'K 线下跌画面，红字标题', line: '比特币这轮下跌不一样', caption: '危险信号' },
      { time: '00:08–00:45', visual: '三张数据截图依次推近', line: '余额、ETF、资金费率，三个信号', caption: '三条证据' },
      { time: '00:45–01:10', visual: '反方观点截图', line: '但长期持有者还在增持', caption: '反方论点' },
      { time: '01:10–01:20', visual: '回到纯色背景收口', line: '短线谨慎，长期逻辑没变', caption: '带条件的结论' },
    ],
    prep: { crew: '不出镜 · 剪辑 1 人', materials: '行情截图 3 张、数据来源链接、红黑字幕模板' },
  },
];

function startOfWeek(date: Date): Date {
  const copy = new Date(date);
  const offset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - offset);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function toDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function cloneDraft(draft: Draft): Draft {
  return JSON.parse(JSON.stringify(draft)) as Draft;
}

/** 把示例周更任务补进工作区；已存在的按用户数据保留，不覆盖 */
export function withDemoPlans(projects: ScriptProject[]): ScriptProject[] {
  const known = new Set(projects.map((project) => project.id));
  if (planSpecs.every((spec) => known.has(spec.id))) return projects;
  const monday = startOfWeek(new Date());
  const timestamp = new Date().toISOString();
  const demos = planSpecs
    .filter((spec) => !known.has(spec.id))
    .map((spec) => {
      const topic = {
        id: `demo-topic-${spec.id}`,
        title: spec.topicTitle,
        score: spec.score,
        reason: spec.reason,
        motif: spec.motif,
        layer: spec.layer,
        sources: spec.sources,
        estMinutes: spec.estMinutes,
        suggestedTemplate: spec.templateId,
      };
      const draft: Draft = {
        topicId: topic.id,
        templateId: spec.templateId,
        titles: [spec.title, spec.altTitles[0], spec.altTitles[1]],
        selectedTitle: 0,
        blocks: spec.blocks,
        coverText: spec.coverText,
        coverLayout: spec.coverLayout,
        targetDuration: spec.targetDuration,
        shots: spec.shots.map((shot, index) => ({ id: `${spec.id}-shot-${index + 1}`, ...shot })),
      };
      const project: ScriptProject = {
        id: spec.id,
        topic,
        templateId: spec.templateId,
        draft,
        initialDraft: cloneDraft(draft),
        status: 'scheduled',
        scheduledDate: toDateKey(addDays(monday, spec.weekday - 1)),
        recurringWeekday: spec.weekday,
        createdAt: timestamp,
        updatedAt: timestamp,
        prep: spec.prep,
      };
      return project;
    });
  return [...projects, ...demos];
}
