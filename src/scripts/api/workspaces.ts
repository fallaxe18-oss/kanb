import { apiGet, apiPost, apiPatch, apiDelete } from './client';

export interface Workspace {
  id: string; name: string; slug: string; plan: string; owner_id?: string; created_at?: number; role?: string;
}

export interface WorkspaceMember {
  id: string; name: string; username: string; email: string; initials: string; color: string; role: string; joined_at: number;
}

export interface BoardSummary {
  id: string; title: string; team: string; created_by: string; is_public: number; created_at: number;
}

export async function listWorkspaces(): Promise<{ workspaces: Workspace[] }> {
  return apiGet('/workspaces');
}

export async function getWorkspace(id: string): Promise<{
  workspace: Workspace & { members: WorkspaceMember[]; boards: BoardSummary[] }
}> {
  return apiGet(`/workspaces/${id}`);
}

export async function createWorkspace(name: string, slug?: string): Promise<{ workspace: Workspace }> {
  return apiPost('/workspaces', { name, slug });
}

export async function deleteWorkspace(id: string): Promise<void> {
  await apiDelete(`/workspaces/${id}`);
}

export async function removeMember(workspaceId: string, userId: string): Promise<void> {
  await apiDelete(`/workspaces/${workspaceId}/members/${userId}`);
}

export async function changeRole(workspaceId: string, userId: string, role: string): Promise<void> {
  await apiPatch(`/workspaces/${workspaceId}/members/${userId}`, { role });
}

export async function inviteMember(workspaceId: string, email: string, role?: string): Promise<any> {
  return apiPost(`/workspaces/${workspaceId}/invite`, { email, role });
}

export async function acceptInvite(token: string): Promise<{ workspaceId: string }> {
  return apiPost(`/invitations/${token}/accept`);
}

export async function declineInvite(token: string): Promise<void> {
  await apiPost(`/invitations/${token}/decline`);
}

export async function pendingInvitations(): Promise<{ invitations: any[] }> {
  return apiGet('/invitations/pending');
}

export async function createBoard(workspaceId: string, title?: string, team?: string): Promise<{ board: { id: string } }> {
  return apiPost('/boards', { workspace_id: workspaceId, title, team });
}
