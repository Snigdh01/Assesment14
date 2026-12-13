import bcrypt from 'bcryptjs';
import type { Db } from '../db/index.js';
import { config } from '../config.js';
import { errors } from '../lib/errors.js';
import { daysAfter, nowIso, sha256, token, uuid } from '../lib/ids.js';
import { signAccessToken } from '../lib/tokens.js';
import type { Role } from '../config.js';
import { expireLapsedSubscriptions } from './subscriptionService.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: Role;
}

export function publicUser(row: Pick<UserRow, 'id' | 'email' | 'display_name' | 'role'>) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role };
}

function issueRefreshToken(db: Db, userId: string, familyId = uuid()) {
  const raw = token(32);
  const expiresAt = daysAfter(config.refreshTtlDays);
  db.prepare(
    'INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by, created_at) VALUES (?,?,?,?,?,NULL,NULL,?)'
  ).run(uuid(), userId, sha256(raw), familyId, expiresAt, nowIso());
  return { raw, expiresAt, familyId };
}

export function register(db: Db, input: { email: string; password: string; displayName: string }) {
  const email = input.email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    throw errors.conflict('An account with this email already exists');
  }
  const id = uuid();
  const now = nowIso();
  db.prepare(
    'INSERT INTO users (id, email, password_hash, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)'
  ).run(id, email, bcrypt.hashSync(input.password, 10), input.displayName.trim(), 'viewer', now, now);
  const user = { id, email, display_name: input.displayName.trim(), role: 'viewer' as Role };
  return { user: publicUser(user), ...issueAuth(db, user) };
}

function issueAuth(db: Db, user: { id: string; email: string; display_name: string; role: Role }) {
  const refresh = issueRefreshToken(db, user.id);
  return {
    accessToken: signAccessToken({ id: user.id, email: user.email, role: user.role }),
    refreshToken: refresh.raw,
    tokenType: 'Bearer',
    expiresIn: config.accessTtlSeconds,
    refreshExpiresAt: refresh.expiresAt
  };
}

export function login(db: Db, email: string, password: string) {
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as UserRow | undefined;
  const fallbackHash = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8y5A5Sk2Q7H1lZmFhHqX3P0g1fWJ1e';
  const valid = bcrypt.compareSync(password, user?.password_hash ?? fallbackHash);
  if (!user || !valid) throw errors.unauthorized('Email or password is incorrect');
  expireLapsedSubscriptions(db);
  return { user: publicUser(user), ...issueAuth(db, user) };
}

export function refresh(db: Db, rawToken: string) {
  const row = db
    .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?')
    .get(sha256(rawToken)) as
    | { id: string; user_id: string; family_id: string; expires_at: string; revoked_at: string | null }
    | undefined;
  if (!row) throw errors.unauthorized('Refresh token is invalid');
  if (row.revoked_at) {
    // Reuse detection: revoke the whole rotation family.
    db.prepare('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?) WHERE family_id = ?').run(nowIso(), row.family_id);
    throw errors.unauthorized('Refresh token has already been used; please sign in again');
  }
  if (new Date(row.expires_at).getTime() < Date.now()) throw errors.unauthorized('Refresh token has expired');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) as UserRow | undefined;
  if (!user) throw errors.unauthorized('Account no longer exists');

  const next = issueRefreshToken(db, user.id, row.family_id);
  db.prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE id = ?').run(nowIso(), next.raw.slice(0, 8), row.id);
  return {
    user: publicUser(user),
    accessToken: signAccessToken({ id: user.id, email: user.email, role: user.role }),
    refreshToken: next.raw,
    tokenType: 'Bearer',
    expiresIn: config.accessTtlSeconds,
    refreshExpiresAt: next.expiresAt
  };
}

export function logout(db: Db, rawToken: string | undefined): { revoked: boolean } {
  if (!rawToken) return { revoked: false };
  const result = db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(nowIso(), sha256(rawToken));
  return { revoked: Number(result.changes) > 0 };
}

export function me(db: Db, userId: string) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!user) throw errors.notFound('User not found');
  return publicUser(user);
}
