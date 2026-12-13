import { existsSync, rmSync } from 'node:fs';
import { openDatabase } from '../db/index.js';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedDatabase } from '../db/seed.js';
import { config } from '../config.js';

const force = process.argv.includes('--force');
const path = config.dbPath;

if (force) {
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(`${path}${suffix}`)) rmSync(`${path}${suffix}`, { force: true });
  }
}

const db = openDatabase(path);
const count = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
if (Number(count) === 0) {
  seedDatabase(db);
  console.log(`Seeded ${path}`);
} else {
  console.log(`Database already seeded (${count} users). Use --force to reset.`);
}

console.log('\nDemo accounts (password: ' + DEMO_PASSWORD + ')');
for (const account of DEMO_ACCOUNTS) console.log(`  ${account.role.padEnd(20)} ${account.email}`);
db.close();
