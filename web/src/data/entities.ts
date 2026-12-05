// 新增实体契约：素材（F1 入库）与作品卡（F8 增改）。
// types.ts 是冻结契约，这里只新增实体，不改动其中的既有字段。
import type { Work } from './works';
import type { Draft, Template, TemplateId, Topic } from '../types';

export type Platform = '抖音' | '小红书' | 'B站' | '公众号' | '网页';

export type MaterialMetrics = {
  /** 播放/曝光，0 表示尚未解析 */
  views: number;
  likes: number;
  comments: number;
  shares: number;
};

export type Material = {
  id: string;
  /** 用户粘贴的原始链接（已从分享文案里提取） */
  url: string;
  /** 规范化链接，用于查重 */
  normalizedUrl: string;
  title: string;
  platform: Platform;
  author: string;
  /** YYYY-MM-DD，未知留空 */
  publishedAt: string;
  metrics: MaterialMetrics;
  note: string;
  createdAt: string;
};

export type FactorKey = 'heat' | 'fit' | 'fresh' | 'evidence' | 'cost';

export type Profile = {
  domain: string;
  audience: string;
  tone: string;
  banned: string[];
  /** 主发平台与分发优先级 */
  platforms: string[];
  /** 默认成片时长偏好，如 60–90 秒 */
  defaultDuration: string;
  /** 口播语速偏好 */
  speakingRate: string;
  /** 选题口味：偏新颖 / 均衡 / 偏稳妥 */
  taste: string;
  /** 对标账号，逗号分隔 */
  benchmarks: string;
  /** 更新节奏，如 每周 3 条 */
  cadence: string;
  /** 常用结尾动作 / 口头禅 */
  cta: string;
  /** 可支配的拍摄/剪辑资源，参与推荐理由 */
  resources: string;
  /** 单条内容最长可接受工时（分钟），0 表示不限制 */
  durationLimit: number;
  /** 各打分因子的权重，设置页滑块直接写这里 */
  weights: Record<FactorKey, number>;
};

export type TopicCluster = {
  id: string;
  title: string;
  materialIds: string[];
  note: string;
  createdAt: string;
  updatedAt?: string;
};

export type DecisionStatus = 'shoot' | 'skip' | 'off';

export type Decision = {
  id: string;
  clusterId: string;
  title: string;
  status: DecisionStatus;
  reason: string;
  /** ISO 时间，刷新后仍可查 */
  at: string;
};

export type ScriptStatus = 'draft' | 'scheduled' | 'shot';

/** 段落判断类型：已知事实 / 本脚本给出的建议 */
export type ParagraphKind = 'fact' | 'suggestion';

export type ParagraphMeta = {
  kind: ParagraphKind;
  /** 回指 topic.sources 的下标；未回指时留空 */
  sourceIndex?: number;
};

export type ScriptProject = {
  id: string;
  topic: Topic;
  templateId: TemplateId;
  sourceWorkId?: string;
  draft: Draft;
  initialDraft: Draft;
  /** 用户确认的最终版本快照，之后继续编辑不会覆盖它 */
  finalDraft?: Draft;
  finalizedAt?: string;
  /** 每个模板字段的判断类型与来源回指；key = TemplateField.key */
  paragraphMeta?: Record<string, ParagraphMeta>;
  /** 拍摄准备清单（人员与物料） */
  prep?: { crew: string; materials: string };
  status: ScriptStatus;
  scheduledDate?: string;
  /** 每周固定出现的示例计划：1 = 周一 … 7 = 周日 */
  recurringWeekday?: number;
  /** 发布后回填的点赞数；undefined 表示未回填，0 表示回填为 0 */
  likes?: number;
  createdAt: string;
  updatedAt: string;
};

/** 热词来源类型：平台热榜 / 搜索趋势 / 从已拆解作品里归纳 */
export type HotWordSourceType = '平台热榜' | '搜索趋势' | '作品卡归纳';

export type HotWord = {
  id: string;
  word: string;
  sourceType: HotWordSourceType;
  platform: string;
  /** 观察时间，YYYY-MM-DD */
  observedAt: string;
  /** 热榜排名，非热榜来源可留空 */
  rank?: number;
  /** 热度描述，如“986 万” */
  heat?: string;
  /** 出处链接，用于核对 */
  url: string;
  /** 判断依据：为什么值得跟，不能只写“很热” */
  basis: string;
};

export type AccountProfile = {
  nickname: string;
  bio: string;
  city: string;
  email: string;
  platforms: string[];
};

/** 画布上用户自建的连线 */
export type CanvasEdge = {
  id: string;
  from: string;
  to: string;
};

export type AppState = {
  account: AccountProfile;
  profile: Profile;
  materials: Material[];
  workCards: WorkCard[];
  templates: Template[];
  clusters: TopicCluster[];
  decisions: Decision[];
  projects: ScriptProject[];
  activeProjectId: string | null;
  /** 每周计划备注，key = 周一日期（YYYY-MM-DD） */
  weekPlans: Record<string, string>;
  /** 创作中台画布节点位置，key = 节点 id */
  canvasPositions: Record<string, { x: number; y: number }>;
  /** 创作中台画布自定义连线 */
  canvasEdges: CanvasEdge[];
};

export type WorkCard = Work & {
  /** 关联的素材 id；手动新建时为空 */
  materialId?: string;
  /** 拆解证据：截图/联系表位置、抽帧说明等 */
  evidence?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
};

// 账号设置的种子资料；演示环境没有真实登录，资料只保存在当前工作区。
export const accountSeed: AccountProfile = {
  nickname: '产品君',
  bio: '用可验证的结构，做可复用的内容。',
  city: '杭州',
  email: '',
  platforms: ['抖音', '公众号'],
};

// 种子素材来自作品卡里已经人工看过的两条原片，指标留 0 等解析。
export const materialSeeds: Material[] = [
  {
    id: 'm1',
    url: 'https://www.douyin.com/video/7713604428896472355',
    normalizedUrl: 'https://douyin.com/video/7713604428896472355',
    title: '盘点一周AI大事（11月29日）',
    platform: '抖音',
    author: '产品君',
    publishedAt: '2026-11-29',
    metrics: { views: 0, likes: 0, comments: 0, shares: 0 },
    note: '已拆成作品卡 w3；互动指标待解析回填',
    createdAt: '2026-12-02',
  },
  {
    id: 'm2',
    url: 'https://www.douyin.com/video/7711421978820889891',
    normalizedUrl: 'https://douyin.com/video/7711421978820889891',
    title: '黄仁勋回归的真相，超级智能的奇点时刻已至',
    platform: '抖音',
    author: '赛文乔伊',
    publishedAt: '',
    metrics: { views: 0, likes: 0, comments: 0, shares: 0 },
    note: '已拆成作品卡 w6；全静态截图 + 黄字',
    createdAt: '2026-12-02',
  },
];

// 用已入库素材建的示例分组，不是写死候选；可改名、移出素材或删除。
export const clusterSeeds: TopicCluster[] = [
  {
    id: 'c1',
    title: 'AI 周更盘点',
    materialIds: ['m1'],
    note: '用作品卡 w3 的素材建的分组，可作为话题示例',
    createdAt: '2026-12-02',
  },
];
