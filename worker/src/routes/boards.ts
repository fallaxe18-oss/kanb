import { Hono } from 'hono';
import { getDB, uid } from '../db';
import { requireAuth, getUser } from '../middleware/auth';

const boards = new Hono();

type DB = import('@cloudflare/workers-types').D1Database;

async function getBoardAccess(db: DB, boardId: string, userId: string): Promise<{ board: any; role: string } | null> {
  const board = await db.prepare(
    `SELECT b.*, wm.role as ws_role FROM boards b
     JOIN workspaces w ON w.id = b.workspace_id
     JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE b.id = ?`
  ).bind(userId, boardId).first<any>();
  if (!board) return null;
  const bm = await db.prepare(
    'SELECT role FROM board_members WHERE board_id = ? AND user_id = ?'
  ).bind(boardId, userId).first<{ role: string }>();
  return { board, role: bm?.role || board.ws_role };
}

boards.get('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  const { board } = access;

  const lists = await db.prepare('SELECT * FROM lists WHERE board_id = ? ORDER BY position ASC').bind(id).all();
  const labels = await db.prepare('SELECT * FROM labels WHERE board_id = ? ORDER BY name ASC').bind(id).all();
  const cards = await db.prepare('SELECT * FROM cards WHERE board_id = ? ORDER BY position ASC').bind(id).all();

  const cardIds = (cards.results as any[]).map((c: any) => c.id);
  let cardLabels: any[] = [];
  let cardAssignees: any[] = [];
  let checklistItems: any[] = [];
  let comments: any[] = [];

  if (cardIds.length > 0) {
    const placeholders = cardIds.map(() => '?').join(',');
    cardLabels = (await db.prepare(
      `SELECT cl.card_id, l.id, l.name, l.color FROM card_labels cl JOIN labels l ON l.id = cl.label_id WHERE cl.card_id IN (${placeholders})`
    ).bind(...cardIds).all()).results as any[];
    cardAssignees = (await db.prepare(
      `SELECT ca.card_id, u.id, u.name, u.initials, u.color FROM card_assignees ca JOIN users u ON u.id = ca.user_id WHERE ca.card_id IN (${placeholders})`
    ).bind(...cardIds).all()).results as any[];
    checklistItems = (await db.prepare(
      `SELECT * FROM checklist_items WHERE card_id IN (${placeholders}) ORDER BY position ASC`
    ).bind(...cardIds).all()).results as any[];
    comments = (await db.prepare(
      `SELECT cm.*, u.name as user_name, u.initials as user_initials, u.color as user_color
       FROM comments cm JOIN users u ON u.id = cm.user_id
       WHERE cm.card_id IN (${placeholders}) ORDER BY cm.created_at ASC`
    ).bind(...cardIds).all()).results as any[];
  }

  const members = await db.prepare(
    `SELECT u.id, u.name, u.username, u.email, u.initials, u.color, wm.role
     FROM workspace_members wm JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ? ORDER BY u.name ASC`
  ).bind(board.workspace_id).all();

  return c.json({
    board: {
      id: board.id, workspace_id: board.workspace_id, title: board.title,
      team: board.team, is_public: !!board.is_public, created_by: board.created_by, created_at: board.created_at,
    },
    lists: lists.results,
    labels: labels.results,
    cards: (cards.results as any[]).map((c: any) => ({
      ...c,
      labels: cardLabels.filter((cl: any) => cl.card_id === c.id),
      assignees: cardAssignees.filter((ca: any) => ca.card_id === c.id),
      checklist: checklistItems.filter((ci: any) => ci.card_id === c.id),
      comments: comments.filter((cm: any) => cm.card_id === c.id),
    })),
    members: members.results,
    role: access.role,
  });
});

