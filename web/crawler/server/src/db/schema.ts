import type { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  platform_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  followers INTEGER,
  domain TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  baseline_likes REAL,
  posts_per_week REAL,
  collect_freq_per_day REAL NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_success_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(platform, platform_id)
);

CREATE TABLE IF NOT EXISTS collect_run (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  items INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  raw_path TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS content_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  platform_id TEXT NOT NULL,
  account_id INTEGER,
  content_type TEXT NOT NULL DEFAULT 'video',
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  published_at TEXT,
  is_top INTEGER NOT NULL DEFAULT 0,
  lifecycle TEXT NOT NULL DEFAULT 'normal',
  cache_state TEXT NOT NULL DEFAULT 'none',
  analysis_state TEXT NOT NULL DEFAULT 'none',
  media_path TEXT,
  monitor_state TEXT NOT NULL DEFAULT 'monitoring',
  monitor_since TEXT,
  monitor_removed_at TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  UNIQUE(platform, platform_id)
);

CREATE TABLE IF NOT EXISTS item_detail_snapshot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  fetched_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'detail',
  title TEXT,
  published_at TEXT,
  like_count INTEGER,
  comment_count INTEGER,
  collect_count INTEGER,
  share_count INTEGER,
  cover_url TEXT,
  playable_url TEXT
);

CREATE TABLE IF NOT EXISTS setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifact (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(item_id, kind)
);

CREATE TABLE IF NOT EXISTS llm_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  endpoint_name TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  item_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_comment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  platform TEXT NOT NULL DEFAULT 'douyin',
  comment_id TEXT NOT NULL,
  parent_id TEXT,
  author TEXT NOT NULL DEFAULT '',
  author_id TEXT,
  text TEXT NOT NULL DEFAULT '',
  like_count INTEGER,
  reply_count INTEGER,
  published_at TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  UNIQUE(platform, comment_id)
);

CREATE TABLE IF NOT EXISTS dm_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL DEFAULT 'douyin',
  message_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL DEFAULT '',
  peer_name TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL DEFAULT 'unknown',
  text TEXT NOT NULL DEFAULT '',
  sent_at TEXT,
  first_seen_at TEXT NOT NULL,
  UNIQUE(platform, message_id)
);

CREATE TABLE IF NOT EXISTS analysis_run (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL,
  layers TEXT NOT NULL DEFAULT 'L0',
  error TEXT,
  duration_ms INTEGER,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS analysis_report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  layers TEXT NOT NULL,
  status TEXT NOT NULL,
  transcript_json TEXT,
  segments_json TEXT,
  report_json TEXT,
  features_json TEXT,
  degraded_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(item_id, version)
);

CREATE INDEX IF NOT EXISTS idx_item_account ON content_item(account_id);
CREATE INDEX IF NOT EXISTS idx_detail_snapshot_item ON item_detail_snapshot(item_id, fetched_at);
CREATE INDEX IF NOT EXISTS idx_run_account ON collect_run(account_id, started_at);
CREATE INDEX IF NOT EXISTS idx_artifact_item ON artifact(item_id);
CREATE INDEX IF NOT EXISTS idx_llm_usage_role ON llm_usage(role, created_at);
CREATE INDEX IF NOT EXISTS idx_analysis_run_item ON analysis_run(item_id, started_at);
CREATE INDEX IF NOT EXISTS idx_analysis_report_item ON analysis_report(item_id, version);
CREATE INDEX IF NOT EXISTS idx_comment_item ON item_comment(item_id, like_count DESC);
CREATE INDEX IF NOT EXISTS idx_comment_seen ON item_comment(first_seen_at);
CREATE INDEX IF NOT EXISTS idx_dm_seen ON dm_message(first_seen_at);
CREATE INDEX IF NOT EXISTS idx_dm_conversation ON dm_message(conversation_id, sent_at);
`;

export function applySchema(db: DatabaseSync): void {
  migrateDetailSnapshot(db);
  db.exec(SCHEMA);
  ensureColumn(db, 'analysis_report', 'features_json', 'TEXT');
  ensureColumn(db, 'analysis_report', 'degraded_json', 'TEXT');
  ensureColumn(db, 'content_item', 'monitor_state', "TEXT NOT NULL DEFAULT 'monitoring'");
  ensureColumn(db, 'content_item', 'monitor_since', 'TEXT');
  ensureColumn(db, 'content_item', 'monitor_removed_at', 'TEXT');
  db.exec('UPDATE content_item SET monitor_since = first_seen_at WHERE monitor_since IS NULL');
}

function migrateDetailSnapshot(db: DatabaseSync): void {
  const exists = (name: string): boolean =>
    db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;

  if (exists('item_metrics_snapshot') && !exists('item_detail_snapshot')) {
    db.exec('ALTER TABLE item_metrics_snapshot RENAME TO item_detail_snapshot');
  }
  if (!exists('item_detail_snapshot')) return;

  db.exec('DROP INDEX IF EXISTS idx_metrics_item');
  const columns = columnNames(db, 'item_detail_snapshot');
  if (columns.has('sampled_at') && !columns.has('fetched_at')) {
    db.exec('ALTER TABLE item_detail_snapshot RENAME COLUMN sampled_at TO fetched_at');
  }
  if (columns.has('play_count')) {
    db.exec('ALTER TABLE item_detail_snapshot DROP COLUMN play_count');
  }
  ensureColumn(db, 'item_detail_snapshot', 'title', 'TEXT');
  ensureColumn(db, 'item_detail_snapshot', 'published_at', 'TEXT');
  ensureColumn(db, 'item_detail_snapshot', 'cover_url', 'TEXT');
  ensureColumn(db, 'item_detail_snapshot', 'playable_url', 'TEXT');
}

function columnNames(db: DatabaseSync, table: string): Set<string> {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  return new Set(columns.map((entry) => entry.name));
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  if (columnNames(db, table).has(column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
