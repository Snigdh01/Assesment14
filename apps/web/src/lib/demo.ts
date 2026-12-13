import type { Role } from './types';

export const DEMO_ACCOUNTS: Array<{ email: string; role: Role; password: string }> = [
  { email: 'viewer@streamsphere.dev', role: 'viewer', password: 'StreamSphere@2026' },
  { email: 'editor@streamsphere.dev', role: 'content_editor', password: 'StreamSphere@2026' },
  { email: 'mediaops@streamsphere.dev', role: 'media_ops', password: 'StreamSphere@2026' },
  { email: 'support@streamsphere.dev', role: 'subscription_support', password: 'StreamSphere@2026' },
  { email: 'admin@streamsphere.dev', role: 'admin', password: 'StreamSphere@2026' }
];
