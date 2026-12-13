export type Role = 'viewer' | 'content_editor' | 'media_ops' | 'subscription_support' | 'admin';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: Role;
}

export interface Entitlement {
  active: boolean;
  inGrace: boolean;
  status: 'none' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';
  subscriptionId: string | null;
  planCode: string | null;
  maxStreams: number;
  maxQuality: string;
  currentPeriodEnd: string | null;
  daysRemaining: number | null;
}

export interface Title {
  id: string;
  slug: string;
  name: string;
  synopsis: string;
  kind: 'movie' | 'series' | 'documentary' | 'animation';
  releaseYear: number;
  maturityRating: string;
  runtimeSeconds: number | null;
  accessTier: 'free' | 'premium';
  maxQuality: string;
  language: string;
  studio: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  trailerUrl: string | null;
  publishedAt: string | null;
  genres: string[];
  viewCount: number;
}

export interface Episode {
  id: string;
  season: number;
  episodeNumber: number;
  name: string;
  synopsis: string;
  durationSeconds: number;
}

export interface TitleDetail extends Title {
  episodes: Episode[];
  renditions: Array<{ id: string; resolution: string; bitrateKbps: number; codec: string }>;
  playable: boolean;
  entitlement: Entitlement | null;
}

export interface HomeRail {
  id: string;
  title: string;
  items: Array<
    Partial<Title> & {
      id: string;
      slug: string;
      name: string;
      posterUrl: string | null;
      progress?: { positionSeconds: number; durationSeconds: number; percent: number };
    }
  >;
}

export interface HomeData {
  featured: Title | null;
  rails: HomeRail[];
}

export interface PlaylistItem {
  itemId: string;
  position: number;
  addedAt: string;
  title: Pick<Title, 'id' | 'slug' | 'name' | 'posterUrl' | 'kind' | 'accessTier' | 'releaseYear'>;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  items?: PlaylistItem[];
  itemCount?: number;
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  currency: string;
  billing_interval: 'month' | 'year';
  max_streams: number;
  max_quality: string;
  trial_days: number;
}

export interface SubscriptionInfo {
  entitlement: Entitlement;
  subscription: null | {
    id: string;
    status: string;
    planCode: string;
    planName: string;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  };
}

export interface PlaybackSession {
  id: string;
  titleId: string;
  episodeId: string | null;
  deviceId: string;
  status: string;
  startedAt: string;
  lastHeartbeatAt: string;
  expiresAt: string;
}

export interface PlaybackGrant {
  token: string;
  expiresIn: number;
  manifestUrl: string;
  streamUrl: string;
  maxQuality: string;
  resolution: string;
  entitlement: { planCode: string | null; status: string; active: boolean };
}

export interface ProgressEntry {
  episodeId: string | null;
  positionSeconds: number;
  durationSeconds: number;
  completed: boolean;
  updatedAt: string;
}

export interface Job {
  id: string;
  assetId: string;
  type: 'transcode' | 'thumbnail' | 'metadata';
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'dead';
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface AnalyticsOverview {
  rangeDays: number;
  totals: {
    playbackStarts: number;
    activeViewers: number;
    completions: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    publishedTitles: number;
    completionRate: number;
  };
  topTitles: Array<{ id: string; name: string; slug: string; views: number; completions: number }>;
  dailyStarts: Array<{ day: string; starts: number }>;
  planMix: Array<{ plan: string; subscribers: number }>;
  processingJobs: Record<string, number>;
}

export interface AdminTitle extends Title {
  status?: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
  actor_email: string | null;
}
