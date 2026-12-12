// 全部类型定义。AI 实现时严格按此，不要增删字段。

/** 模板 id：内置 5 个 + 用户新建（custom_ 前缀），故用 string 承载 */
export type TemplateId = string;

export type Motif =
  | '工具实测' | '产品发布' | '行业事件' | '教程方法'
  | '观点争论' | '人物团队' | '翻车复盘' | '横向对比';

export type Layer = '资讯' | '解读' | '方法' | '观点' | '预测';

export type Source = {
  title: string;
  url: string;
  platform: '公众号' | '抖音' | '小红书' | 'B站' | '网页';
};

export type Topic = {
  id: string;
  title: string;
  /** 0–100，界面按分数降序 */
  score: number;
  /** 一句话"为什么可能爆"，必须来自打分因子，不许是"因为这个话题很热" */
  reason: string;
  motif: Motif;
  layer: Layer;
  sources: Source[];
  /** 预计人工耗时（分钟） */
  estMinutes: number;
  suggestedTemplate: TemplateId;
  /** true 时卡片右上角显示"可能商单"灰标，仅作提示 */
  sponsoredRisk?: boolean;
};

export type FieldType = 'text' | 'textarea' | 'list';

/** 案主要求的四类内容骨架；一个执行结构可同时服务多个骨架 */
export type ContentSkeleton = '快讯速评' | '深度拆解' | '工具实测' | '观点对垒';

export type TemplateField = {
  key: string;
  label: string;
  type: FieldType;
  /** 字数下限/上限，按中文字符计 */
  min?: number;
  max?: number;
  required?: boolean;
  hint?: string;
};

export type Template = {
  id: TemplateId;
  name: string;
  desc: string;
  /** 适用于哪些平台形态 */
  platforms: string[];
  /** 对应的内容骨架，缺省表示未归类 */
  skeletons?: ContentSkeleton[];
  fields: TemplateField[];
};

export type ShootingShot = {
  id: string;
  time: string;
  visual: string;
  line: string;
  caption: string;
  /** 用户自定义列的内容，key = 自定义列 id */
  extras?: Record<string, string>;
};

/** 用户为分镜表追加的自定义列 */
export type ShotColumn = {
  id: string;
  label: string;
};

export type Draft = {
  topicId: string;
  templateId: TemplateId;
  /** 3 版标题，选中的是 titles[selectedTitle] */
  titles: [string, string, string];
  selectedTitle: number;
  /** key = TemplateField.key */
  blocks: Record<string, string>;
  coverText?: string;
  /** 封面构图说明：主体、文字位置、截图/字幕摆放 */
  coverLayout?: string;
  targetDuration?: string;
  shots?: ShootingShot[];
  /** 用户追加的分镜表自定义列 */
  shotColumns?: ShotColumn[];
};

export type SkipReason = '撞题' | '不够热' | '做不动' | '不感兴趣';

export type Page = 'today' | 'works' | 'analysis' | 'methods' | 'generate' | 'collection' | 'drafts' | 'editor' | 'calendar' | 'settings' | 'studio';
