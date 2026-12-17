import type {
  Account,
  AnalysisReport,
  AnalysisReportContent,
  AnalysisReportMeta,
  AnalysisRun,
  AnalysisSegment,
  CommentRecord,
  DmRecord,
  FeatureDegradation,
  InteractionSummary,
  ItemDetailSnapshot,
  LocalFeatures,
  CollectRun,
  ContentItem,
  ItemMetrics,
  Transcript,
} from '@shared/types';
import { getDb, nowIso } from './index';
import { HOT_LIKES, isHot } from '../monitoring/rules';

interface AccountRow {
  id: number;
  platform: string;
  platform_id: string;
  name: string;
  url: string;
  followers: number | null;
  domain: string;
  source: string;
  baseline_likes: number | null;
  posts_per_week: number | null;
  collect_freq_per_day: number;
  enabled: number;
  last_success_at: string | null;
  created_at: string;
}

interface RunRow {
  id: number;
  account_id: number | null;
  account_name: string | null;
  source: string;
  status: CollectRun['status'];
  items: number;
  error: string | null;
  raw_path: string | null;
  started_at: string;
  finished_at: string | null;
}

function mapAccount(row: AccountRow): Account {
  return {
    id: row.id,
    platform: row.platform,
    platformId: row.platform_id,
    name: row.name,
    url: row.url,
    followers: row.followers,
    domain: row.domain,
    source: row.source,
    baselineLikes: row.baseline_likes,
    postsPerWeek: row.posts_per_week,
    collectFreqPerDay: row.collect_freq_per_day,
    enabled: row.enabled === 1,
    lastSuccessAt: row.last_success_at,
    createdAt: row.created_at,
  };
}

