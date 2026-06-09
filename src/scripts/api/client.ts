// Base API client
const API_BASE = (() => {
  if (import.meta.env.DEV) return 'http://localhost:8787/api';
  // In production, the worker is deployed alongside the site
  // Change this to your worker URL after deploy
  return 'https://kanban-api.kanbanboardfree.xyz/api';
})();

function getToken(): string | null {
  try { return localStorage.getItem('stack.api_token'); }
  catch { return null; }
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem('stack.api_token', token);
  else localStorage.removeItem('stack.api_token');
}

export function getTokenValue(): string | null {
  return getToken();
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  let data: any;
  try { data = await res.json() as any; } catch { data = {}; }

  if (res.status === 401) {
    setToken(null);
    localStorage.removeItem('stack.api_token');
    const isLoginPage = window.location.pathname.includes('/login') || document.querySelector('.auth-overlay');
    if (!isLoginPage) {
      window.location.reload();
    }
    throw new ApiError(401, data?.error || 'Unauthorized');
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `API error ${res.status}`);
  }
  return data as T;
}

// Convenience methods
export const apiGet = <T>(path: string) => api<T>(path);
export const apiPost = <T>(path: string, body?: any) => api<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
export const apiPatch = <T>(path: string, body?: any) => api<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined });
export const apiDelete = <T>(path: string) => api<T>(path, { method: 'DELETE' });
