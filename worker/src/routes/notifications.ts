import { Hono } from 'hono';
import { getDB } from '../db';
import { requireAuth, getUser } from '../middleware/auth';

const notifications = new Hono();

// GET /api/notifications — list user's notifications
notifications.get('/', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const rows = await db.prepare(
    `SELECT n.*, w.name as workspace_name FROM notifications n
     JOIN workspaces w ON w.id = n.workspace_id
     WHERE n.user_id = ?
     ORDER BY n.created_at DESC LIMIT 50`
  ).bind(user.id).all();
  return c.json({ notifications: rows.results });
});

// GET /api/notifications/unread-count
notifications.get('/unread-count', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const result = await db.prepare(
    'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND read = 0'
  ).bind(user.id).first<{ count: number }>();
  return c.json({ count: result?.count || 0 });
});

// PATCH /api/notifications/:id/read
notifications.patch('/:id/read', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  await db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  return c.json({ success: true });
});

// POST /api/notifications/read-all
notifications.post('/read-all', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  await db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').bind(user.id).run();
  return c.json({ success: true });
});

export default notifications;
