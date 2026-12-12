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