boards.post('/', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { workspace_id, title, team } = await c.req.json<{ workspace_id: string; title?: string; team?: string }>();
  if (!workspace_id) return c.json({ error: 'workspace_id is required' }, 400);

  const member = await db.prepare(
    'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
  ).bind(workspace_id, user.id).first<{ role: string }>();
  if (!member || member.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);

  const id = uid('b');
  await db.prepare('INSERT INTO boards (id, workspace_id, title, team, created_by) VALUES (?, ?, ?, ?, ?)')
    .bind(id, workspace_id, title || 'Untitled Board', team || '', user.id).run();

  const defaultLists = ['Backlog', 'In progress', 'Review', 'Done'];
  const colors = ['#97866c', '#a87b0a', '#c43d12', '#4a6932'];
  for (let i = 0; i < defaultLists.length; i++) {
    const listId = uid('l');
    await db.prepare('INSERT INTO lists (id, board_id, title, color, position) VALUES (?, ?, ?, ?, ?)')
      .bind(listId, id, defaultLists[i], colors[i], i).run();
  }
  return c.json({ board: { id, workspace_id, title: title || 'Untitled Board', team: team || '', created_by: user.id } }, 201);
});

boards.patch('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { title, team } = await c.req.json<{ title?: string; team?: string }>();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  if (title) await db.prepare('UPDATE boards SET title = ? WHERE id = ?').bind(title, id).run();
  if (team !== undefined) await db.prepare('UPDATE boards SET team = ? WHERE id = ?').bind(team, id).run();
  return c.json({ success: true });
});

boards.delete('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role !== 'owner' && access.role !== 'admin') return c.json({ error: 'Insufficient permissions' }, 403);
  await db.prepare('DELETE FROM boards WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

boards.post('/:id/lists', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { title, color } = await c.req.json<{ title: string; color?: string }>();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const maxPos = await db.prepare('SELECT COALESCE(MAX(position), -1) + 1 as next_pos FROM lists WHERE board_id = ?').bind(id).first<{ next_pos: number }>();
  const listId = uid('l');
  await db.prepare('INSERT INTO lists (id, board_id, title, color, position) VALUES (?, ?, ?, ?, ?)')
    .bind(listId, id, title, color || '#97866c', maxPos?.next_pos || 0).run();
  return c.json({ list: { id: listId, board_id: id, title, color: color || '#97866c' } }, 201);
});

boards.patch('/:id/lists/:listId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, listId } = c.req.param();
  const { title, color } = await c.req.json<{ title?: string; color?: string }>();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  if (title) await db.prepare('UPDATE lists SET title = ? WHERE id = ?').bind(title, listId).run();
  if (color) await db.prepare('UPDATE lists SET color = ? WHERE id = ?').bind(color, listId).run();
  return c.json({ success: true });
});

boards.delete('/:id/lists/:listId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, listId } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role !== 'owner' && access.role !== 'admin') return c.json({ error: 'Insufficient permissions' }, 403);
  await db.prepare('DELETE FROM lists WHERE id = ?').bind(listId).run();
  return c.json({ success: true });
});

// ── Share Tokens (invite/join by link) ──

// List active share tokens for a board
boards.get('/:id/share', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  const tokens = await db.prepare(
    'SELECT s.id, s.token, s.created_at, u.name as created_by_name FROM share_tokens s JOIN users u ON u.id = s.created_by WHERE s.board_id = ? AND s.is_active = 1 ORDER BY s.created_at DESC'
  ).bind(id).all();
  return c.json({ tokens: tokens.results });
});

// Generate a share token for a board (existing active token is reused)
boards.post('/:id/share', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);

  // Reuse existing active token, or create a new one
  let existing = await db.prepare(
    'SELECT id, token FROM share_tokens WHERE board_id = ? AND is_active = 1 LIMIT 1'
  ).bind(id).first<{ id: string; token: string }>();
  if (existing) {
    return c.json({ token: existing.token, board_id: id });
  }

  const tokenId = uid('st');
  const rawToken = crypto.randomUUID();
  await db.prepare(
    'INSERT INTO share_tokens (id, board_id, token, created_by) VALUES (?, ?, ?, ?)'
  ).bind(tokenId, id, rawToken, user.id).run();
  return c.json({ token: rawToken, board_id: id }, 201);
});

// Revoke a share token
boards.post('/:id/share/revoke', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getBoardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Board not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);

  await db.prepare(
    'UPDATE share_tokens SET is_active = 0 WHERE board_id = ?'
  ).bind(id).run();
  return c.json({ success: true });
});

