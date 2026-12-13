/**
 * Backup & restore drill (SQLite demo adapter).
 *
 * Production PostgreSQL uses `pg_dump --format=custom` + `pg_restore`; the
 * procedure (backup, integrity verification, restore into a clean instance,
 * row-count and checksum comparison) is identical and documented in
 * docs/operations.md. This script executes that procedure end-to-end against
 * the local runtime database so the assessment includes real evidence.
 *
 * Usage: npm run backup:drill
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { openDatabase, seedIfEmpty } from '../db/index.js';

const TABLES = ['users', 'titles', 'episodes', 'media_assets', 'processing_jobs', 'plans', 'subscriptions', 'playback_sessions', 'watch_progress', 'playlists', 'audit_log', 'analytics_events'];

function counts(db: ReturnType<typeof openDatabase>) {
  return Object.fromEntries(TABLES.map((table) => [table, Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c)]));
}

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const root = resolve(process.cwd(), '..', '..');
const evidenceDir = resolve(root, 'docs', 'evidence');
mkdirSync(evidenceDir, { recursive: true });

const livePath = resolve(process.cwd(), '.backup-drill-source.db');
for (const suffix of ['', '-wal', '-shm']) rmSync(`${livePath}${suffix}`, { force: true });

// 1. Build a representative database (seeded demo data).
const live = openDatabase(livePath);
seedIfEmpty(live);
const sourceCounts = counts(live);
const sourceChecksum = createHash('sha256').update(JSON.stringify(sourceCounts)).digest('hex');

// 2. Logical backup using VACUUM INTO (consistent snapshot, no writer lock held).
const backupPath = resolve(evidenceDir, 'streamsphere-backup.db');
rmSync(backupPath, { force: true });
live.prepare('VACUUM INTO ?').run(backupPath);
live.close();

// 3. Verify integrity of the backup.
const checksum = sha256(backupPath);
const backup = openDatabase(backupPath);
const integrity = (backup.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
if (integrity !== 'ok') throw new Error(`Backup integrity check failed: ${integrity}`);

// 4. Restore into a clean location (simulates a fresh instance).
const restorePath = resolve(evidenceDir, 'streamsphere-restored.db');
rmSync(restorePath, { force: true });
copyFileSync(backupPath, restorePath);
backup.close();

const restored = openDatabase(restorePath);
const restoredCounts = counts(restored);
const restoredIntegrity = (restored.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
const restoredChecksum = createHash('sha256').update(JSON.stringify(restoredCounts)).digest('hex');

// 5. Functional spot check after restore.
const sampleUser = restored.prepare('SELECT email, role FROM users ORDER BY email LIMIT 1').get() as { email: string; role: string };
const sampleTitle = restored.prepare('SELECT name, status FROM titles ORDER BY id LIMIT 1').get() as { name: string; status: string };
const foreignKeyOk = (restored.prepare('PRAGMA foreign_key_check').all() as unknown[]).length === 0;
restored.close();

const passed =
  integrity === 'ok' &&
  restoredIntegrity === 'ok' &&
  restoredChecksum === sourceChecksum &&
  foreignKeyOk &&
  Object.entries(sourceCounts).every(([table, value]) => restoredCounts[table] === value);

const lines = [
  'StreamSphere backup & restore drill',
  `generatedAt: ${new Date().toISOString()}`,
  `engine: SQLite demo adapter (production: PostgreSQL pg_dump/pg_restore)`,
  `source: ${livePath}`,
  `backup: ${backupPath}`,
  `restore: ${restorePath}`,
  `backupSha256: ${checksum}`,
  `sourceCountsSha256: ${sourceChecksum}`,
  `restoredCountsSha256: ${restoredChecksum}`,
  `integrityCheck(backup): ${integrity}`,
  `integrityCheck(restore): ${restoredIntegrity}`,
  `foreignKeyCheck(restore): ${foreignKeyOk ? 'clean' : 'violations found'}`,
  `sampleUser: ${sampleUser.email} (${sampleUser.role})`,
  `sampleTitle: ${sampleTitle.name} (${sampleTitle.status})`,
  'rowCounts:',
  ...TABLES.map((table) => `  ${table.padEnd(20)} ${String(sourceCounts[table]).padStart(5)} -> ${String(restoredCounts[table]).padStart(5)}`),
  `result: ${passed ? 'PASS' : 'FAIL'}`
];

const report = lines.join('\n');
writeFileSync(resolve(evidenceDir, 'backup-restore.txt'), `${report}\n`, 'utf8');
writeFileSync(resolve(evidenceDir, 'backup-restore.json'), `${JSON.stringify({ passed, generatedAt: new Date().toISOString(), checksum, sourceCounts, restoredCounts, integrity, restoredIntegrity, foreignKeyOk }, null, 2)}\n`, 'utf8');

console.log(report);
for (const suffix of ['', '-wal', '-shm']) rmSync(`${livePath}${suffix}`, { force: true });
if (!passed) process.exit(1);
if (!existsSync(restorePath)) process.exit(1);