function mapRun(row: RunRow): CollectRun {
  return {
    id: row.id,
    accountId: row.account_id,
    accountName: row.account_name,
    source: row.source,
    status: row.status,
    items: row.items,
    error: row.error,
    rawPath: row.raw_path,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function listAccounts(): Account[] {
  const rows = getDb().prepare('SELECT * FROM account ORDER BY id DESC').all() as unknown as AccountRow[];
  return rows.map(mapAccount);
}

export function getAccount(id: number): Account | null {
  const row = getDb().prepare('SELECT * FROM account WHERE id = ?').get(id) as unknown as AccountRow | undefined;
  return row ? mapAccount(row) : null;
}

export function upsertAccount(input: {
  platform: string;
  platformId: string;
  name?: string;
  url?: string;
  followers?: number | null;
  domain?: string;
  source?: string;
}): Account {
  const db = getDb();
  db.prepare(
    `INSERT INTO account (platform, platform_id, name, url, followers, domain, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(platform, platform_id) DO UPDATE SET
       name = CASE WHEN excluded.name != '' THEN excluded.name ELSE account.name END,
       url = CASE WHEN excluded.url != '' THEN excluded.url ELSE account.url END,
       followers = COALESCE(excluded.followers, account.followers)`,
  ).run(
    input.platform,
    input.platformId,
    input.name ?? '',
    input.url ?? '',
    input.followers ?? null,
    input.domain ?? '',
    input.source ?? 'manual',
    nowIso(),
  );
  const row = db
    .prepare('SELECT * FROM account WHERE platform = ? AND platform_id = ?')
    .get(input.platform, input.platformId) as unknown as AccountRow;
  return mapAccount(row);
}

export function updateAccount(id: number, patch: { enabled?: boolean; domain?: string }): Account | null {
  const db = getDb();
  if (patch.enabled !== undefined) db.prepare('UPDATE account SET enabled = ? WHERE id = ?').run(patch.enabled ? 1 : 0, id);
  if (patch.domain !== undefined) db.prepare('UPDATE account SET domain = ? WHERE id = ?').run(patch.domain, id);
  return getAccount(id);
}

export function deleteAccount(id: number): void {
  getDb().prepare('DELETE FROM account WHERE id = ?').run(id);
}

export function markAccountSuccess(id: number, patch: { name?: string; followers?: number | null }): void {
  const db = getDb();
  db.prepare(
    `UPDATE account
     SET last_success_at = ?,
         name = CASE WHEN ? != '' THEN ? ELSE name END,
         followers = COALESCE(?, followers)
     WHERE id = ?`,
  ).run(nowIso(), patch.name ?? '', patch.name ?? '', patch.followers ?? null, id);
}

export function createRun(accountId: number | null, source: string): CollectRun {
  const db = getDb();
  const result = db
    .prepare('INSERT INTO collect_run (account_id, source, status, started_at) VALUES (?, ?, ?, ?)')
    .run(accountId, source, 'queued', nowIso());
  return getRun(Number(result.lastInsertRowid))!;
}

export function startRun(id: number): void {
  getDb().prepare("UPDATE collect_run SET status = 'running', started_at = ? WHERE id = ?").run(nowIso(), id);
}

export function countRunsSince(accountId: number, sinceIso: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM collect_run WHERE account_id = ? AND started_at >= ? AND status = 'success'")
    .get(accountId, sinceIso) as { n: number };
  return Number(row.n);
}

export function getRun(id: number): CollectRun | null {
  const row = getDb()
    .prepare(
      `SELECT r.*, a.name AS account_name FROM collect_run r LEFT JOIN account a ON a.id = r.account_id WHERE r.id = ?`,
    )
    .get(id) as unknown as RunRow | undefined;
  return row ? mapRun(row) : null;
}

export function finishRun(
  id: number,
  patch: { status: CollectRun['status']; items: number; error?: string | null; rawPath?: string | null },
): CollectRun | null {
  getDb()
    .prepare('UPDATE collect_run SET status = ?, items = ?, error = ?, raw_path = ?, finished_at = ? WHERE id = ?')
    .run(patch.status, patch.items, patch.error ?? null, patch.rawPath ?? null, nowIso(), id);
  return getRun(id);
}

export function listRuns(limit = 50): CollectRun[] {
  const rows = getDb()
    .prepare(
      `SELECT r.*, a.name AS account_name FROM collect_run r
       LEFT JOIN account a ON a.id = r.account_id
       ORDER BY r.id DESC LIMIT ?`,
    )
    .all(limit) as unknown as RunRow[];
  return rows.map(mapRun);
}

export interface ItemUpsertInput {
  platform: string;
  platformId: string;
  accountId: number | null;
  title?: string;
  text?: string;
  url?: string;
  coverUrl?: string | null;
  publishedAt?: string | null;
  isTop?: boolean;
}

export interface ItemRow {
  id: number;
  platform: string;
  platform_id: string;
  account_id: number | null;
  content_type: string;
  title: string;
  text: string;
  url: string;
  cover_url: string | null;
  published_at: string | null;
  is_top: number;
  lifecycle: string;
  monitor_state: 'monitoring' | 'removed';
  monitor_since: string | null;
  monitor_removed_at: string | null;
  cache_state: string;
  analysis_state: string;
  media_path: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

export function upsertItem(input: ItemUpsertInput): { item: ItemRow; isNew: boolean } {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM content_item WHERE platform = ? AND platform_id = ?')
    .get(input.platform, input.platformId) as unknown as ItemRow | undefined;
  const now = nowIso();

  if (!existing) {
    const result = db
      .prepare(
        `INSERT INTO content_item (platform, platform_id, account_id, title, text, url, cover_url, published_at, is_top, monitor_state, monitor_since, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'monitoring', ?, ?, ?)`,
      )
      .run(
        input.platform,
        input.platformId,
        input.accountId,
        input.title ?? '',
        input.text ?? '',
        input.url ?? '',
        input.coverUrl ?? null,
        input.publishedAt ?? null,
        input.isTop ? 1 : 0,
        now,
        now,
        now,
      );
    const item = db.prepare('SELECT * FROM content_item WHERE id = ?').get(Number(result.lastInsertRowid)) as unknown as ItemRow;
    return { item, isNew: true };
  }

  db.prepare(
    `UPDATE content_item
     SET account_id = COALESCE(?, account_id),
         title = CASE WHEN ? != '' THEN ? ELSE title END,
         text = CASE WHEN ? != '' THEN ? ELSE text END,
         url = CASE WHEN ? != '' THEN ? ELSE url END,
         cover_url = COALESCE(?, cover_url),
         published_at = COALESCE(?, published_at),
         is_top = ?,
         last_seen_at = ?
     WHERE id = ?`,
  ).run(
    input.accountId,
    input.title ?? '',
    input.title ?? '',
    input.text ?? '',
    input.text ?? '',
    input.url ?? '',
    input.url ?? '',
    input.coverUrl ?? null,
    input.publishedAt ?? null,
    input.isTop ? 1 : 0,
    now,
    existing.id,
  );
  const item = db.prepare('SELECT * FROM content_item WHERE id = ?').get(existing.id) as unknown as ItemRow;
  return { item, isNew: false };
}

export interface DetailSnapshotInput {
  source: 'card' | 'detail';
  title?: string | null;
  publishedAt?: string | null;
  metrics: ItemMetrics;
  coverUrl?: string | null;
  playableUrl?: string | null;
}

export function insertDetailSnapshot(itemId: number, input: DetailSnapshotInput): void {
  getDb()
    .prepare(
      `INSERT INTO item_detail_snapshot
         (item_id, fetched_at, source, title, published_at, like_count, comment_count, collect_count, share_count, cover_url, playable_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      itemId,
      nowIso(),
      input.source,
      input.title ?? null,
      input.publishedAt ?? null,
      input.metrics.like,
      input.metrics.comment,
      input.metrics.collect,
      input.metrics.share,
      input.coverUrl ?? null,
      input.playableUrl ?? null,
    );
}

export function pruneDetailSnapshots(cutoffIso: string): number {
  const result = getDb()
    .prepare(
      `DELETE FROM item_detail_snapshot
       WHERE fetched_at < ?
         AND id NOT IN (
           SELECT MAX(id) FROM item_detail_snapshot WHERE fetched_at < ? GROUP BY item_id, strftime('%Y-%W', fetched_at)
         )`,
    )
    .run(cutoffIso, cutoffIso);
  return Number(result.changes);
}

interface DetailSnapshotRow {
  id: number;
  item_id: number;
  fetched_at: string;
  source: 'card' | 'detail';
  title: string | null;
  published_at: string | null;
  like_count: number | null;
  comment_count: number | null;
  collect_count: number | null;
  share_count: number | null;
  cover_url: string | null;
  playable_url: string | null;
}

export function listDetailSnapshots(itemId: number, limit = 200): ItemDetailSnapshot[] {
  const rows = getDb()
    .prepare('SELECT * FROM item_detail_snapshot WHERE item_id = ? ORDER BY fetched_at DESC, id DESC LIMIT ?')
    .all(itemId, limit) as unknown as DetailSnapshotRow[];
  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    fetchedAt: row.fetched_at,
    source: row.source,
    title: row.title,
    publishedAt: row.published_at,
    metrics: {
      like: row.like_count,
      comment: row.comment_count,
      collect: row.collect_count,
      share: row.share_count,
    },
    coverUrl: row.cover_url,
    playableUrl: row.playable_url,
  }));
}

export interface ItemWithMetrics extends ItemRow {
  account_name: string | null;
  baseline_likes: number | null;
  like_count: number | null;
  comment_count: number | null;
  collect_count: number | null;
  share_count: number | null;
  detail_fetched_at: string | null;
}

export function listItems(filter: {
  id?: number;
  accountId?: number;
  lifecycle?: string;
  monitor?: 'monitoring' | 'removed';
  hot?: boolean;
  analyzed?: boolean;
  commercial?: string;
  q?: string;
  sort?: 'heat' | 'published';
  monitorWindowDays: number;
  limit: number;
  offset: number;
}): { items: ContentItem[]; total: number } {
  const db = getDb();
  const conditions: string[] = [];
  const params: (number | string)[] = [];
  if (filter.id !== undefined) {
    conditions.push('i.id = ?');
    params.push(filter.id);
  }
  if (filter.accountId !== undefined) {
    conditions.push('i.account_id = ?');
    params.push(filter.accountId);
  }
  if (filter.lifecycle) {
    conditions.push('i.lifecycle = ?');
    params.push(filter.lifecycle);
  }
  if (filter.monitor) {
    conditions.push('i.monitor_state = ?');
    params.push(filter.monitor);
  }
  if (filter.hot) {
    conditions.push(
      '(SELECT like_count FROM item_detail_snapshot WHERE item_id = i.id ORDER BY fetched_at DESC, id DESC LIMIT 1) >= ?',
    );
    params.push(HOT_LIKES);
  }
  if (filter.analyzed) {
    conditions.push("i.analysis_state IN ('done', 'partial')");
  }
  if (filter.commercial) {
    const sub = `(SELECT json_extract(r.report_json, '$.commercial.verdict')
                    FROM analysis_report r WHERE r.item_id = i.id ORDER BY r.version DESC LIMIT 1)`;
    if (filter.commercial === 'none') conditions.push(`${sub} IS NULL`);
    else { conditions.push(`${sub} = ?`); params.push(filter.commercial); }
  }
  if (filter.q) {
    const pattern = `%${filter.q}%`;
    conditions.push(
      '(i.title LIKE ? OR EXISTS (SELECT 1 FROM account a WHERE a.id = i.account_id AND a.name LIKE ?))',
    );
    params.push(pattern, pattern);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy =
    filter.sort === 'heat'
      ? `ORDER BY CASE WHEN a.baseline_likes > 0 AND m.like_count IS NOT NULL
                        THEN m.like_count * 1.0 / a.baseline_likes END DESC,
                COALESCE(i.published_at, i.first_seen_at) DESC, i.id DESC`
      : 'ORDER BY COALESCE(i.published_at, i.first_seen_at) DESC, i.id DESC';

  const rows = db
    .prepare(
      `SELECT i.*, a.name AS account_name, a.baseline_likes,
              m.like_count, m.comment_count, m.collect_count, m.share_count, m.fetched_at AS detail_fetched_at,
              (SELECT json_extract(r.report_json, '$.commercial.verdict')
                 FROM analysis_report r WHERE r.item_id = i.id ORDER BY r.version DESC LIMIT 1) AS commercial_verdict,
              (SELECT json_extract(r.report_json, '$.transferability.score')
                 FROM analysis_report r WHERE r.item_id = i.id ORDER BY r.version DESC LIMIT 1) AS transferability_score
       FROM content_item i
       LEFT JOIN account a ON a.id = i.account_id
       LEFT JOIN item_detail_snapshot m
         ON m.id = (SELECT id FROM item_detail_snapshot WHERE item_id = i.id ORDER BY fetched_at DESC, id DESC LIMIT 1)
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
    )
    .all(...params, filter.limit, filter.offset) as unknown as (ItemWithMetrics & {
      commercial_verdict: string | null;
      transferability_score: number | null;
    })[];

  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM content_item i ${where}`).get(...params) as { n: number }).n,
  );

  const ids = rows.map((row) => row.id);
  const artifactKinds = new Map<number, string[]>();
  if (ids.length > 0) {
    const artifactRows = db
      .prepare(`SELECT item_id, kind FROM artifact WHERE item_id IN (${ids.map(() => '?').join(',')})`)
      .all(...ids) as unknown as { item_id: number; kind: string }[];
    for (const artifact of artifactRows) {
      const kinds = artifactKinds.get(artifact.item_id) ?? [];
      kinds.push(artifact.kind);
      artifactKinds.set(artifact.item_id, kinds);
    }
  }

  return {
    total,
    items: rows.map((row) => ({
      id: row.id,
      platform: row.platform,
      platformId: row.platform_id,
      accountId: row.account_id,
      accountName: row.account_name,
      title: row.title,
      text: row.text,
      url: row.url,
      coverUrl: row.cover_url,
      publishedAt: row.published_at,
      isTop: row.is_top === 1,
      lifecycle: row.lifecycle,
      isHot: isHot(row.like_count),
      monitorState: row.monitor_state,
      monitorSince: row.monitor_since,
      monitorRemovedAt: row.monitor_removed_at,
      monitorDaysLeft: monitorDaysLeft(row, filter.monitorWindowDays),
      cacheState: row.cache_state,
      analysisState: row.analysis_state,
      // 商单判定与可迁移性：来自最近一版报告，供列表直接展示（08 §4.2 要求前置可见）
      commercial: row.commercial_verdict ?? null,
      transferability: row.transferability_score ?? null,
      firstSeenAt: row.first_seen_at,
      lastSeenAt: row.last_seen_at,
      baselineLikes: row.baseline_likes,
      relativeHeat: row.baseline_likes && row.like_count !== null ? row.like_count / row.baseline_likes : null,
      artifacts: artifactKinds.get(row.id) ?? [],
      metrics: {
        like: row.like_count,
        comment: row.comment_count,
        collect: row.collect_count,
        share: row.share_count,
      },
      detailFetchedAt: row.detail_fetched_at,
    })),
  };
}

export function countItems(accountId: number): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM content_item WHERE account_id = ?').get(accountId) as { n: number };
  return Number(row.n);
}

export interface AccountItemLike {
  id: number;
  published_at: string | null;
  is_top: number;
  like_count: number | null;
}

export function listAccountItemLikes(accountId: number, limit: number): AccountItemLike[] {
  return getDb()
    .prepare(
      `SELECT i.id, i.published_at, i.is_top, m.like_count
       FROM content_item i
       LEFT JOIN item_detail_snapshot m
         ON m.id = (SELECT id FROM item_detail_snapshot WHERE item_id = i.id ORDER BY fetched_at DESC, id DESC LIMIT 1)
       WHERE i.account_id = ?
       ORDER BY COALESCE(i.published_at, i.first_seen_at) DESC
       LIMIT ?`,
    )
    .all(accountId, limit) as unknown as AccountItemLike[];
}

export function setAccountBaseline(id: number, baselineLikes: number | null, postsPerWeek: number | null): void {
  getDb()
    .prepare('UPDATE account SET baseline_likes = ?, posts_per_week = ? WHERE id = ?')
    .run(baselineLikes, postsPerWeek, id);
}

export function latestItemMetrics(itemId: number): ItemMetrics {
  const row = getDb()
    .prepare(
      `SELECT like_count, comment_count, collect_count, share_count
       FROM item_detail_snapshot WHERE item_id = ? ORDER BY fetched_at DESC, id DESC LIMIT 1`,
    )
    .get(itemId) as
    | {
        like_count: number | null;
        comment_count: number | null;
        collect_count: number | null;
        share_count: number | null;
      }
    | undefined;
  return {
    like: row?.like_count ?? null,
    comment: row?.comment_count ?? null,
    collect: row?.collect_count ?? null,
    share: row?.share_count ?? null,
  };
}

export function setItemLifecycle(id: number, lifecycle: string): void {
  getDb().prepare('UPDATE content_item SET lifecycle = ? WHERE id = ?').run(lifecycle, id);
}

export function enterMonitoring(id: number): void {
  getDb()
    .prepare("UPDATE content_item SET monitor_state = 'monitoring', monitor_since = ?, monitor_removed_at = NULL WHERE id = ?")
    .run(nowIso(), id);
}

export function removeFromMonitoring(id: number): void {
  getDb()
    .prepare("UPDATE content_item SET monitor_state = 'removed', monitor_removed_at = ? WHERE id = ? AND monitor_state = 'monitoring'")
    .run(nowIso(), id);
}

export function expireMonitoring(cutoffIso: string): number {
  const result = getDb()
    .prepare(
      `UPDATE content_item SET monitor_state = 'removed', monitor_removed_at = ?
       WHERE monitor_state = 'monitoring' AND monitor_since IS NOT NULL AND monitor_since <= ?`,
    )
    .run(nowIso(), cutoffIso);
  return Number(result.changes);
}

function monitorDaysLeft(row: ItemWithMetrics, windowDays: number): number | null {
  if (row.monitor_state !== 'monitoring' || !row.monitor_since) return null;
  const end = new Date(row.monitor_since).getTime() + windowDays * 86_400_000;
  return Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
}

export function getItem(id: number): ItemRow | null {
  const row = getDb().prepare('SELECT * FROM content_item WHERE id = ?').get(id) as unknown as ItemRow | undefined;
  return row ?? null;
}

export function setItemCache(id: number, cacheState: string, mediaPath: string | null): void {
  getDb().prepare('UPDATE content_item SET cache_state = ?, media_path = ? WHERE id = ?').run(cacheState, mediaPath, id);
}

// 下载队列只存在内存里：进程重启时正在下到一半的作品会永远停在 downloading，
// 既不重试也不会再入队。启动时把它们复位成 none，交给补下载逻辑重新排队。
export function resetStaleDownloads(): number {
  const info = getDb()
    .prepare("UPDATE content_item SET cache_state = 'none', media_path = NULL WHERE cache_state = 'downloading'")
    .run();
  return Number(info.changes ?? 0);
}

export interface CachedItemRef {
  id: number;
  media_path: string;
}

export function listCachedItems(): CachedItemRef[] {
  return getDb()
    .prepare('SELECT id, media_path FROM content_item WHERE media_path IS NOT NULL')
    .all() as unknown as CachedItemRef[];
}

export function listItemsForDownload(): { id: number }[] {
  return getDb()
    .prepare(
      "SELECT id FROM content_item WHERE monitor_state = 'monitoring' AND cache_state IN ('none', 'evicted') ORDER BY published_at DESC",
    )
    .all() as unknown as { id: number }[];
}

export interface MonitoredItemRef {
  id: number;
  platform_id: string;
  like_count: number | null;
  last_detail_at: string | null;
}

export function listMonitoredItems(): MonitoredItemRef[] {
  return getDb()
    .prepare(
      `SELECT i.id, i.platform_id,
              (SELECT like_count FROM item_detail_snapshot WHERE item_id = i.id ORDER BY fetched_at DESC, id DESC LIMIT 1) AS like_count,
              (SELECT fetched_at FROM item_detail_snapshot WHERE item_id = i.id AND source = 'detail' ORDER BY fetched_at DESC, id DESC LIMIT 1) AS last_detail_at
       FROM content_item i
       WHERE i.monitor_state = 'monitoring'`,
    )
    .all() as unknown as MonitoredItemRef[];
}

export interface ArtifactRow {
  id: number;
  item_id: number;
  kind: string;
  path: string;
  bytes: number;
  created_at: string;
}

export function upsertArtifact(itemId: number, kind: string, path: string, bytes: number): ArtifactRow {
  const db = getDb();
  db.prepare(
    `INSERT INTO artifact (item_id, kind, path, bytes, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(item_id, kind) DO UPDATE SET path = excluded.path, bytes = excluded.bytes, created_at = excluded.created_at`,
  ).run(itemId, kind, path, bytes, nowIso());
  return getArtifact(itemId, kind)!;
}

export function getArtifact(itemId: number, kind: string): ArtifactRow | null {
  const row = getDb()
    .prepare('SELECT * FROM artifact WHERE item_id = ? AND kind = ?')
    .get(itemId, kind) as unknown as ArtifactRow | undefined;
  return row ?? null;
}

export function listArtifacts(itemId: number): ArtifactRow[] {
  return getDb().prepare('SELECT * FROM artifact WHERE item_id = ? ORDER BY id').all(itemId) as unknown as ArtifactRow[];
}

export interface LlmUsageInput {
  role: string;
  endpointName: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  itemId?: number | null;
}

export function insertLlmUsage(input: LlmUsageInput): void {
  getDb()
    .prepare(
      `INSERT INTO llm_usage (role, endpoint_name, model, prompt_tokens, completion_tokens, item_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.role,
      input.endpointName,
      input.model,
      input.promptTokens,
      input.completionTokens,
      input.itemId ?? null,
      nowIso(),
    );
}

export interface LlmUsageSummary {
  role: string;
  endpoint_name: string;
  model: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
}

export function llmUsageSummary(): LlmUsageSummary[] {
  return getDb()
    .prepare(
      `SELECT role, endpoint_name, model, COUNT(*) AS calls,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens
       FROM llm_usage GROUP BY role, endpoint_name, model ORDER BY role, endpoint_name`,
    )
    .all() as unknown as LlmUsageSummary[];
}

export interface AnalysisRunRow {
  id: number;
  item_id: number;
  item_title: string | null;
  source: string;
  status: AnalysisRun['status'];
  layers: string;
  error: string | null;
  duration_ms: number | null;
  started_at: string;
  finished_at: string | null;
}

function mapAnalysisRun(row: AnalysisRunRow): AnalysisRun {
  return {
    id: row.id,
    itemId: row.item_id,
    itemTitle: row.item_title,
    source: row.source,
    status: row.status,
    layers: row.layers,
    error: row.error,
    durationMs: row.duration_ms,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function createAnalysisRun(itemId: number, source: string, layers: string): AnalysisRun {
  const db = getDb();
  const result = db
    .prepare('INSERT INTO analysis_run (item_id, source, status, layers, started_at) VALUES (?, ?, ?, ?, ?)')
    .run(itemId, source, 'queued', layers, nowIso());
  return getAnalysisRun(Number(result.lastInsertRowid))!;
}

export function getAnalysisRun(id: number): AnalysisRun | null {
  const row = getDb()
    .prepare(
      `SELECT r.*, i.title AS item_title FROM analysis_run r
       LEFT JOIN content_item i ON i.id = r.item_id WHERE r.id = ?`,
    )
    .get(id) as unknown as AnalysisRunRow | undefined;
  return row ? mapAnalysisRun(row) : null;
}

export function startAnalysisRun(id: number): AnalysisRun | null {
  getDb()
    .prepare("UPDATE analysis_run SET status = 'running', started_at = ? WHERE id = ?")
    .run(nowIso(), id);
  return getAnalysisRun(id);
}

export function finishAnalysisRun(
  id: number,
  patch: { status: 'success' | 'failed'; error?: string | null; durationMs: number },
): AnalysisRun | null {
  getDb()
    .prepare('UPDATE analysis_run SET status = ?, error = ?, duration_ms = ?, finished_at = ? WHERE id = ?')
    .run(patch.status, patch.error ?? null, patch.durationMs, nowIso(), id);
  return getAnalysisRun(id);
}

export function listAnalysisRuns(filter: { itemId?: number; limit: number }): AnalysisRun[] {
  const db = getDb();
  const where = filter.itemId !== undefined ? 'WHERE r.item_id = ?' : '';
  const params: (number | string)[] = filter.itemId !== undefined ? [filter.itemId, filter.limit] : [filter.limit];
  const rows = db
    .prepare(
      `SELECT r.*, i.title AS item_title FROM analysis_run r
       LEFT JOIN content_item i ON i.id = r.item_id
       ${where} ORDER BY r.id DESC LIMIT ?`,
    )
    .all(...params) as unknown as AnalysisRunRow[];
  return rows.map(mapAnalysisRun);
}

export function setItemAnalysisState(id: number, state: string): void {
  getDb().prepare('UPDATE content_item SET analysis_state = ? WHERE id = ?').run(state, id);
}

export interface AnalysisReportRow {
  id: number;
  item_id: number;
  version: number;
  layers: string;
  status: AnalysisReportMeta['status'];
  transcript_json: string | null;
  segments_json: string | null;
  report_json: string | null;
  features_json: string | null;
  degraded_json: string | null;
  created_at: string;
}

export function insertAnalysisReport(input: {
  itemId: number;
  version: number;
  layers: string;
  status: AnalysisReportMeta['status'];
  transcript: Transcript | null;
  segments: AnalysisSegment[];
  report: AnalysisReportContent;
  features: LocalFeatures | null;
  degraded: FeatureDegradation[];
}): AnalysisReport {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO analysis_report (item_id, version, layers, status, transcript_json, segments_json, report_json, features_json, degraded_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.itemId,
      input.version,
      input.layers,
      input.status,
      input.transcript ? JSON.stringify(input.transcript) : null,
      JSON.stringify(input.segments),
      JSON.stringify(input.report),
      input.features ? JSON.stringify(input.features) : null,
      JSON.stringify(input.degraded),
      nowIso(),
    );
  return getAnalysisReport(Number(result.lastInsertRowid))!;
}

function mapAnalysisReport(row: AnalysisReportRow): AnalysisReport {
  return {
    id: row.id,
    itemId: row.item_id,
    version: row.version,
    layers: row.layers,
    status: row.status,
    createdAt: row.created_at,
    transcript: row.transcript_json ? (JSON.parse(row.transcript_json) as Transcript) : null,
    segments: row.segments_json ? (JSON.parse(row.segments_json) as AnalysisSegment[]) : [],
    report: row.report_json ? (JSON.parse(row.report_json) as AnalysisReportContent) : emptyReportContent(),
    features: row.features_json ? (JSON.parse(row.features_json) as LocalFeatures) : null,
    degraded: row.degraded_json ? (JSON.parse(row.degraded_json) as FeatureDegradation[]) : [],
  };
}

function emptyReportContent(): AnalysisReportContent {
  return {
    summary: '',
    structure: '',
    hooks: [],
    reversals: [],
    cta: null,
    reusablePatterns: [],
    adaptationSuggestions: [],
    risks: [],
  };
}

export function getAnalysisReport(id: number): AnalysisReport | null {
  const row = getDb().prepare('SELECT * FROM analysis_report WHERE id = ?').get(id) as unknown as
    | AnalysisReportRow
    | undefined;
  return row ? mapAnalysisReport(row) : null;
}

export function listAnalysisReports(itemId: number): AnalysisReportMeta[] {
  const rows = getDb()
    .prepare('SELECT * FROM analysis_report WHERE item_id = ? ORDER BY version DESC')
    .all(itemId) as unknown as AnalysisReportRow[];
  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    version: row.version,
    layers: row.layers,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export function latestAnalysisReport(itemId: number): AnalysisReport | null {
  const row = getDb()
    .prepare('SELECT * FROM analysis_report WHERE item_id = ? ORDER BY version DESC LIMIT 1')
    .get(itemId) as unknown as AnalysisReportRow | undefined;
  return row ? mapAnalysisReport(row) : null;
}

export function nextReportVersion(itemId: number): number {
  const row = getDb()
    .prepare('SELECT COALESCE(MAX(version), 0) AS v FROM analysis_report WHERE item_id = ?')
    .get(itemId) as { v: number };
  return Number(row.v) + 1;
}

export function getSetting(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM setting WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

/** 人工校订转写文本：只改 text，不动时间码与分段结构 */
export function updateReportTranscript(
  reportId: number,
  edits: { index: number; text: string }[],
): { changed: number; transcript: unknown } | null {
  const db = getDb();
  const row = db.prepare('select transcript_json from analysis_report where id = ?').get(reportId) as
    | { transcript_json: string }
    | undefined;
  if (!row) return null;
  let tr: { segments?: { text: string }[]; text?: string; editedAt?: string; editedCount?: number };
  try { tr = JSON.parse(row.transcript_json); } catch { return null; }
  let changed = 0;
  for (const e of edits) {
    const seg = tr.segments?.[e.index];
    if (!seg) continue;
    const text = typeof e.text === 'string' ? e.text : null;
    if (text === null || text === seg.text) continue;
    seg.text = text;
    changed++;
  }
  if (changed > 0) {
    tr.editedAt = new Date().toISOString();
    tr.editedCount = (tr.editedCount ?? 0) + changed;
    tr.text = (tr.segments ?? []).map((s) => s.text).join('');
    db.prepare('update analysis_report set transcript_json = ? where id = ?').run(JSON.stringify(tr), reportId);
  }
  return { changed, transcript: tr };
}

/* ---------- 互动：评论与私信 ---------- */

export interface CommentInput {
  itemId: number;
  commentId: string;
  author: string;
  text: string;
  like: number | null;
  replyCount: number | null;
  publishedAt: string | null;
}

/** 返回 true 表示这条评论是第一次入库 */
export function upsertComment(input: CommentInput): boolean {
  const db = getDb();
  const now = nowIso();
  const existing = db
    .prepare("SELECT id FROM item_comment WHERE platform = 'douyin' AND comment_id = ?")
    .get(input.commentId) as { id: number } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE item_comment
       SET text = ?, like_count = COALESCE(?, like_count), reply_count = COALESCE(?, reply_count), last_seen_at = ?
       WHERE id = ?`,
    ).run(input.text, input.like, input.replyCount, now, existing.id);
    return false;
  }

  db.prepare(
    `INSERT INTO item_comment (item_id, platform, comment_id, author, text, like_count, reply_count, published_at, first_seen_at, last_seen_at)
     VALUES (?, 'douyin', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.itemId,
    input.commentId,
    input.author,
    input.text,
    input.like,
    input.replyCount,
    input.publishedAt,
    now,
    now,
  );
  return true;
}

interface CommentRow {
  id: number;
  item_id: number;
  item_title: string | null;
  comment_id: string;
  author: string;
  text: string;
  like_count: number | null;
  reply_count: number | null;
  published_at: string | null;
  first_seen_at: string;
}

function mapComment(row: CommentRow): CommentRecord {
  return {
    id: row.id,
    itemId: row.item_id,
    itemTitle: row.item_title,
    commentId: row.comment_id,
    author: row.author,
    text: row.text,
    like: row.like_count,
    replyCount: row.reply_count,
    publishedAt: row.published_at,
    firstSeenAt: row.first_seen_at,
  };
}

export function listComments(filter: {
  itemId?: number;
  q?: string;
  limit: number;
  offset: number;
}): { total: number; comments: CommentRecord[] } {
  const db = getDb();
  const conditions: string[] = [];
  const params: (number | string)[] = [];
  if (filter.itemId !== undefined) {
    conditions.push('c.item_id = ?');
    params.push(filter.itemId);
  }
  if (filter.q) {
    conditions.push('(c.text LIKE ? OR c.author LIKE ?)');
    params.push(`%${filter.q}%`, `%${filter.q}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT c.*, i.title AS item_title FROM item_comment c
       LEFT JOIN content_item i ON i.id = c.item_id
       ${where}
       ORDER BY COALESCE(c.published_at, c.first_seen_at) DESC, c.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, filter.limit, filter.offset) as unknown as CommentRow[];

  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM item_comment c ${where}`).get(...params) as { n: number }).n,
  );
  return { total, comments: rows.map(mapComment) };
}

export function commentStats(sinceIso: string): InteractionSummary['comments'] {
  const db = getDb();
  const total = Number((db.prepare('SELECT COUNT(*) AS n FROM item_comment').get() as { n: number }).n);
  const today = Number(
    (db.prepare('SELECT COUNT(*) AS n FROM item_comment WHERE first_seen_at >= ?').get(sinceIso) as { n: number }).n,
  );
  const last = db.prepare('SELECT MAX(first_seen_at) AS ts FROM item_comment').get() as { ts: string | null };
  return { total, today, lastSeenAt: last.ts };
}

export interface DmInput {
  messageId: string;
  conversationId: string;
  peerName: string;
  direction: 'in' | 'out' | 'unknown';
  text: string;
  sentAt: string | null;
}

/** 返回 true 表示这条私信是第一次入库 */
export function upsertDm(input: DmInput): boolean {
  const db = getDb();
  const now = nowIso();
  const existing = db
    .prepare("SELECT id FROM dm_message WHERE platform = 'douyin' AND message_id = ?")
    .get(input.messageId) as { id: number } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE dm_message SET text = ?, peer_name = CASE WHEN ? != '' THEN ? ELSE peer_name END,
       conversation_id = CASE WHEN ? != '' THEN ? ELSE conversation_id END WHERE id = ?`,
    ).run(input.text, input.peerName, input.peerName, input.conversationId, input.conversationId, existing.id);
    return false;
  }

  db.prepare(
    `INSERT INTO dm_message (platform, message_id, conversation_id, peer_name, direction, text, sent_at, first_seen_at)
     VALUES ('douyin', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.messageId, input.conversationId, input.peerName, input.direction, input.text, input.sentAt, now);
  return true;
}

interface DmRow {
  id: number;
  message_id: string;
  conversation_id: string;
  peer_name: string;
  direction: string;
  text: string;
  sent_at: string | null;
  first_seen_at: string;
}

function mapDm(row: DmRow): DmRecord {
  const direction = row.direction === 'in' || row.direction === 'out' ? row.direction : 'unknown';
  return {
    id: row.id,
    messageId: row.message_id,
    conversationId: row.conversation_id,
    peerName: row.peer_name,
    direction,
    text: row.text,
    sentAt: row.sent_at,
    firstSeenAt: row.first_seen_at,
  };
}

export function listDms(filter: { limit: number; offset: number }): { total: number; messages: DmRecord[] } {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM dm_message ORDER BY COALESCE(sent_at, first_seen_at) DESC, id DESC LIMIT ? OFFSET ?')
    .all(filter.limit, filter.offset) as unknown as DmRow[];
  const total = Number((db.prepare('SELECT COUNT(*) AS n FROM dm_message').get() as { n: number }).n);
  return { total, messages: rows.map(mapDm) };
}

export function dmStats(sinceIso: string): InteractionSummary['dms'] {
  const db = getDb();
  const total = Number((db.prepare('SELECT COUNT(*) AS n FROM dm_message').get() as { n: number }).n);
  const today = Number(
    (db.prepare('SELECT COUNT(*) AS n FROM dm_message WHERE first_seen_at >= ?').get(sinceIso) as { n: number }).n,
  );
  const last = db.prepare('SELECT MAX(first_seen_at) AS ts FROM dm_message').get() as { ts: string | null };
  return { total, today, lastSeenAt: last.ts };
}
