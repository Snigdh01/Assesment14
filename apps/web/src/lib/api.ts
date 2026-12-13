import type { User } from './types';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

const ACCESS_KEY = 'ss.access';
const REFRESH_KEY = 'ss.refresh';
const USER_KEY = 'ss.user';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public requestId?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function getStoredUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function storeSession(user: User, tokens: { accessToken: string; refreshToken: string }) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
}

interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

async function parseError(response: Response): Promise<ApiError> {
  let body: { error?: { code?: string; message?: string }; requestId?: string } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(
    response.status,
    body.error?.code ?? 'HTTP_ERROR',
    body.error?.message ?? `Request failed with status ${response.status}`,
    body.requestId
  );
}

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    });
    if (!response.ok) {
      clearSession();
      return false;
    }
    const body = (await response.json()) as Envelope<{ user: User; tokens: { accessToken: string; refreshToken: string } }>;
    storeSession(body.data.user, body.data.tokens);
    return true;
  } catch {
    return false;
  }
}

async function requestRaw(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const token = getAccessToken();
  if (token) headers.set('authorization', `Bearer ${token}`);
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 401 && retry && (await refreshAccessToken())) {
    return requestRaw(path, init, false);
  }
  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<Envelope<T>> {
  const response = await requestRaw(path, init);
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return { data: undefined as T };
  return (await response.json()) as Envelope<T>;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    apiRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' })
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ENTITLEMENT_REQUIRED') return 'An active subscription is required to play this title.';
    if (error.code === 'DEVICE_LIMIT_REACHED') return error.message;
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
