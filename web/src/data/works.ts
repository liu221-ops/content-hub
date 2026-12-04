// 真实拆解结果：11 条视频，全部下载、抽帧、看过首帧和 12 格联系表。
// 指标来自解析接口，切镜/中位镜头来自 ffmpeg，钩子与可迁移性为人工判定。
import type { TemplateId } from '../types';

export type Work = {
  id: string;
  account: string;
  followers: string;
  title: string;
  url: string;
  durationS: number;
  cutsPerMin: number;
  medianShotS: number;
  pacing: '快' | '中' | '慢';
  hookType: string;
  motif: string;
  layer: string;
  sponsored: 'no' | 'yes' | 'suspected';
  sponsor?: string;
  /** 1–5，越高越值得抄 */
  transferability: number;
  summary: string;
  /** 对应哪个模板；null 表示学不了 */
  templateId: TemplateId | null;
  /** 素材零成本（截图/录屏即可） */
  zeroShot: boolean;
  /** true = 演示样本，标题与指标为示意数据，非真实拆解 */
  demo?: boolean;
};

export const works: Work[] = [
  {
    id: 'w1', account: 'Ksr桑', followers: '36.3万',
    title: '0基础，教你“弯道超车”做出电影感AI视频',
    url: 'https://www.douyin.com/video/7712687858431069478',
    durationS: 797, cutsPerMin: 13.1, medianShotS: 2.7, pacing: '中',
    hookType: '反常识断言', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 4,
    summary: '用一句否定常识开场，再靠成品画面反复兑现；可以压到 60–90 秒复用',
    templateId: 'single_feature_test', zeroShot: false,
  },
  {
    id: 'w2', account: '秋芝2046', followers: '161.4万',
    title: '小豆实测！你要有私人助理了',
    url: 'https://www.douyin.com/video/7712903004462009663',
    durationS: 361, cutsPerMin: 11.0, medianShotS: 3.4, pacing: '中',
    hookType: '身份点名', motif: '工具实测', layer: '解读',
    sponsored: 'suspected', sponsor: '疑似同批投放', transferability: 4,
    summary: '只用一个场景功能（代打电话）串全场，是「单功能实测线」的样板',
    templateId: 'single_feature_test', zeroShot: false,
  },
  {
    id: 'w3', account: '产品君', followers: '49.4万',
    title: '盘点一周AI大事（11月29日）',
    url: 'https://www.douyin.com/video/7713604428896472355',
    durationS: 207, cutsPerMin: 26.4, medianShotS: 0.8, pacing: '快',
    hookType: '数字冲击', motif: '行业事件', layer: '资讯',
    sponsored: 'no', transferability: 5,
    summary: '最低成本的清单式周报：9 条 × 6 秒 × 1 句结论，可无限复制',
    templateId: 'list_roundup', zeroShot: true,
  },
  {
    id: 'w4', account: '科技美学', followers: '208.8万',
    title: '#iPhoneDuo #苹果折叠屏 真机现场体验',
    url: 'https://www.douyin.com/video/7686504242143661322',
    durationS: 1102, cutsPerMin: 4.4, medianShotS: 6.0, pacing: '慢',
    hookType: '结果前置', motif: '产品发布', layer: '资讯',
    sponsored: 'suspected', transferability: 2,
    summary: '转发全靠“我先摸到真机”，结构可学、资源不可学',
    templateId: null, zeroShot: false,
  },
  {
    id: 'w5', account: '林亦LYi', followers: '90.9万',
    title: 'AI个人助理真的来了！小豆实测！',
    url: 'https://www.douyin.com/video/7712296967694585097',
    durationS: 172, cutsPerMin: 20.9, medianShotS: 2.5, pacing: '中',
    hookType: '身份点名', motif: '工具实测', layer: '解读',
    sponsored: 'suspected', sponsor: '疑似同批投放', transferability: 4,
    summary: '拿自己的羞耻弱点当钩子（怕打电话），共鸣先于测评',
    templateId: 'single_feature_test', zeroShot: false,
  },
  {
    id: 'w6', account: '赛文乔伊', followers: '70.6万',
    title: '黄仁勋回归的真相，超级智能的奇点时刻已至',
    url: 'https://www.douyin.com/video/7711421978820889891',
    durationS: 131, cutsPerMin: 9.6, medianShotS: 5.3, pacing: '慢',
    hookType: '悬念缺口', motif: '行业事件', layer: '解读',
    sponsored: 'no', transferability: 4,
    summary: '全静态截图 + 黄字 + 来源标注，零拍摄做出 3.8 万转发',
    templateId: 'screenshot_opinion', zeroShot: true,
  },
  {
    id: 'w7', account: '杨竹筠', followers: '97.4万',
    title: '用AI看清自己，少走十年弯路',
    url: 'https://www.douyin.com/video/7712824692084799354',
    durationS: 138, cutsPerMin: 7.4, medianShotS: 7.3, pacing: '慢',
    hookType: '反常识断言', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 5,
    summary: '三段提示词做成可截图卡，收藏/赞 ≈ 0.79 的结构性收藏品',
    templateId: 'prompt_card', zeroShot: true,
  },
  {
    id: 'w8', account: '朋克周', followers: '68.7万',
    title: '这届打工人太野了，开始反向用AI改造公司',
    url: 'https://www.douyin.com/video/7712302089153662248',
    durationS: 143, cutsPerMin: 32.2, medianShotS: 1.5, pacing: '快',
    hookType: '反常识断言', motif: '工具实测', layer: '解读',
    sponsored: 'yes', sponsor: '某 AI 产品', transferability: 3,
    summary: '案例群像 + 官方大屏素材，商单；广度是靠预算买来的',
    templateId: null, zeroShot: false,
  },
  {
    id: 'w9', account: '晓辉博士', followers: '52.8万',
    title: '拆解5个经典Harness，我最近在学着搓自己的',
    url: 'https://www.douyin.com/video/7713151570090659072',
    durationS: 465, cutsPerMin: 0, medianShotS: 465, pacing: '慢',
    hookType: '无钩子（“Hello”）', motif: '横向对比', layer: '观点',
    sponsored: 'no', transferability: 1,
    summary: '一镜到底 7 分半，靠本人认知存量，不能抄',
    templateId: null, zeroShot: false,
  },
  {
    id: 'w10', account: '小白debug', followers: '46.7万',
    title: 'ES是什么 Lucene是什么',
    url: 'https://www.douyin.com/video/7383126019902901504',
    durationS: 640, cutsPerMin: 0.3, medianShotS: 249, pacing: '慢',
    hookType: '悬念缺口', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 3,
    summary: '10 分钟动画课件，教学完整但不在短视频结构里',
    templateId: null, zeroShot: false,
  },
  {
    id: 'w11', account: '老麦的工具库', followers: '52.5万',
    title: '当我把AI工具测评PPT，做成了一场发布会的效果',
    url: 'https://www.douyin.com/video/7711590518265842994',
    durationS: 174, cutsPerMin: 9.7, medianShotS: 2.5, pacing: '中',
    hookType: '反常识断言', motif: '工具实测', layer: '方法',
    sponsored: 'yes', sponsor: '某 AI 产品', transferability: 3,
    summary: '效果前置 + 工时账本的纯方法骨架，但成片靠品牌 AI 素材库',
    templateId: 'effect_first', zeroShot: false,
  },
  // 以下 14 条为演示样本：标题、账号与指标为示意数据，用于扩充作品池观察排布与对比，不代表真实拆解结论。
  {
    id: 'w12', account: '数字生命卡兹克', followers: '78.2万',
    title: '我把 Claude Code 接进工作流，一周后回不去了',
    url: 'https://www.douyin.com/search/Claude%20Code%20%E5%B7%A5%E4%BD%9C%E6%B5%81',
    durationS: 186, cutsPerMin: 14.6, medianShotS: 2.4, pacing: '快',
    hookType: '反常识断言', motif: '工具实测', layer: '方法',
    sponsored: 'no', transferability: 5,
    summary: '把 AI 编程工具塞进真实工作流，用一周前后的时间账说明留不留',
    templateId: 'single_feature_test', zeroShot: true, demo: true,
  },
  {
    id: 'w13', account: '歸藏', followers: '42.6万',
    title: '测了 12 个 AI 视频工具，只有 3 个能直接用',
    url: 'https://www.douyin.com/search/AI%E8%A7%86%E9%A2%91%E5%B7%A5%E5%85%B7%E6%B5%8B%E8%AF%84',
    durationS: 214, cutsPerMin: 18.3, medianShotS: 1.9, pacing: '快',
    hookType: '数字冲击', motif: '横向对比', layer: '解读',
    sponsored: 'no', transferability: 4,
    summary: '大样本横评先给结论再逐个给证据，适合压缩成 3 个档位',
    templateId: 'single_feature_test', zeroShot: true, demo: true,
  },
  {
    id: 'w14', account: '一泽Eze', followers: '26.8万',
    title: '用 AI 把一份财报读成 3 分钟口播',
    url: 'https://www.douyin.com/search/AI%20%E8%AF%BB%E8%B4%A2%E6%8A%A5',
    durationS: 163, cutsPerMin: 11.2, medianShotS: 3.1, pacing: '中',
    hookType: '结果前置', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 5,
    summary: '先给成片效果，再回放提问与摘取过程，模板可迁移到任何长文档',
    templateId: 'effect_first', zeroShot: true, demo: true,
  },
  {
    id: 'w15', account: '向阳乔木', followers: '19.4万',
    title: 'AI 编程不是替代程序员，是替代不会用 AI 的程序员',
    url: 'https://www.douyin.com/search/AI%E7%BC%96%E7%A8%8B%E6%9B%BF%E4%BB%A3%E7%A8%8B%E5%BA%8F%E5%91%98',
    durationS: 148, cutsPerMin: 8.1, medianShotS: 5.6, pacing: '中',
    hookType: '反常识断言', motif: '观点争论', layer: '观点',
    sponsored: 'no', transferability: 3,
    summary: '一句反常识观点撑全场，靠行业例子补论证，适合改成截图观点片',
    templateId: 'screenshot_opinion', zeroShot: true, demo: true,
  },
  {
    id: 'w16', account: '赛博禅心', followers: '33.1万',
    title: '本地跑大模型，一台旧笔记本就够了',
    url: 'https://www.douyin.com/search/%E6%9C%AC%E5%9C%B0%E8%B7%91%E5%A4%A7%E6%A8%A1%E5%9E%8B',
    durationS: 197, cutsPerMin: 9.4, medianShotS: 4.2, pacing: '中',
    hookType: '身份点名', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 4,
    summary: '低门槛设备 + 可复现步骤，评论区高收藏，属于典型工具型教程',
    templateId: 'single_feature_test', zeroShot: true, demo: true,
  },
  {
    id: 'w17', account: '大雨AI', followers: '55.7万',
    title: '智能体替我上完了三天班',
    url: 'https://www.douyin.com/search/%E6%99%BA%E8%83%BD%E4%BD%93%E6%9B%BF%E6%88%91%E4%B8%8A%E7%8F%AD',
    durationS: 152, cutsPerMin: 21.7, medianShotS: 1.7, pacing: '快',
    hookType: '结果前置', motif: '工具实测', layer: '解读',
    sponsored: 'suspected', sponsor: '疑似工具方投放', transferability: 4,
    summary: '把三天的任务压缩成可展示的自动流程，钩子强但需要真实任务支撑',
    templateId: 'effect_first', zeroShot: false, demo: true,
  },
  {
    id: 'w18', account: '康纳AI', followers: '88.9万',
    title: '别再学提示词了，先学怎么描述任务',
    url: 'https://www.douyin.com/search/%E6%8F%90%E7%A4%BA%E8%AF%8D%E6%80%8E%E4%B9%88%E5%86%99',
    durationS: 134, cutsPerMin: 7.8, medianShotS: 6.4, pacing: '慢',
    hookType: '反常识断言', motif: '观点争论', layer: '观点',
    sponsored: 'no', transferability: 4,
    summary: '否定流行做法再给替代框架，适合做成三段式卡片收藏品',
    templateId: 'prompt_card', zeroShot: true, demo: true,
  },
  {
    id: 'w19', account: 'AI进化论', followers: '64.3万',
    title: '一周 AI 大事：这 5 个更新真的会影响你',
    url: 'https://www.douyin.com/search/%E4%B8%80%E5%91%A8AI%E5%A4%A7%E4%BA%8B',
    durationS: 188, cutsPerMin: 24.5, medianShotS: 0.9, pacing: '快',
    hookType: '数字冲击', motif: '行业事件', layer: '资讯',
    sponsored: 'no', transferability: 5,
    summary: '清单式周报，用筛选标准区分“与你有关”和“只是热闹”',
    templateId: 'list_roundup', zeroShot: true, demo: true,
  },
  {
    id: 'w20', account: '甲子光年', followers: '121.5万',
    title: '具身智能融资潮，钱到底投给了谁',
    url: 'https://www.douyin.com/search/%E5%85%B7%E8%BA%AB%E6%99%BA%E8%83%BD%E8%9E%8D%E8%B5%84',
    durationS: 243, cutsPerMin: 5.2, medianShotS: 9.1, pacing: '慢',
    hookType: '悬念缺口', motif: '行业事件', layer: '解读',
    sponsored: 'no', transferability: 2,
    summary: '靠融资数据库和行业人脉支撑，结构与观点可学、素材不可学',
    templateId: 'screenshot_opinion', zeroShot: true, demo: true,
  },
  {
    id: 'w21', account: '量子位', followers: '203.4万',
    title: 'OpenAI 发布会 10 分钟速览：真正新增的只有 3 个',
    url: 'https://www.douyin.com/search/OpenAI%20%E5%8F%91%E5%B8%83%E4%BC%9A',
    durationS: 176, cutsPerMin: 16.9, medianShotS: 2.1, pacing: '快',
    hookType: '数字冲击', motif: '产品发布', layer: '资讯',
    sponsored: 'no', transferability: 4,
    summary: '发布会速览的减法思路：只留对普通用户有感知的更新',
    templateId: 'list_roundup', zeroShot: true, demo: true,
  },
  {
    id: 'w22', account: '李继刚', followers: '15.9万',
    title: '一个提示词模板，让模型输出稳定 10 倍',
    url: 'https://www.douyin.com/search/%E6%8F%90%E7%A4%BA%E8%AF%8D%E6%A8%A1%E6%9D%BF',
    durationS: 142, cutsPerMin: 6.6, medianShotS: 8.2, pacing: '慢',
    hookType: '数字冲击', motif: '教程方法', layer: '方法',
    sponsored: 'no', transferability: 5,
    summary: '模板本体就是内容，三段截图即可交付，收藏率高的结构',
    templateId: 'prompt_card', zeroShot: true, demo: true,
  },
  {
    id: 'w23', account: '大模型扫地僧', followers: '47.2万',
    title: '同一个需求交给 4 个模型，结果差得离谱',
    url: 'https://www.douyin.com/search/AI%E6%A8%A1%E5%9E%8B%E5%AF%B9%E6%AF%94',
    durationS: 205, cutsPerMin: 19.8, medianShotS: 1.6, pacing: '快',
    hookType: '反常识断言', motif: '横向对比', layer: '方法',
    sponsored: 'no', transferability: 4,
    summary: '同题横评自带胜负悬念，首帧同屏四个结果即可留住人',
    templateId: 'single_feature_test', zeroShot: true, demo: true,
  },
  {
    id: 'w24', account: '老石谈芯', followers: '39.6万',
    title: '英伟达新卡到底强在哪，拆开讲',
    url: 'https://www.douyin.com/search/%E8%8B%B1%E4%BC%9F%E8%BE%BE%E6%96%B0%E5%8D%A1',
    durationS: 268, cutsPerMin: 7.3, medianShotS: 6.8, pacing: '中',
    hookType: '悬念缺口', motif: '产品发布', layer: '解读',
    sponsored: 'suspected', transferability: 2,
    summary: '硬件拆解靠专业积累，信息密度高但复刻门槛也高',
    templateId: null, zeroShot: false, demo: true,
  },
  {
    id: 'w25', account: 'AI产品榜', followers: '28.3万',
    title: '这 3 个 AI 产品，可能活不过明年',
    url: 'https://www.douyin.com/search/AI%E4%BA%A7%E5%93%81%E9%A2%84%E6%B5%8B',
    durationS: 159, cutsPerMin: 10.4, medianShotS: 3.6, pacing: '中',
    hookType: '反常识断言', motif: '观点争论', layer: '预测',
    sponsored: 'no', transferability: 3,
    summary: '预测型观点需要给出可验证条件，否则只剩余情绪价值',
    templateId: 'screenshot_opinion', zeroShot: true, demo: true,
  },
];

export const workStats = {
  total: works.length,
  sponsored: works.filter((w) => w.sponsored !== 'no').length,
  zeroShot: works.filter((w) => w.zeroShot).length,
  reusable: works.filter((w) => w.transferability >= 4).length,
};
