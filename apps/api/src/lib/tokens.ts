import jwt, { type JwtPayload } from 'jsonwebtoken';
import { config } from '../config.js';
import type { Role } from '../config.js';

export interface AccessClaims extends JwtPayload {
  sub: string;
  role: Role;
  email: string;
  type: 'access';
}

export function signAccessToken(user: { id: string; role: Role; email: string }): string {
  return jwt.sign({ sub: user.id, role: user.role, email: user.email, type: 'access' }, config.accessSecret, {
    expiresIn: config.accessTtlSeconds,
    issuer: 'streamsphere',
    audience: 'streamsphere-web'
  });
}

export function verifyAccessToken(value: string): AccessClaims {
  const decoded = jwt.verify(value, config.accessSecret, { issuer: 'streamsphere', audience: 'streamsphere-web' });
  if (typeof decoded === 'string' || decoded.type !== 'access') throw new Error('Invalid token type');
  return decoded as AccessClaims;
}

export interface PlaybackClaims extends JwtPayload {
  sid: string;
  sub: string;
  tid: string;
  jti: string;
  type: 'playback';
}

export function signPlaybackToken(claims: { sid: string; sub: string; tid: string; jti: string; ttl: number }): string {
  return jwt.sign(
    { sid: claims.sid, sub: claims.sub, tid: claims.tid, jti: claims.jti, type: 'playback' },
    config.playbackSecret,
    { expiresIn: claims.ttl, issuer: 'streamsphere', audience: 'streamsphere-cdn' }
  );
}

export function verifyPlaybackToken(value: string): PlaybackClaims {
  const decoded = jwt.verify(value, config.playbackSecret, { issuer: 'streamsphere', audience: 'streamsphere-cdn' });
  if (typeof decoded === 'string' || decoded.type !== 'playback') throw new Error('Invalid playback token');
  return decoded as PlaybackClaims;
}
