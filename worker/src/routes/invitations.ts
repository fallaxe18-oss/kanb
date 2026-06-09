import { Hono } from 'hono';
import { getDB, uid } from '../db';
import { requireAuth, getUser } from '../middleware/auth';

const invitations = new Hono();

// POST /api/workspaces/:id/invite — create invitation
invitations.post('/workspaces/:id/invite', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { email, role } = await c.req.json<{ email: string; role?: string }>();
  if (!email?.trim()) return c.json({ error: 'Email is required' }, 400);
  const ws = await db.prepare('SELECT * FROM workspaces WHERE id = ?').bind(id).first<{ id: string; name: string }>();
  if (!ws) return c.json({ error: 'Workspace not found' }, 404);
  const callerRole = await db.prepare(
    'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
  ).bind(id, user.id).first<{ role: string }>();
  if (!callerRole || (callerRole.role !== 'owner' && callerRole.role !== 'admin')) {
    return c.json({ error: 'Insufficient permissions' }, 403);
  }
  // Check if user already exists and is a member
  const existingUser = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email.trim().toLowerCase()).first<{ id: string }>();
  if (existingUser) {
    const alreadyMember = await db.prepare(
      'SELECT 1 FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
    ).bind(id, existingUser.id).first();
    if (alreadyMember) return c.json({ error: 'User is already a member of this workspace' }, 409);
  }
  const inviteId = uid('inv');
  const token = uid('tok');
  const inviteToken = Array.from({ length: 40 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
  await db.prepare(
    'INSERT INTO invitations (id, workspace_id, email, invited_by, role, token, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    inviteId, id, email.trim().toLowerCase(), user.id, role || 'member', inviteToken,
    Date.now() + 7 * 24 * 60 * 60 * 1000
  ).run();
  // Also create a notification for the invited user if they exist
  if (existingUser) {
    const notifId = uid('n');
    await db.prepare(
      'INSERT INTO notifications (id, user_id, type, workspace_id, text, link) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(notifId, existingUser.id, 'invite', id,
      `You've been invited to join "${ws.name}"`,
      `/workspace/${id}`
    ).run();
  }
  return c.json({ invitation: { id: inviteId, token: inviteToken, email: email.trim().toLowerCase(), role: role || 'member' } }, 201);
});

// POST /api/invitations/:token/accept — accept invitation
invitations.post('/invitations/:token/accept', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { token } = c.req.param();
  const inv = await db.prepare(
    'SELECT * FROM invitations WHERE token = ? AND status = ? AND expires_at > ?'
  ).bind(token, 'pending', Date.now()).first<{
    id: string; workspace_id: string; email: string; role: string;
  }>();
  if (!inv) return c.json({ error: 'Invalid or expired invitation' }, 404);
  if (inv.email !== user.email) return c.json({ error: 'This invitation was sent to a different email' }, 403);
  await db.prepare('UPDATE invitations SET status = ? WHERE id = ?').bind('accepted', inv.id).run();
  await db.prepare(
    'INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)'
  ).bind(inv.workspace_id, user.id, inv.role).run();
  return c.json({ success: true, workspaceId: inv.workspace_id });
});

// POST /api/invitations/:token/decline
invitations.post('/invitations/:token/decline', requireAuth, async (c) => {
  const db = getDB();
  const { token } = c.req.param();
  await db.prepare('UPDATE invitations SET status = ? WHERE token = ?').bind('declined', token).run();
  return c.json({ success: true });
});

// GET /api/invitations/pending — list user's pending invitations
invitations.get('/invitations/pending', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const rows = await db.prepare(
    `SELECT i.id, i.workspace_id, i.role, i.token, i.created_at, w.name as workspace_name, w.slug
     FROM invitations i JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.email = ? AND i.status = ? AND i.expires_at > ?
     ORDER BY i.created_at DESC`
  ).bind(user.email, 'pending', Date.now()).all();
  return c.json({ invitations: rows.results });
});

export default invitations;
