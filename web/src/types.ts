// 全部类型定义。AI 实现时严格按此，不要增删字段。

export type TemplateId =
  | 'single_feature_test'   // 单功能实测线
  | 'list_roundup'          // 清单速览
  | 'prompt_card'           // 提示词卡三段式
  | 'screenshot_opinion'    // 截图观点片
  | 'effect_first';         // 效果前置 + 工时账本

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
  fields: TemplateField[];
};

export type ShootingShot = {
  id: string;
  time: string;
  visual: string;
  line: string;
  caption: string;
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
  targetDuration?: string;
  shots?: ShootingShot[];
};

export type SkipReason = '撞题' | '不够热' | '做不动' | '不感兴趣';

export type Page = 'today' | 'works' | 'editor' | 'calendar' | 'settings';
