'use client';

/**
 * Cliente HTTP del panel. El access token vive en memoria; el refresh token se guarda en
 * sessionStorage (se borra al cerrar la pestaña). Ver SECURITY.md: la evolución prevista es
 * una cookie httpOnly emitida por un BFF.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

let accessToken: string | null = null;
const REFRESH_KEY = 'waa.refresh';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) {
    super(message);
  }
}

export function hasSession(): boolean {
  return typeof window !== 'undefined' && !!sessionStorage.getItem(REFRESH_KEY);
}

export async function login(email: string, password: string) {
  const res = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.message ?? 'Error de autenticación', res.status, body);
  accessToken = body.accessToken;
  sessionStorage.setItem(REFRESH_KEY, body.refreshToken);
}

export async function logout() {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  accessToken = null;
  sessionStorage.removeItem(REFRESH_KEY);
  if (refreshToken) await fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }) }).catch(() => undefined);
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refreshToken = sessionStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return false;
    const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
    if (!res.ok) {
      sessionStorage.removeItem(REFRESH_KEY);
      return false;
    }
    const body = await res.json();
    accessToken = body.accessToken;
    sessionStorage.setItem(REFRESH_KEY, body.refreshToken);
    return true;
  })().finally(() => (refreshing = null));
  return refreshing;
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  if (!accessToken && !(await refresh())) throw new ApiError('Sesión expirada', 401);
  const doFetch = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}),
        ...init.headers,
        authorization: `Bearer ${accessToken}`,
      },
    });
  let res = await doFetch();
  if (res.status === 401 && (await refresh())) res = await doFetch();
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = Array.isArray(body?.issues) ? body.issues.map((i: { path: string; message: string }) => `${i.path}: ${i.message}`).join('; ') : body?.message;
    throw new ApiError(msg ?? `Error ${res.status}`, res.status, body);
  }
  return body as T;
}
