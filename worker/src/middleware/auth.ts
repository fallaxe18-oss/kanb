import { getDB } from '../db';
import type { Context, Next } from 'hono';

declare module 'hono' {
  interface ContextVariableMap {
    user: { id: string; name: string; username: string; email: string; initials: string; color: string };
  }
}

export async function requireAuth(c: Context, next: Next) {
  const db = getDB();
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const token = authHeader.slice(7);
  const session = await db.prepare(
    `SELECT s.user_id, u.id, u.name, u.username, u.email, u.initials, u.color
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?`
  ).bind(token, Date.now()).first<{
    user_id: string; id: string; name: string; username: string;
    email: string; initials: string; color: string;
  }>();
  if (!session) {
    return c.json({ error: 'Invalid or expired session' }, 401);
  }
  c.set('user', {
    id: session.id,
    name: session.name,
    username: session.username,
    email: session.email,
    initials: session.initials,
    color: session.color,
  });
  await next();
}

export function getUser(c: Context): { id: string; name: string; username: string; email: string; initials: string; color: string } {
  return c.get('user');
}