import { apiGet, apiPost, apiPatch, apiDelete } from './client';

export async function createCard(data: {
  list_id: string; title?: string; description?: string; due?: number | null;
  cover?: string | null; labels?: string[]; assignees?: string[];
  checklist?: { text: string; done?: boolean }[];
}): Promise<{ card: any }> {
  return apiPost('/cards', data);
}

export async function getCard(id: string): Promise<{ card: any }> {
  return apiGet(`/cards/${id}`);
}

export async function updateCard(id: string, patch: any): Promise<void> {
  await apiPatch(`/cards/${id}`, patch);
}

export async function deleteCard(id: string): Promise<void> {
  await apiDelete(`/cards/${id}`);
}

export async function moveCard(id: string, listId: string, position?: number): Promise<void> {
  await apiPost(`/cards/${id}/move`, { list_id: listId, position });
}

export async function addComment(cardId: string, text: string): Promise<{ comment: any }> {
  return apiPost(`/cards/${cardId}/comments`, { text });
}

export async function addChecklistItem(cardId: string, text: string): Promise<{ item: any }> {
  return apiPost(`/cards/${cardId}/checklist`, { text });
}

export async function toggleChecklistItem(cardId: string, itemId: string): Promise<{ done: boolean }> {
  return apiPatch(`/cards/${cardId}/checklist/${itemId}`);
}

export async function deleteChecklistItem(cardId: string, itemId: string): Promise<void> {
  await apiDelete(`/cards/${cardId}/checklist/${itemId}`);
}

export async function setLabels(cardId: string, labelIds: string[]): Promise<void> {
  await apiPatch(`/cards/${cardId}/labels`, { label_ids: labelIds });
}

export async function setAssignees(cardId: string, assigneeIds: string[]): Promise<void> {
  await apiPatch(`/cards/${cardId}/assignees`, { assignee_ids: assigneeIds });
}

export async function uploadAttachment(cardId: string, file: File): Promise<{ attachment: any }> {
  const formData = new FormData();
  formData.append('file', file);
  const token = localStorage.getItem('stack.api_token');
  const API_BASE = import.meta.env.DEV ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
  const res = await fetch(`${API_BASE}/cards/${cardId}/attachments`, {
    method: 'POST',
    headers: token ? { 'Authorization': `Bearer ${token}` } : {},
    body: formData,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Upload failed (${res.status})`);
  }
  return res.json();
}

export async function listAttachments(cardId: string): Promise<{ attachments: any[] }> {
  return apiGet(`/cards/${cardId}/attachments`);
}

export async function deleteAttachment(cardId: string, attachmentId: string): Promise<void> {
  await apiDelete(`/cards/${cardId}/attachments/${attachmentId}`);
}
