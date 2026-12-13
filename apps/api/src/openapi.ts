const errorResponse = {
  description: 'Error',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} }
          },
          requestId: { type: 'string' }
        }
      }
    }
  }
};

const bearer = [{ bearerAuth: [] }];

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'StreamSphere API',
    version: '1.0.0',
    description:
      'Business API for catalog, media uploads, transcoding jobs, playback authorization, watch progress, playlists, subscriptions, entitlements and analytics. All responses are wrapped as `{ data, meta? }`; errors as `{ error: { code, message }, requestId }`.'
  },
  servers: [{ url: 'http://localhost:4000/api/v1', description: 'Local' }],
  tags: [
    { name: 'Auth' }, { name: 'Catalog' }, { name: 'Playback' }, { name: 'Playlists' },
    { name: 'Media' }, { name: 'Jobs' }, { name: 'Subscriptions' }, { name: 'Admin' }, { name: 'Ops' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    },
    schemas: {
      Error: {
        type: 'object',
        properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } }, requestId: { type: 'string' } }
      },
      Title: {
        type: 'object',
        properties: {
          id: { type: 'string' }, slug: { type: 'string' }, name: { type: 'string' }, synopsis: { type: 'string' },
          kind: { type: 'string', enum: ['movie', 'series'] }, releaseYear: { type: 'integer' },
          maturityRating: { type: 'string' }, accessTier: { type: 'string', enum: ['free', 'premium'] },
          genres: { type: 'array', items: { type: 'string' } }, posterUrl: { type: 'string' },
          viewCount: { type: 'integer' }
        }
      },
      Entitlement: {
        type: 'object',
        properties: {
          active: { type: 'boolean' }, status: { type: 'string' }, planCode: { type: 'string', nullable: true },
          maxStreams: { type: 'integer' }, maxQuality: { type: 'string' }, daysRemaining: { type: 'integer', nullable: true }
        }
      }
    }
  },
  security: [],
  paths: {
    '/auth/register': {
      post: {
        tags: ['Auth'], summary: 'Create a viewer account',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password', 'displayName'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 10 }, displayName: { type: 'string' } } } } } },
        responses: { '201': { description: 'Account and token pair' }, '400': errorResponse, '409': errorResponse }
      }
    },
    '/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Exchange credentials for tokens',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { email: { type: 'string' }, password: { type: 'string' } } } } } },
        responses: { '200': { description: 'Access + rotating refresh token' }, '401': errorResponse }
      }
    },
    '/auth/refresh': {
      post: { tags: ['Auth'], summary: 'Rotate a refresh token (reuse revokes the family)', responses: { '200': { description: 'New token pair' }, '401': errorResponse } }
    },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke a refresh token', responses: { '200': { description: 'Revocation result' } } } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Current user, permissions and entitlement', security: bearer, responses: { '200': { description: 'User profile' }, '401': errorResponse } } },
    '/catalog/titles': {
      get: {
        tags: ['Catalog'], summary: 'List published titles with filtering and pagination',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } }, { name: 'genre', in: 'query', schema: { type: 'string' } },
          { name: 'kind', in: 'query', schema: { type: 'string' } }, { name: 'sort', in: 'query', schema: { type: 'string', enum: ['newest', 'name', 'views'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } }, { name: 'limit', in: 'query', schema: { type: 'integer', default: 12, maximum: 50 } }
        ],
        responses: { '200': { description: 'Paginated titles' } }
      }
    },
    '/catalog/titles/{slug}': {
      get: {
        tags: ['Catalog'], summary: 'Title detail with episodes, renditions and playability',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Title detail' }, '404': errorResponse }
      }
    },
    '/catalog/home': { get: { tags: ['Catalog'], summary: 'Featured title and home rails', responses: { '200': { description: 'Rails' } } } },
    '/catalog/genres': { get: { tags: ['Catalog'], summary: 'Genres with published counts', responses: { '200': { description: 'Genres' } } } },
    '/catalog/recommendations': {
      get: { tags: ['Catalog'], summary: 'Personalized recommendations (Python service with local fallback)', security: bearer, responses: { '200': { description: 'Ranked titles' } } }
    },
    '/playback/sessions': {
      post: {
        tags: ['Playback'], summary: 'Authorize playback and open a session', security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['titleId'], properties: { titleId: { type: 'string' }, episodeId: { type: 'string' }, deviceName: { type: 'string' }, fingerprint: { type: 'string' } } } } } },
        responses: { '201': { description: 'Session' }, '403': errorResponse }
      },
      get: { tags: ['Playback'], summary: 'Recent playback sessions for the current user', security: bearer, responses: { '200': { description: 'Sessions' } } }
    },
    '/playback/sessions/{id}/token': {
      post: {
        tags: ['Playback'], summary: 'Issue a short-lived signed playback URL', security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Signed manifest URL' }, '403': errorResponse }
      }
    },
    '/playback/sessions/{id}/heartbeat': {
      post: { tags: ['Playback'], summary: 'Keep a session alive', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Heartbeat accepted' }, '403': errorResponse } }
    },
    '/playback/sessions/{id}/end': {
      post: { tags: ['Playback'], summary: 'End a session and revoke its tokens', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Session ended' } } }
    },
    '/playback/stream': {
      get: {
        tags: ['Playback'], summary: 'Sandbox CDN edge; re-validates token, session and entitlement on every request',
        parameters: [{ name: 'token', in: 'query', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'HLS manifest' }, '403': errorResponse }
      }
    },
    '/playback/progress': {
      post: {
        tags: ['Playback'], summary: 'Synchronize watch progress (idempotent by eventId)', security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['titleId', 'positionSeconds', 'durationSeconds'], properties: { titleId: { type: 'string' }, episodeId: { type: 'string' }, positionSeconds: { type: 'integer' }, durationSeconds: { type: 'integer' }, eventId: { type: 'string' } } } } } },
        responses: { '200': { description: 'Progress stored' }, '400': errorResponse }
      }
    },
    '/playback/progress/{titleId}': {
      get: { tags: ['Playback'], summary: 'Progress for a title', security: bearer, parameters: [{ name: 'titleId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Progress' } } }
    },
    '/playback/history': { get: { tags: ['Playback'], summary: 'Watch history', security: bearer, responses: { '200': { description: 'History' } } } },
    '/playlists': {
      get: { tags: ['Playlists'], summary: 'List my playlists', security: bearer, responses: { '200': { description: 'Playlists' } } },
      post: { tags: ['Playlists'], summary: 'Create a playlist', security: bearer, responses: { '201': { description: 'Playlist' }, '400': errorResponse } }
    },
    '/playlists/{id}': {
      get: { tags: ['Playlists'], summary: 'Playlist with items', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Playlist' }, '404': errorResponse } },
      patch: { tags: ['Playlists'], summary: 'Update a playlist', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Playlist' } } },
      delete: { tags: ['Playlists'], summary: 'Delete a playlist', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Deleted' } } }
    },
    '/playlists/{id}/items': {
      post: { tags: ['Playlists'], summary: 'Add a title (duplicate-safe)', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '201': { description: 'Playlist' }, '409': errorResponse } }
    },
    '/playlists/{id}/items/{titleId}': {
      delete: { tags: ['Playlists'], summary: 'Remove a title and compact positions', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'titleId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Playlist' } } }
    },
    '/media/uploads': {
      post: {
        tags: ['Media'], summary: 'Create an upload slot and a signed upload URL', security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['titleId', 'fileName', 'mimeType', 'bytes'], properties: { titleId: { type: 'string' }, fileName: { type: 'string' }, mimeType: { type: 'string' }, bytes: { type: 'integer' } } } } } },
        responses: { '201': { description: 'Upload target' }, '400': errorResponse, '403': errorResponse }
      }
    },
    '/media/uploads/{id}/content': {
      put: {
        tags: ['Media'], summary: 'Upload bytes (signed URL, size/content validation, idempotent retry)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'expires', in: 'query', required: true, schema: { type: 'integer' } },
          { name: 'signature', in: 'query', required: true, schema: { type: 'string' } }
        ],
        responses: { '201': { description: 'Asset stored, jobs queued' }, '400': errorResponse, '403': errorResponse }
      }
    },
    '/admin/jobs': { get: { tags: ['Jobs'], summary: 'List processing jobs (media ops/admin)', security: bearer, responses: { '200': { description: 'Jobs' } } } },
    '/admin/jobs/{id}/retry': { post: { tags: ['Jobs'], summary: 'Retry a failed/dead job', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Queued' } } } },
    '/admin/jobs/run': { post: { tags: ['Jobs'], summary: 'Drain due jobs synchronously', security: bearer, responses: { '200': { description: 'Processed jobs' } } } },
    '/plans': { get: { tags: ['Subscriptions'], summary: 'Available subscription plans', responses: { '200': { description: 'Plans' } } } },
    '/subscriptions/me': { get: { tags: ['Subscriptions'], summary: 'My subscription and entitlement', security: bearer, responses: { '200': { description: 'Subscription' } } } },
    '/subscriptions/checkout': { post: { tags: ['Subscriptions'], summary: 'Create a sandbox checkout session', security: bearer, responses: { '201': { description: 'Checkout' }, '409': errorResponse } } },
    '/subscriptions/me/cancel': { post: { tags: ['Subscriptions'], summary: 'Cancel at period end or immediately', security: bearer, responses: { '200': { description: 'Cancellation' } } } },
    '/subscriptions/me/resume': { post: { tags: ['Subscriptions'], summary: 'Undo a scheduled cancellation', security: bearer, responses: { '200': { description: 'Resumed' } } } },
    '/webhooks/payments': {
      post: {
        tags: ['Subscriptions'], summary: 'Sandbox payment webhook (HMAC verified, idempotent)',
        parameters: [{ name: 'x-streamsphere-signature', in: 'header', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Processed or duplicate' }, '401': errorResponse }
      }
    },
    '/admin/titles': {
      get: { tags: ['Admin'], summary: 'List all titles including drafts', security: bearer, responses: { '200': { description: 'Titles' } } },
      post: { tags: ['Admin'], summary: 'Create a title draft', security: bearer, responses: { '201': { description: 'Created' }, '403': errorResponse } }
    },
    '/admin/titles/{id}/publish': {
      post: {
        tags: ['Admin'], summary: 'Publish a title (requires a ready rendition)', security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Published' }, '409': errorResponse }
      }
    },
    '/admin/analytics/overview': { get: { tags: ['Admin'], summary: 'Viewing analytics overview', security: bearer, responses: { '200': { description: 'Metrics' } } } },
    '/admin/audit': { get: { tags: ['Admin'], summary: 'Audit trail', security: bearer, responses: { '200': { description: 'Audit entries' } } } },
    '/health': { get: { tags: ['Ops'], summary: 'Liveness probe', responses: { '200': { description: 'OK' } } } },
    '/ready': { get: { tags: ['Ops'], summary: 'Readiness probe', responses: { '200': { description: 'Ready' }, '503': errorResponse } } },
    '/metrics': { get: { tags: ['Ops'], summary: 'Prometheus metrics', responses: { '200': { description: 'Metrics text' } } } }
  }
} as const;
