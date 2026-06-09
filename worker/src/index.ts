import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { setDB, getDB } from './db';
import { requireAuth, getUser } from './middleware/auth';
import authRoutes from './routes/auth';
import boardRoutes from './routes/boards';
import cardRoutes from './routes/cards';
import workspaceRoutes from './routes/workspaces';
import invitationRoutes from './routes/invitations';
import notificationRoutes from './routes/notifications';
import { BoardRoom } from './durable-objects/board-room';

export type Env = {
  DB: D1Database;
  R2: R2Bucket;
  JWT_SECRET: string;
  BOARD_ROOM: DurableObjectNamespace<import('./durable-objects/board-room').BoardRoom>;
};

const app = new Hono<{ Bindings: Env }>();

app.use('/*', cors({
  origin: ['https://kanbanboardfree.xyz', 'http://localhost:4321', 'http://localhost:3000'],
  credentials: true,
}));

app.use('/*', async (c, next) => {
  setDB(c.env.DB);
  await next();
});

app.get('/api/health', (c) => c.json({ status: 'ok', time: Date.now() }));

// WebSocket upgrade — forward to Durable Object
app.get('/ws', async (c) => {
  const boardId = c.req.query('boardId');
  const token = c.req.query('token');
  const userId = c.req.query('userId') || 'anonymous';
  const userName = c.req.query('userName') || 'Anonymous';

  if (!boardId) {
    return c.json({ error: 'boardId required' }, 400);
  }

  // Validate token if provided
  if (token) {
    const db = getDB();
    const session = await db.prepare(
      `SELECT s.user_id, u.id, u.name, u.username FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`
    ).bind(token, Date.now()).first<{ user_id: string; id: string; name: string; username: string }>();
    if (!session) {
      return c.json({ error: 'Invalid session' }, 401);
    }
  }

  const doId = c.env.BOARD_ROOM.idFromName(`board-${boardId}`);
  const stub = c.env.BOARD_ROOM.get(doId);

  const url = new URL(c.req.url);
  url.searchParams.set('boardId', boardId);
  url.searchParams.set('userId', userId);
  url.searchParams.set('userName', userName);

  const doRequest = new Request(url.toString(), c.req.raw);
  return stub.fetch(doRequest);
});

app.route('/api/auth', authRoutes);
app.route('/api/boards', boardRoutes);
app.route('/api/cards', cardRoutes);
app.route('/api/workspaces', workspaceRoutes);
app.route('/api', invitationRoutes);
app.route('/api/notifications', notificationRoutes);

// Serve attachment files from R2
app.get('/api/attachments/file/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();

  const row = await db.prepare(
    'SELECT a.id, a.name, a.type, a.card_id FROM attachments a JOIN cards c ON c.id = a.card_id JOIN lists l ON l.id = c.list_id JOIN boards b ON b.id = l.board_id JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ? WHERE a.id = ?'
  ).bind(user.id, id).first<{ id: string; name: string; type: string; card_id: string }>();
  if (!row) return c.json({ error: 'Attachment not found' }, 404);

  const r2Key = `attachments/${row.card_id}/${id}-${row.name}`;
  const obj = await c.env.R2.get(r2Key);
  if (!obj) return c.json({ error: 'File not found' }, 404);

  return new Response(obj.body, {
    headers: {
      'Content-Type': row.type || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${row.name}"`,
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

export { BoardRoom };
export default app;
