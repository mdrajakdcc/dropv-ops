export const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';
const REFRESH_KEY = 'dropv_ops_refresh';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  bio?: string;
  roles: string[];
  permissions: string[];
};

type ApiOptions = RequestInit & { json?: unknown; _retried?: boolean };

function token() {
  return localStorage.getItem('dropv_ops_token');
}

export function getAccessToken() {
  return token();
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshAccessToken() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.data?.accessToken) return false;
    setSession(data.data.accessToken, data.data.user, data.data.refreshToken);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('dropv:token-refreshed'));
    }
    return true;
  } catch {
    return false;
  }
}

export async function ensureFreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;

  const { json, _retried, ...rest } = options;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      credentials: 'include',
      headers,
      body: json !== undefined ? JSON.stringify(json) : options.body,
    });
  } catch {
    throw new Error('Cannot reach the server. Check that the API is running.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const authPath = path.startsWith('/auth/login') || path.startsWith('/auth/refresh');
    if (res.status === 401 && !_retried && !authPath && getRefreshToken()) {
      const ok = await ensureFreshSession();
      if (ok) return api<T>(path, { ...options, _retried: true });
      clearSession();
    }
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiBlob(path: string, options: ApiOptions = {}): Promise<Blob> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  const t = token();
  if (t) headers.Authorization = `Bearer ${t}`;
  const { json, _retried, ...rest } = options;
  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: 'include',
    headers,
    body: json !== undefined ? JSON.stringify(json) : options.body,
  });
  if (!res.ok) {
    const authPath = path.startsWith('/auth/login') || path.startsWith('/auth/refresh');
    if (res.status === 401 && !_retried && !authPath && getRefreshToken()) {
      const ok = await ensureFreshSession();
      if (ok) return apiBlob(path, { ...options, _retried: true });
      clearSession();
    }
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  }
  return res.blob();
}

export function setSession(accessToken: string, user: AuthUser, refreshToken?: string) {
  localStorage.setItem('dropv_ops_token', accessToken);
  localStorage.setItem('dropv_ops_user', JSON.stringify(user));
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearSession() {
  localStorage.removeItem('dropv_ops_token');
  localStorage.removeItem('dropv_ops_user');
  localStorage.removeItem(REFRESH_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem('dropv_ops_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function can(user: AuthUser | null, ...perms: string[]) {
  if (!user) return false;
  if ((user.roles || []).includes('admin')) return true;
  return perms.some((p) => user.permissions?.includes(p));
}

export function hasRole(user: AuthUser | null, ...keys: string[]) {
  const have = (user?.roles || []).map((r) => String(r).toLowerCase());
  return keys.some((k) => have.includes(k.toLowerCase()));
}
