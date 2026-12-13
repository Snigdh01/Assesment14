import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ApiError, apiRequest, clearSession, storeSession } from './api';
import type { User } from './types';

const user: User = { id: 'user_1', email: 'viewer@streamsphere.dev', displayName: 'Demo Viewer', role: 'viewer' };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('api client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.clear();
  });

  afterEach(() => {
    clearSession();
    vi.unstubAllGlobals();
  });

  it('attaches the access token and unwraps the data envelope', async () => {
    storeSession(user, { accessToken: 'access-1', refreshToken: 'refresh-1' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { ok: true } }));

    const result = await apiRequest<{ ok: boolean }>('/health');
    expect(result.data.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/v1/health');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer access-1');
  });

  it('refreshes once on 401 and retries the original request', async () => {
    storeSession(user, { accessToken: 'expired', refreshToken: 'valid-refresh' });
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'expired' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ data: { user, tokens: { accessToken: 'fresh', refreshToken: 'rotated' } } }))
      .mockResolvedValueOnce(jsonResponse({ data: { hello: 'world' } }));

    const result = await apiRequest<{ hello: string }>('/catalog/home');
    expect(result.data.hello).toBe('world');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(window.localStorage.getItem('ss.access')).toBe('fresh');
    expect(window.localStorage.getItem('ss.refresh')).toBe('rotated');
  });

  it('throws a typed ApiError with the server code and request id', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 'ENTITLEMENT_REQUIRED', message: 'Subscription required' }, requestId: 'req_1' }, 403)
    );

    const error = await apiRequest('/playback/sessions', { method: 'POST', body: '{}' }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      code: 'ENTITLEMENT_REQUIRED',
      message: 'Subscription required',
      requestId: 'req_1'
    });
  });

  it('clears the session when refresh fails', async () => {
    storeSession(user, { accessToken: 'expired', refreshToken: 'revoked' });
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'expired' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'revoked' } }, 401));

    await expect(apiRequest('/subscriptions/me')).rejects.toBeInstanceOf(ApiError);
    expect(window.localStorage.getItem('ss.access')).toBeNull();
    expect(window.localStorage.getItem('ss.refresh')).toBeNull();
  });
});
