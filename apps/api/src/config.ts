export type Role = 'viewer' | 'content_editor' | 'media_ops' | 'subscription_support' | 'admin';

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.API_PORT ?? process.env.PORT ?? 4000),
  dbPath: process.env.DB_PATH ?? './streamsphere.db',
  accessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me-0123456789',
  refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-change-me-0123456789',
  accessTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
  refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
  playbackSecret: process.env.PLAYBACK_SIGNING_SECRET ?? 'dev-playback-secret-change-me-0123456789',
  playbackUrlTtlSeconds: Number(process.env.PLAYBACK_URL_TTL_SECONDS ?? 120),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  cdnBaseUrl: process.env.CDN_BASE_URL ?? 'http://localhost:4000/cdn',
  storageDir: process.env.STORAGE_DIR ?? './storage',
  mediaServiceUrl: process.env.MEDIA_SERVICE_URL ?? 'http://localhost:8001',
  mediaServiceTimeoutMs: Number(process.env.MEDIA_SERVICE_TIMEOUT_MS ?? 1500),
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? 'whsec_sandbox_placeholder',
  maxUploadBytes: 25 * 1024 * 1024,
  playbackSessionTtlSeconds: 4 * 3600
};
