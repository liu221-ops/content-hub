export interface HealthStatus {
  status: 'ok';
  version: string;
  platform: string;
  nodeVersion: string;
  startedAt: string;
  listen: { host: string; port: number };
  lanAddresses: string[];
}

export interface PairedDevice {
  id: string;
  label: string;
  pairedAt: string;
}

export interface AccessStatus {
  lanEnabled: boolean;
  listenHost: string;
  port: number;
  localUrl: string;
  lanUrls: string[];
  primaryLanUrl: string | null;
  pairing: { code: string; expiresAt: string } | null;
  pairedDevices: PairedDevice[];
  tokenHint: string;
}

export interface EnvStatus {
  node: { version: string; ok: boolean };
  chrome: { path: string | null; source: string | null };
  ffmpeg: { path: string | null; source: string | null };
  python: { path: string | null; version: string | null };
  cdpPort: number;
  dataDir: string;
}

export interface Account {
  id: number;
  platform: string;
  platformId: string;
  name: string;
  url: string;
  followers: number | null;
  domain: string;
  source: string;
  baselineLikes: number | null;
  postsPerWeek: number | null;
  collectFreqPerDay: number;
  enabled: boolean;
  lastSuccessAt: string | null;
  createdAt: string;
}

export interface CollectRun {
  id: number;
  accountId: number | null;
  accountName: string | null;
  source: string;
  status: 'queued' | 'running' | 'success' | 'failed' | 'blocked';
  items: number;
  error: string | null;
  rawPath: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** 采集到的一条评论（挂在作品下） */
export interface CommentRecord {
  id: number;
  itemId: number;
  itemTitle: string | null;
  commentId: string;
  author: string;
  text: string;
  like: number | null;
  replyCount: number | null;
  publishedAt: string | null;
  firstSeenAt: string;
}

/** 采集到的一条私信 */
export interface DmRecord {
  id: number;
  messageId: string;
  conversationId: string;
  peerName: string;
  direction: 'in' | 'out' | 'unknown';
  text: string;
  sentAt: string | null;
  firstSeenAt: string;
}

/** 互动（评论/私信）采集概况 */
export interface InteractionSummary {
  comments: { total: number; today: number; lastSeenAt: string | null };
  dms: { total: number; today: number; lastSeenAt: string | null };
  lastRun: CollectRun | null;
}

export interface ItemMetrics {
  like: number | null;
  comment: number | null;
  collect: number | null;
  share: number | null;
}

export interface ItemDetailSnapshot {
  id: number;
  itemId: number;
  fetchedAt: string;
  source: 'card' | 'detail';
  title: string | null;
  publishedAt: string | null;
  metrics: ItemMetrics;
  coverUrl: string | null;
  playableUrl: string | null;
}

export interface MonitoringPolicy {
  windowDays: number;
  defaultPerDay: number;
  risingPerDay: number;
  hotPerDay: number;
}

export interface ContentItem {
  id: number;
  platform: string;
  platformId: string;
  accountId: number | null;
  accountName: string | null;
  title: string;
  text: string;
  url: string;
  coverUrl: string | null;
  publishedAt: string | null;
  isTop: boolean;
  lifecycle: string;
  isHot: boolean;
  monitorState: 'monitoring' | 'removed';
  monitorSince: string | null;
  monitorRemovedAt: string | null;
  monitorDaysLeft: number | null;
  cacheState: string;
  analysisState: string;
  firstSeenAt: string;
  lastSeenAt: string;
  baselineLikes: number | null;
  relativeHeat: number | null;
  artifacts: string[];
  metrics: ItemMetrics;
  detailFetchedAt: string | null;
}

export interface CollectorItem {
  id: string;
  kind: 'content_item';
  title: string;
  url: string;
  published_at?: string | null;
  content_type?: 'video' | 'image_text' | 'article';
  text?: string;
  cover_url?: string | null;
  is_top?: boolean;
  metrics?: ItemMetrics;
  account?: { platform_id: string; name?: string; url?: string };
}

export interface CollectorDocument {
  version: 1;
  fetched_at: string;
  items: CollectorItem[];
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  /** 说话人标识（只有在 ASR 开了说话人分离时才有，如 XingChenASR-Diarize） */
  speaker?: string | null;
  /** 这条时间码是真实的还是估算的（云 ASR 不返回分段时只能估算） */
  timing?: 'exact' | 'estimated';
}

export type AsrProviderId = 'whisper-cpp' | 'python' | 'cloud';

export interface Transcript {
  provider: AsrProviderId;
  language: string | null;
  segments: TranscriptSegment[];
  text: string;
}

export interface AnalysisSegment {
  label: string;
  start: number;
  end: number;
  note: string;
  /** 本段口播字数（由字幕逐条落位后统计，不估算） */
  chars?: number;
  /** 本段字数占全片口播字数的比例，0–1 */
  ratio?: number;
  /** 本段对应的原始字幕文本，用于回查原话 */
  quote?: string;
  /** 这段该配什么画面（拆解时依据文稿与画面实测写出） */
  shot?: string;
}

/** 商单判定：无 / 疑似 / 待确认。结论必须带证据 */
export interface CommercialVerdict {
  verdict: '无' | '疑似' | '待确认';
  /** 0–1，模型自评置信度 */
  confidence: number;
  /** 判断依据，必须引用材料里的具体内容 */
  evidence: string[];
  reason: string;
}

/** 可迁移性：这条视频的结构/手法能否被别的选题复用 */
export interface Transferability {
  /** 0–100 */
  score: number;
  level: '低' | '中' | '高';
  reasons: string[];
  /** 复用前需要具备的条件（素材、场景、资源） */
  requirements: string[];
}

/** 时间轴对齐表的一行：一个结构段 + 落在它区间内的各类信号 */
export interface TimelineRow {
  start: number;
  end: number;
  label: string;
  note: string;
  text: string;
  cuts: number;
  ocr: string[];
  energyAvg: number | null;
  energyPeak: number | null;
}

export interface Timeline {
  durationSec: number;
  signals: {
    transcript: number;
    cuts: number;
    ocr: number;
    energy: number;
    degraded: string[];
  };
  rows: TimelineRow[];
}

/** 一条校验结论 */
export interface ValidationItem {
  id: string;
  group: '素材校验' | '归位检查' | '合并检查' | '删改检查' | '换题检查' | '原文对应' | '改写比较' | '执行自检';
  status: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
  evidence: string[];
}

/** 画面类型归类结果 */
export interface ScreenTypeReport {
  dominant: string;
  distribution: { type: string; count: number; share: number }[];
  samples: { timeSec: number; type: string; note: string }[];
  model: string;
  checkedAt: string;
}

/** 逐层校验记录（讨论稿要求拆解单必须带） */
export interface ValidationRecord {
  checkedAt: string;
  items: ValidationItem[];
  summary: { pass: number; warn: number; fail: number; skip: number };
  /** 哪些结论来自规则、哪些来自模型，便于判断可信度 */
  method: { rules: string[]; model: string[] };
}

/** 口播统计：时间码是真是估算，以及不同说话人各说了多少字 */
export interface SpeechStats {
  timing: 'exact' | 'estimated' | 'mixed';
  exactSegments: number;
  estimatedSegments: number;
  /** 按说话人聚合；没有做说话人分离时只有一个条目 */
  speakers: { id: string; chars: number; share: number; segments: number }[];
  /** 是否做了说话人分离 */
  hasSpeakerSplit: boolean;
}

export interface AnalysisReportContent {
  summary: string;
  structure: string;
  hooks: string[];
  reversals: string[];
  cta: string | null;
  reusablePatterns: string[];
  adaptationSuggestions: string[];
  risks: string[];
  /** 商单判定；缺失表示本次没产出 */
  commercial?: CommercialVerdict | null;
  /** 可迁移性；缺失表示本次没产出 */
  transferability?: Transferability | null;
  /**
   * 结构分段（含每段字数、占比、原话）。
   * 之前只在内存里算出来喂给时间轴，没往报告里写，导致界面的
   * 「结构分段与篇幅」一直是空的——这里补上，报告才是完整拆解单。
   */
  segments?: AnalysisSegment[] | null;
  /** 时间轴对齐表 */
  timeline?: Timeline | null;
  /** 口播统计（时间码精度、说话人字数分布） */
  speech?: SpeechStats | null;
  /** 逐层校验记录 */
  validation?: ValidationRecord | null;
  /** 画面类型归类 */
  screenTypes?: ScreenTypeReport | null;
}

export interface FeatureDegradation {
  layer: string;
  reason: string;
}

export interface LocalFeatures {
  sceneCuts: { t: number; score: number }[];
  ocr: { t: number; text: string }[];
  energy: { t: number; rms: number }[];
  emotion: { t: number; label: string }[];
  cutsPerMinute: number;
  medianShotSeconds: number | null;
}

export interface AnalysisReportMeta {
  id: number;
  itemId: number;
  version: number;
  layers: string;
  status: 'complete' | 'partial';
  createdAt: string;
}

export interface AnalysisReport extends AnalysisReportMeta {
  transcript: Transcript | null;
  segments: AnalysisSegment[];
  report: AnalysisReportContent;
  features: LocalFeatures | null;
  degraded: FeatureDegradation[];
}

export interface AnalysisRun {
  id: number;
  itemId: number;
  itemTitle: string | null;
  source: string;
  status: 'queued' | 'running' | 'success' | 'failed';
  layers: string;
  error: string | null;
  durationMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export type ServerEvent =
  | { type: 'hello'; ts: string }
  | { type: 'status'; ts: string; dataAsOf?: string }
  | { type: 'collect.run'; ts: string; runId: number; accountId: number | null; status: string; message?: string }
  | { type: 'analysis.run'; ts: string; runId: number; itemId: number; status: string; layer?: string; message?: string }
  | { type: 'media.run'; ts: string; itemId: number; status: string; message?: string }
  | { type: 'detail.run'; ts: string; itemId: number; status: string; message?: string }
  | { type: 'host.guidance'; ts: string; action: string; message: string; status: 'waiting' | 'done' };
