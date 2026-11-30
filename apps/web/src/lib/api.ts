function getDynamicApiUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol}//${host}:4000/api/v1`;
    }
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
}

function getDynamicCustomerWebUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol}//${host}:3001`;
    }
  }
  return process.env.NEXT_PUBLIC_CUSTOMER_WEB_URL || 'http://localhost:3001';
}

export const API_URL = getDynamicApiUrl();
export const CUSTOMER_WEB_URL = getDynamicCustomerWebUrl();

// Session-scoped access token storage with in-memory caching
let inMemoryAccessToken: string | null = typeof window !== 'undefined' ? sessionStorage.getItem('vm_token') : null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) sessionStorage.setItem('vm_token', token);
      else sessionStorage.removeItem('vm_token');
    } catch {}
  }
}

export function getAccessToken(): string | null {
  if (!inMemoryAccessToken && typeof window !== 'undefined') {
    try {
      inMemoryAccessToken = sessionStorage.getItem('vm_token');
    } catch {}
  }
  return inMemoryAccessToken;
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.accessToken) {
          setAccessToken(json.data.accessToken);
          return json.data.accessToken as string;
        }
      }
      setAccessToken(null);
      return null;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && !options.skipAuthRefresh && path !== '/auth/refresh') {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers['Authorization'] = `Bearer ${newToken}`;
      res = await fetch(`${API_URL}${path}`, {
        ...options,
        headers,
        credentials: 'include',
      });
    }
  }

  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  return json.data as T;
}
