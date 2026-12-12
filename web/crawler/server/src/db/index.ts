import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { paths } from '../config/paths';
import { applySchema } from './schema';

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) {
    fs.mkdirSync(path.dirname(paths.db), { recursive: true });
    db = new DatabaseSync(paths.db);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    applySchema(db);
  }
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}
