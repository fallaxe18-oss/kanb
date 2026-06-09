import { apiPost, apiGet, apiDelete as apiDel, setToken } from './client';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  name: string;
  initials: string;
  color: string;
}

export async function login(username: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const data = await apiPost<{ token: string; user: AuthUser }>('/auth/login', { username, password });
  setToken(data.token);
  return data;
}

export async function register(data: {
  email: string; username: string; password: string;
  name: string; initials?: string; color?: string;
}): Promise<{ token: string; user: AuthUser; workspace: any; boardId: string }> {
  const res = await apiPost('/auth/register', data);
  setToken(res.token);
  return res;
}

export async function logout(): Promise<void> {
  try { await apiPost('/auth/logout'); } catch {}
  setToken(null);
}

export async function me(): Promise<{ user: AuthUser }> {
  return apiGet('/auth/me');
}
