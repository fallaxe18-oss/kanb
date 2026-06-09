import { Hono } from 'hono';
import { getDB, uid } from '../db';
import { requireAuth, getUser } from '../middleware/auth';

const workspaces = new Hono();

// GET /api/workspaces — list user's workspaces
workspaces.get('/', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const rows = await db.prepare(
    `SELECT w.id, w.name, w.slug, w.plan, w.owner_id, w.created_at, wm.role
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = ?
     ORDER BY w.created_at DESC`
  ).bind(user.id).all();
  return c.json({ workspaces: rows.results });
});

// POST /api/workspaces — create workspace
workspaces.post('/', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { name, slug } = await c.req.json<{ name: string; slug?: string }>();
  if (!name?.trim()) return c.json({ error: 'Name is required' }, 400);
  const id = uid('ws');
  const wsSlug = slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  await db.prepare(
    'INSERT INTO workspaces (id, owner_id, name, slug) VALUES (?, ?, ?, ?)'
  ).bind(id, user.id, name.trim(), wsSlug).run();
  await db.prepare(
    'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)'
  ).bind(id, user.id, 'owner').run();
  return c.json({ workspace: { id, name: name.trim(), slug: wsSlug, plan: 'free', owner_id: user.id } }, 201);
});

// GET /api/workspaces/:id
workspaces.get('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const ws = await db.prepare(
    `SELECT w.*, wm.role FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE w.id = ?`
  ).bind(user.id, id).first<{ id: string; name: string; slug: string; plan: string; owner_id: string; created_at: number; role: string }>();
  if (!ws) return c.json({ error: 'Workspace not found' }, 404);
  // Get members
  const members = await db.prepare(
    `SELECT u.id, u.name, u.username, u.email, u.initials, u.color, wm.role, wm.joined_at
     FROM workspace_members wm JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ? ORDER BY wm.joined_at ASC`
  ).bind(id).all();
  // Get boards
  const boards = await db.prepare(
    `SELECT id, title, team, created_by, is_public, created_at
     FROM boards WHERE workspace_id = ? ORDER BY created_at ASC`
  ).bind(id).all();
  return c.json({ workspace: ws, members: members.results, boards: boards.results });
});

// DELETE /api/workspaces/:id
workspaces.delete('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const ws = await db.prepare('SELECT * FROM workspaces WHERE id = ?').bind(id).first<{ owner_id: string }>();
  if (!ws) return c.json({ error: 'Workspace not found' }, 404);
  if (ws.owner_id !== user.id) return c.json({ error: 'Only the owner can delete a workspace' }, 403);
  await db.prepare('DELETE FROM workspaces WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// DELETE /api/workspaces/:id/members/:userId
workspaces.delete('/:id/members/:userId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, userId } = c.req.param();
  const ws = await db.prepare('SELECT * FROM workspaces WHERE id = ?').bind(id).first<{ owner_id: string }>();
  if (!ws) return c.json({ error: 'Workspace not found' }, 404);
  // Only owner or admin can remove members
  const callerRole = await db.prepare(
    'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
  ).bind(id, user.id).first<{ role: string }>();
  if (!callerRole || (callerRole.role !== 'owner' && callerRole.role !== 'admin')) {
    return c.json({ error: 'Insufficient permissions' }, 403);
  }
  if (userId === ws.owner_id) return c.json({ error: 'Cannot remove the owner' }, 403);
  await db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
    .bind(id, userId).run();
  await db.prepare('DELETE FROM board_members WHERE board_id IN (SELECT id FROM boards WHERE workspace_id = ?) AND user_id = ?')
    .bind(id, userId).run();
  return c.json({ success: true });
});

// PATCH /api/workspaces/:id/members/:userId — change role
workspaces.patch('/:id/members/:userId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, userId } = c.req.param();
  const { role } = await c.req.json<{ role: string }>();
  if (!['admin', 'member', 'viewer'].includes(role)) {
    return c.json({ error: 'Invalid role. Must be admin, member, or viewer' }, 400);
  }
  const ws = await db.prepare('SELECT * FROM workspaces WHERE id = ?').bind(id).first<{ owner_id: string }>();
  if (!ws) return c.json({ error: 'Workspace not found' }, 404);
  const callerRole = await db.prepare(
    'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
  ).bind(id, user.id).first<{ role: string }>();
  if (!callerRole || (callerRole.role !== 'owner' && callerRole.role !== 'admin')) {
    return c.json({ error: 'Insufficient permissions' }, 403);
  }
  if (userId === ws.owner_id) return c.json({ error: 'Cannot change the owner role' }, 403);
  await db.prepare('UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?')
    .bind(role, id, userId).run();
  return c.json({ success: true });
});

export default workspaces;
