import { createRequire } from 'node:module';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { SCHEMA_SQL } from './schema.js';
import { seedDatabase } from './seed.js';

// `node:sqlite` is a Node built-in; loading it through createRequire keeps the
// Vite/Vitest transform from trying to resolve it as an npm package.
const nodeRequire = createRequire(import.meta.url);
const { DatabaseSync } = nodeRequire('node:sqlite') as typeof import('node:sqlite');

export type Db = import('node:sqlite').DatabaseSync;

let shared: Db | null = null;

export function openDatabase(path = process.env.DB_PATH ?? ':memory:'): Db {
  if (path !== ':memory:') {
    const dir = dirname(resolve(path));
    mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA_SQL);
  const now = new Date().toISOString();
  db.prepare('INSERT OR IGNORE INTO schema_versions (version, applied_at) VALUES (1, ?)').run(now);
  return db;
}

export function createTestDatabase(): Db {
  return openDatabase(':memory:');
}

/** Lazy singleton used by the running server. */
export function getDb(): Db {
  if (!shared) {
    shared = openDatabase(process.env.DB_PATH ?? './streamsphere.db');
    seedIfEmpty(shared);
  }
  return shared;
}

export function setDb(db: Db): void {
  shared = db;
}

export function resetDb(): void {
  if (shared) shared.close();
  shared = null;
}

export function seedIfEmpty(db: Db): void {
  const row = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  if (Number(row.c) === 0) seedDatabase(db);
}

export function destroyFileDatabase(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      rmSync(`${path}${suffix}`, { force: true });
    } catch {
      /* ignore */
    }
  }
}

/** Run fn inside an immediate write transaction (SQLite serialises writers). */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
