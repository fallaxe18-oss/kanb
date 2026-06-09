import { Hono } from 'hono';
import { getDB, uid } from '../db';
import { requireAuth, getUser } from '../middleware/auth';

type Env = {
  DB: D1Database;
  R2: R2Bucket;
};

const cards = new Hono<{ Bindings: Env }>();

// Helper: check card access
async function getCardAccess(db: D1Database, cardId: string, userId: string): Promise<{ card: any; boardId: string; workspaceId: string; role: string } | null> {
  const card = await db.prepare(
    `SELECT c.*, l.board_id FROM cards c
     JOIN lists l ON l.id = c.list_id
     WHERE c.id = ?`
  ).bind(cardId).first<any>();
  if (!card) return null;
  // Check access via workspace membership
  const access = await db.prepare(
    `SELECT wm.role, b.workspace_id FROM workspace_members wm
     JOIN boards b ON b.workspace_id = wm.workspace_id
     WHERE b.id = ? AND wm.user_id = ?`
  ).bind(card.board_id, userId).first<{ role: string; workspace_id: string }>();
  if (!access) return null;
  // Board-level override
  const bm = await db.prepare(
    'SELECT role FROM board_members WHERE board_id = ? AND user_id = ?'
  ).bind(card.board_id, userId).first<{ role: string }>();
  return { card, boardId: card.board_id, workspaceId: access.workspace_id, role: bm?.role || access.role };
}

// Helper: create notification
async function createNotif(db: D1Database, userId: string, type: string, cardId: string, workspaceId: string, text: string, link: string) {
  const id = uid('n');
  await db.prepare(
    'INSERT INTO notifications (id, user_id, type, card_id, workspace_id, text, link) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, userId, type, cardId, workspaceId, text, link).run();
}

// POST /api/cards — create card
cards.post('/', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { list_id, title, description, due, cover, labels, assignees, checklist } = await c.req.json<{
    list_id: string; title?: string; description?: string; due?: number | null;
    cover?: string | null; labels?: string[]; assignees?: string[];
    checklist?: { text: string; done?: boolean }[];
  }>();
  if (!list_id) return c.json({ error: 'list_id is required' }, 400);
  // Get the board_id from the list
  const list = await db.prepare('SELECT id, board_id FROM lists WHERE id = ?').bind(list_id).first<{ id: string; board_id: string }>();
  if (!list) return c.json({ error: 'List not found' }, 404);
  // Check permissions via board
  const access = await getCardAccessByBoard(db, list.board_id, user.id);
  if (!access || access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  // Get max position
  const maxPos = await db.prepare(
    'SELECT COALESCE(MAX(position), -1) + 1 as next_pos FROM cards WHERE list_id = ?'
  ).bind(list_id).first<{ next_pos: number }>();
  const cardId = uid('c');
  await db.prepare(
    'INSERT INTO cards (id, board_id, list_id, title, description, due, cover, position, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(cardId, list.board_id, list_id, title || 'Untitled', description || '', due || null, cover || null, maxPos?.next_pos || 0, user.id).run();
  // Labels
  if (labels?.length) {
    for (const lblId of labels) {
      await db.prepare('INSERT OR IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)').bind(cardId, lblId).run();
    }
  }
  // Assignees
  if (assignees?.length) {
    for (const aId of assignees) {
      await db.prepare('INSERT OR IGNORE INTO card_assignees (card_id, user_id) VALUES (?, ?)').bind(cardId, aId).run();
      // Notify assignee
await createNotif(db, aId, 'assigned', cardId, access.board.workspace_id,
user.name + ' assigned you to "' + (title || 'Untitled') + '"',
`/board/${list.board_id}/card/${cardId}`);
    }
  }
  // Checklist
  if (checklist?.length) {
    for (let i = 0; i < checklist.length; i++) {
      const ciId = uid('ci');
      await db.prepare(
        'INSERT INTO checklist_items (id, card_id, text, done, position) VALUES (?, ?, ?, ?, ?)'
      ).bind(ciId, cardId, checklist[i].text, checklist[i].done ? 1 : 0, i).run();
    }
  }
  // Activity log
  const actId = uid('a');
  await db.prepare(
    'INSERT INTO activity (id, card_id, user_id, action) VALUES (?, ?, ?, ?)'
  ).bind(actId, cardId, user.id, 'Created.').run();
  return c.json({ card: { id: cardId, list_id, board_id: list.board_id, title, description, due, cover } }, 201);
});

// Helper
async function getCardAccessByBoard(db: D1Database, boardId: string, userId: string): Promise<{ board: any; role: string } | null> {
  const board = await db.prepare(
    `SELECT b.*, wm.role as ws_role FROM boards b
     JOIN workspaces w ON w.id = b.workspace_id
     JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE b.id = ?`
  ).bind(userId, boardId).first<any>();
  if (!board) return null;
  const bm = await db.prepare('SELECT role FROM board_members WHERE board_id = ? AND user_id = ?')
    .bind(boardId, userId).first<{ role: string }>();
  return { board, role: bm?.role || board.ws_role };
}

// GET /api/cards/:id
cards.get('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  const { card } = access;
  const labels = (await db.prepare(
    'SELECT l.* FROM card_labels cl JOIN labels l ON l.id = cl.label_id WHERE cl.card_id = ?'
  ).bind(id).all()).results;
  const assignees = (await db.prepare(
    'SELECT u.id, u.name, u.initials, u.color FROM card_assignees ca JOIN users u ON u.id = ca.user_id WHERE ca.card_id = ?'
  ).bind(id).all()).results;
  const checklist = (await db.prepare(
    'SELECT * FROM checklist_items WHERE card_id = ? ORDER BY position ASC'
  ).bind(id).all()).results;
  const comments = (await db.prepare(
    `SELECT cm.*, u.name as user_name, u.initials as user_initials, u.color as user_color
     FROM comments cm JOIN users u ON u.id = cm.user_id WHERE cm.card_id = ? ORDER BY cm.created_at ASC`
  ).bind(id).all()).results;
  const activity = (await db.prepare(
    `SELECT a.*, u.name as user_name FROM activity a JOIN users u ON u.id = a.user_id WHERE a.card_id = ? ORDER BY a.created_at DESC LIMIT 50`
  ).bind(id).all()).results;
  const attachments = (await db.prepare(
    'SELECT id, name, type, size, added_at FROM attachments WHERE card_id = ? ORDER BY added_at ASC'
  ).bind(id).all()).results;
  const base = new URL(c.req.url);
  const attachList = (attachments || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    url: `${base.origin}/api/attachments/file/${r.id}`,
    type: r.type,
    size: r.size,
    addedAt: new Date(r.added_at).getTime(),
  }));
  return c.json({
    card: { ...card, labels, assignees, checklist, comments, activity, attachments: attachList },
  });
});