// Join a board via share token (no auth required — validates token first)
boards.get('/join/:token', async (c) => {
  const db = getDB();
  const { token } = c.req.param();

  const share = await db.prepare(
    `SELECT s.board_id, b.workspace_id FROM share_tokens s
     JOIN boards b ON b.id = s.board_id
     WHERE s.token = ? AND s.is_active = 1`
  ).bind(token).first<{ board_id: string; workspace_id: string }>();
  if (!share) return c.json({ error: 'Invalid or expired share link' }, 404);

  return c.json({ board_id: share.board_id, workspace_id: share.workspace_id });
});

// Accept a share token — adds user to workspace and returns board data
boards.post('/join/:token', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { token } = c.req.param();

  const share = await db.prepare(
    `SELECT s.board_id, b.workspace_id FROM share_tokens s
     JOIN boards b ON b.id = s.board_id
     WHERE s.token = ? AND s.is_active = 1`
  ).bind(token).first<{ board_id: string; workspace_id: string }>();
  if (!share) return c.json({ error: 'Invalid or expired share link' }, 404);

  // Check if user is already a workspace member
  const existing = await db.prepare(
    'SELECT user_id FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
  ).bind(share.workspace_id, user.id).first();
  if (!existing) {
    await db.prepare(
      'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)'
    ).bind(share.workspace_id, user.id, 'member').run();
  }

  // Load and return the board data (reuse the logic from GET /:id)
  const board = await db.prepare(
    'SELECT * FROM boards WHERE id = ?'
  ).bind(share.board_id).first<any>();
  if (!board) return c.json({ error: 'Board not found' }, 404);

  const lists = await db.prepare('SELECT * FROM lists WHERE board_id = ? ORDER BY position ASC').bind(share.board_id).all();
  const labels = await db.prepare('SELECT * FROM labels WHERE board_id = ? ORDER BY name ASC').bind(share.board_id).all();
  const cards = await db.prepare('SELECT * FROM cards WHERE board_id = ? ORDER BY position ASC').bind(share.board_id).all();

  const cardIds = (cards.results as any[]).map((c: any) => c.id);
  let cardLabels: any[] = [];
  let cardAssignees: any[] = [];
  let checklistItems: any[] = [];
  let comments: any[] = [];

  if (cardIds.length > 0) {
    const ph = cardIds.map(() => '?').join(',');
    cardLabels = (await db.prepare(
      `SELECT cl.card_id, l.id, l.name, l.color FROM card_labels cl JOIN labels l ON l.id = cl.label_id WHERE cl.card_id IN (${ph})`
    ).bind(...cardIds).all()).results as any[];
    cardAssignees = (await db.prepare(
      `SELECT ca.card_id, u.id, u.name, u.initials, u.color FROM card_assignees ca JOIN users u ON u.id = ca.user_id WHERE ca.card_id IN (${ph})`
    ).bind(...cardIds).all()).results as any[];
    checklistItems = (await db.prepare(
      `SELECT * FROM checklist_items WHERE card_id IN (${ph}) ORDER BY position ASC`
    ).bind(...cardIds).all()).results as any[];
    comments = (await db.prepare(
      `SELECT cm.*, u.name as user_name, u.initials as user_initials, u.color as user_color
       FROM comments cm JOIN users u ON u.id = cm.user_id
       WHERE cm.card_id IN (${ph}) ORDER BY cm.created_at ASC`
    ).bind(...cardIds).all()).results as any[];
  }

  const members = await db.prepare(
    `SELECT u.id, u.name, u.username, u.email, u.initials, u.color, wm.role
     FROM workspace_members wm JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ? ORDER BY u.name ASC`
  ).bind(board.workspace_id).all();

  return c.json({
    board: {
      id: board.id, workspace_id: board.workspace_id, title: board.title,
      team: board.team, is_public: !!board.is_public, created_by: board.created_by, created_at: board.created_at,
    },
    lists: lists.results,
    labels: labels.results,
    cards: (cards.results as any[]).map((c: any) => ({
      ...c,
      labels: cardLabels.filter((cl: any) => cl.card_id === c.id),
      assignees: cardAssignees.filter((ca: any) => ca.card_id === c.id),
      checklist: checklistItems.filter((ci: any) => ci.card_id === c.id),
      comments: comments.filter((cm: any) => cm.card_id === c.id),
    })),
    members: members.results,
    role: 'member',
  });
});

export default boards;
