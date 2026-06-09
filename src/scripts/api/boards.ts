import { apiGet, apiPost, apiPatch, apiDelete } from './client';

export interface BoardData {
  board: {
    id: string; workspace_id: string; title: string; team: string;
    is_public: boolean; created_by: string; created_at: number;
  };
  lists: any[];
  labels: any[];
  cards: any[];
  members: any[];
  role: string;
}

export async function getBoard(id: string): Promise<BoardData> {
  return apiGet(`/boards/${id}`);
}

export async function updateBoard(id: string, data: { title?: string; team?: string }): Promise<void> {
  await apiPatch(`/boards/${id}`, data);
}

export async function deleteBoard(id: string): Promise<void> {
  await apiDelete(`/boards/${id}`);
}

export async function generateShareToken(boardId: string): Promise<{ token: string; board_id: string }> {
  return apiPost(`/boards/${boardId}/share`);
}

export async function revokeShareToken(boardId: string): Promise<{ success: boolean }> {
  return apiPost(`/boards/${boardId}/share/revoke`);
}

export async function listShareTokens(boardId: string): Promise<{ tokens: Array<{ id: string; token: string; created_at: number; created_by_name: string }> }> {
  return apiGet(`/boards/${boardId}/share`);
}

export async function joinBoard(token: string): Promise<BoardData> {
  return apiPost(`/boards/join/${token}`);
}

export async function createList(boardId: string, title: string, color?: string): Promise<{ list: any }> {
  return apiPost(`/boards/${boardId}/lists`, { title, color });
}

export async function updateList(boardId: string, listId: string, data: { title?: string; color?: string }): Promise<void> {
  await apiPatch(`/boards/${boardId}/lists/${listId}`, data);
}

export async function deleteList(boardId: string, listId: string): Promise<void> {
  await apiDelete(`/boards/${boardId}/lists/${listId}`);
}