// PATCH /api/cards/:id
cards.patch('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const patch = await c.req.json<{
    title?: string; description?: string; due?: number | null; cover?: string | null; list_id?: string; position?: number;
  }>();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const { card } = access;
  if (patch.title !== undefined) await db.prepare('UPDATE cards SET title = ? WHERE id = ?').bind(patch.title, id).run();
  if (patch.description !== undefined) await db.prepare('UPDATE cards SET description = ? WHERE id = ?').bind(patch.description, id).run();
  if (patch.due !== undefined) await db.prepare('UPDATE cards SET due = ? WHERE id = ?').bind(patch.due, id).run();
  if (patch.cover !== undefined) await db.prepare('UPDATE cards SET cover = ? WHERE id = ?').bind(patch.cover, id).run();
  if (patch.list_id !== undefined) await db.prepare('UPDATE cards SET list_id = ?, updated_at = ? WHERE id = ?').bind(patch.list_id, Date.now(), id).run();
  if (patch.position !== undefined) await db.prepare('UPDATE cards SET position = ? WHERE id = ?').bind(patch.position, id).run();
  await db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').bind(Date.now(), id).run();
  // Log activity for moves
  if (patch.list_id && patch.list_id !== card.list_id) {
    const oldList = await db.prepare('SELECT title FROM lists WHERE id = ?').bind(card.list_id).first<{ title: string }>();
    const newList = await db.prepare('SELECT title FROM lists WHERE id = ?').bind(patch.list_id).first<{ title: string }>();
    const actId = uid('a');
    await db.prepare(
      'INSERT INTO activity (id, card_id, user_id, action) VALUES (?, ?, ?, ?)'
    ).bind(actId, id, user.id, `Moved from "${oldList?.title || '?'}" to "${newList?.title || '?'}".`).run();
  }
  return c.json({ success: true });
});

