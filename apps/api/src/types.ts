import type { Role } from './config.js';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  displayName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  viewer: ['catalog:read', 'playback:play', 'playlist:manage', 'progress:manage', 'subscription:self'],
  content_editor: ['catalog:read', 'catalog:write', 'content:write', 'playback:play', 'playlist:manage', 'progress:manage', 'subscription:self'],
  media_ops: ['catalog:read', 'media:write', 'jobs:manage', 'playback:play', 'playlist:manage', 'progress:manage', 'subscription:self'],
  subscription_support: ['catalog:read', 'subscription:read', 'subscription:manage', 'playback:play', 'playlist:manage', 'progress:manage', 'subscription:self'],
  admin: [
    'catalog:read', 'catalog:write', 'content:write', 'media:write', 'jobs:manage',
    'subscription:read', 'subscription:manage', 'subscription:self', 'analytics:read',
    'playback:play', 'playlist:manage', 'progress:manage', 'users:manage'
  ]
};

export function permissionsFor(role: Role): string[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
