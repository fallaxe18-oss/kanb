import { apiGet, apiPatch, apiPost } from './client';

export async function listNotifications(): Promise<{ notifications: any[] }> {
  return apiGet('/notifications');
}

export async function unreadCount(): Promise<{ count: number }> {
  return apiGet('/notifications/unread-count');
}

export async function markRead(id: string): Promise<void> {
  await apiPatch(`/notifications/${id}/read`);
}

export async function markAllRead(): Promise<void> {
  await apiPost('/notifications/read-all');
}