// DELETE /api/cards/:id
cards.delete('/:id', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  await db.prepare('DELETE FROM cards WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// POST /api/cards/:id/comments
cards.post('/:id/comments', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { text } = await c.req.json<{ text: string }>();
  if (!text?.trim()) return c.json({ error: 'Text is required' }, 400);
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const { card, boardId, workspaceId } = access;
  const commentId = uid('cm');
  await db.prepare(
    'INSERT INTO comments (id, card_id, user_id, text) VALUES (?, ?, ?, ?)'
  ).bind(commentId, id, user.id, text.trim()).run();
  // Activity log
  const actId = uid('a');
  await db.prepare(
    'INSERT INTO activity (id, card_id, user_id, action) VALUES (?, ?, ?, ?)'
  ).bind(actId, id, user.id, 'Commented.').run();
  // Notify other assignees
  const assignees = (await db.prepare(
    'SELECT user_id FROM card_assignees WHERE card_id = ? AND user_id != ?'
  ).bind(id, user.id).all()).results as { user_id: string }[];
  for (const a of assignees) {
await createNotif(db, a.user_id, 'comment', id, workspaceId,
user.name + ' commented on "' + card.title + '"',
`/board/${boardId}/card/${id}`);
  }
  const comment = await db.prepare(
    `SELECT cm.*, u.name as user_name, u.initials as user_initials, u.color as user_color
     FROM comments cm JOIN users u ON u.id = cm.user_id WHERE cm.id = ?`
  ).bind(commentId).first();
  return c.json({ comment }, 201);
});

// POST /api/cards/:id/checklist
cards.post('/:id/checklist', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { text } = await c.req.json<{ text: string }>();
  if (!text?.trim()) return c.json({ error: 'Text is required' }, 400);
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const maxPos = await db.prepare(
    'SELECT COALESCE(MAX(position), -1) + 1 as next_pos FROM checklist_items WHERE card_id = ?'
  ).bind(id).first<{ next_pos: number }>();
  const ciId = uid('ci');
  await db.prepare(
    'INSERT INTO checklist_items (id, card_id, text, position) VALUES (?, ?, ?, ?)'
  ).bind(ciId, id, text.trim(), maxPos?.next_pos || 0).run();
  return c.json({ item: { id: ciId, card_id: id, text: text.trim(), done: 0 } }, 201);
});

// PATCH /api/cards/:id/checklist/:itemId — toggle done
cards.patch('/:id/checklist/:itemId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, itemId } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const item = await db.prepare('SELECT * FROM checklist_items WHERE id = ? AND card_id = ?')
    .bind(itemId, id).first<{ id: string; text: string; done: number }>();
  if (!item) return c.json({ error: 'Item not found' }, 404);
  await db.prepare('UPDATE checklist_items SET done = ? WHERE id = ?')
    .bind(item.done ? 0 : 1, itemId).run();
  // Activity
  const actId = uid('a');
  await db.prepare(
    'INSERT INTO activity (id, card_id, user_id, action) VALUES (?, ?, ?, ?)'
  ).bind(actId, id, user.id, item.done ? `Reopened "${item.text}".` : `Completed "${item.text}".`).run();
  return c.json({ done: !item.done });
});

// DELETE /api/cards/:id/checklist/:itemId
cards.delete('/:id/checklist/:itemId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, itemId } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  await db.prepare('DELETE FROM checklist_items WHERE id = ? AND card_id = ?').bind(itemId, id).run();
  return c.json({ success: true });
});

// PATCH /api/cards/:id/labels — replace labels on card
cards.patch('/:id/labels', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { label_ids } = await c.req.json<{ label_ids: string[] }>();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  await db.prepare('DELETE FROM card_labels WHERE card_id = ?').bind(id).run();
  for (const lblId of label_ids) {
    await db.prepare('INSERT OR IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)').bind(id, lblId).run();
  }
  return c.json({ success: true });
});

