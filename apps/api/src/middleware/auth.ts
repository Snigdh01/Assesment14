import type { NextFunction, Request, Response } from 'express';
import { errors } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/tokens.js';
import type { Db } from '../db/index.js';
import { permissionsFor, type AuthUser } from '../types.js';
import type { Role } from '../config.js';

function loadUser(db: Db, id: string): AuthUser | null {
  const row = db
    .prepare('SELECT id, email, display_name, role FROM users WHERE id = ?')
    .get(id) as { id: string; email: string; display_name: string; role: Role } | undefined;
  if (!row) return null;
  return { id: row.id, email: row.email, role: row.role, displayName: row.display_name };
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(errors.unauthorized());
  try {
    const claims = verifyAccessToken(header.slice(7));
    const user = loadUser(req.app.locals.db as Db, claims.sub);
    if (!user) return next(errors.unauthorized('Account no longer exists'));
    req.user = user;
    next();
  } catch {
    next(errors.unauthorized('Access token is invalid or expired'));
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const claims = verifyAccessToken(header.slice(7));
      const user = loadUser(req.app.locals.db as Db, claims.sub);
      if (user) req.user = user;
    } catch {
      /* anonymous */
    }
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(errors.unauthorized());
    if (!roles.includes(req.user.role)) return next(errors.forbidden());
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(errors.unauthorized());
    if (!permissionsFor(req.user.role).includes(permission)) return next(errors.forbidden());
    next();
  };
}
