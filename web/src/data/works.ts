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
];

export const workStats = {
  total: works.length,
  sponsored: works.filter((w) => w.sponsored !== 'no').length,
  zeroShot: works.filter((w) => w.zeroShot).length,
  reusable: works.filter((w) => w.transferability >= 4).length,
};