// PATCH /api/cards/:id/assignees — replace assignees on card
cards.patch('/:id/assignees', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { assignee_ids } = await c.req.json<{ assignee_ids: string[] }>();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const { card, boardId, workspaceId } = access;
  // Get existing assignees to detect new ones
  const existing = (await db.prepare('SELECT user_id FROM card_assignees WHERE card_id = ?').bind(id).all()).results as { user_id: string }[];
  const existingIds = existing.map((e: any) => e.user_id);
  const newIds = assignee_ids.filter((aid: string) => !existingIds.includes(aid));
  await db.prepare('DELETE FROM card_assignees WHERE card_id = ?').bind(id).run();
  for (const aId of assignee_ids) {
    await db.prepare('INSERT OR IGNORE INTO card_assignees (card_id, user_id) VALUES (?, ?)').bind(id, aId).run();
  }
  // Notify new assignees
  for (const aId of newIds) {
    await createNotif(db, aId, 'assigned', id, workspaceId,
      `${user.name} assigned you to "${card.title}"`,
      `/board/${boardId}/card/${id}`);
  }
  return c.json({ success: true });
});

// POST /api/cards/:id/attachments — upload file
cards.post('/:id/attachments', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);

  const body = await c.req.parseBody();
  const file = body['file'] as File | null;
  if (!file) return c.json({ error: 'No file provided' }, 400);
  if (file.size > 10 * 1024 * 1024) return c.json({ error: 'File too large (max 10 MB)' }, 400);

  const buf = await file.arrayBuffer();
  const attId = uid('att');
  const r2Key = `attachments/${id}/${attId}-${file.name}`;
  await c.env.R2.put(r2Key, buf, {
    httpMetadata: { contentType: file.type },
  });

  await db.prepare(
    'INSERT INTO attachments (id, card_id, name, type, size, added_by) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(attId, id, file.name, file.type, file.size, user.id).run();

  const base = new URL(c.req.url);
  const fileUrl = `${base.origin}/api/attachments/file/${attId}`;

  return c.json({
    attachment: { id: attId, name: file.name, url: fileUrl, type: file.type, size: file.size, addedAt: Date.now() },
  }, 201);
});

// GET /api/cards/:id/attachments — list attachments for card
cards.get('/:id/attachments', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);

  const rows = await db.prepare(
    'SELECT id, name, type, size, added_at FROM attachments WHERE card_id = ? ORDER BY added_at ASC'
  ).bind(id).all();
  const base = new URL(c.req.url);
  const attachments = (rows.results || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    url: `${base.origin}/api/attachments/file/${r.id}`,
    type: r.type,
    size: r.size,
    addedAt: new Date(r.added_at).getTime(),
  }));
  return c.json({ attachments });
});

// DELETE /api/cards/:id/attachments/:attId — delete attachment
cards.delete('/:id/attachments/:attId', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id, attId } = c.req.param();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);

  const row = await db.prepare('SELECT id FROM attachments WHERE id = ? AND card_id = ?')
    .bind(attId, id).first<{ id: string }>();
  if (!row) return c.json({ error: 'Attachment not found' }, 404);

  const r2Key = `attachments/${id}/${attId}-`;
  const objects = await c.env.R2.list({ prefix: r2Key });
  for (const obj of objects.objects) {
    await c.env.R2.delete(obj.key);
  }

  await db.prepare('DELETE FROM attachments WHERE id = ?').bind(attId).run();
  return c.json({ success: true });
});

// POST /api/cards/:id/move
cards.post('/:id/move', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  const { id } = c.req.param();
  const { list_id, position } = await c.req.json<{ list_id: string; position?: number }>();
  const access = await getCardAccess(db, id, user.id);
  if (!access) return c.json({ error: 'Card not found' }, 404);
  if (access.role === 'viewer') return c.json({ error: 'Insufficient permissions' }, 403);
  const { card } = access;
  // Log move if list changed
  if (list_id && list_id !== card.list_id) {
    const oldList = await db.prepare('SELECT title FROM lists WHERE id = ?').bind(card.list_id).first<{ title: string }>();
    const newList = await db.prepare('SELECT title FROM lists WHERE id = ?').bind(list_id).first<{ title: string }>();
    const actId = uid('a');
    await db.prepare(
      'INSERT INTO activity (id, card_id, user_id, action) VALUES (?, ?, ?, ?)'
    ).bind(actId, id, user.id, `Moved from "${oldList?.title || '?'}" to "${newList?.title || '?'}".`).run();
  }
  await db.prepare('UPDATE cards SET list_id = ?, position = ?, updated_at = ? WHERE id = ?')
    .bind(list_id, position ?? 0, Date.now(), id).run();
  return c.json({ success: true });
});

export default cards;
