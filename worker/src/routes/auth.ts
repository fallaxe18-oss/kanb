import { Hono } from 'hono';
import { getDB, uid } from '../db';
import { hashPassword, verifyPassword, generateSessionToken, sessionExpiresAt } from '../auth';
import { requireAuth, getUser } from '../middleware/auth';

// Simple in-memory rate limiter (per-isolate, works for most Worker deployments)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function rateLimit(key: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count++;
  return true;
}

function getClientIP(c: any): string {
  return c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

const auth = new Hono();

auth.post('/register', async (c) => {
  const ip = getClientIP(c);
  if (!rateLimit(`register:${ip}`, 3, 60_000)) {
    return c.json({ error: 'Too many registration attempts. Please try again later.' }, 429);
  }
  const db = getDB();
  const { email, username, password, name, initials, color } = await c.req.json<{
    email?: string; username?: string; password?: string;
    name?: string; initials?: string; color?: string;
  }>();
  if (!username || !password || !name || !email) {
    return c.json({ error: 'email, username, password, and name are required' }, 400);
  }
  const cleanUsername = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  const existing = await db.prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .bind(cleanUsername, cleanEmail).first();
  if (existing) return c.json({ error: 'Username or email already taken' }, 409);

  const id = uid('u');
  const passwordHash = await hashPassword(password);
  const userInitials = initials || name.split(' ').map((s: string) => s[0]).join('').toUpperCase().slice(0, 3) || username.slice(0, 2).toUpperCase();
  const userColor = color || '#6c5ce7';

  await db.prepare('INSERT INTO users (id, email, username, name, initials, color, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, cleanEmail, cleanUsername, name.trim(), userInitials, userColor, passwordHash).run();

  const wsId = uid('ws');
  const slug = cleanUsername + '-workspace';
  await db.prepare('INSERT INTO workspaces (id, owner_id, name, slug) VALUES (?, ?, ?, ?)')
    .bind(wsId, id, `${name.trim()}'s Workspace`, slug).run();
  await db.prepare('INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)')
    .bind(wsId, id, 'owner').run();

  const boardId = uid('b');
  await db.prepare('INSERT INTO boards (id, workspace_id, title, team, created_by) VALUES (?, ?, ?, ?, ?)')
    .bind(boardId, wsId, 'My Board', 'My Team', id).run();

  const listData = [
    { title: 'Backlog', color: '#97866c' },
    { title: 'In progress', color: '#a87b0a' },
    { title: 'Review', color: '#c43d12' },
    { title: 'Done', color: '#4a6932' },
  ];
  const listIds: string[] = [];
  for (let i = 0; i < listData.length; i++) {
    const listId = uid('l');
    listIds.push(listId);
    await db.prepare('INSERT INTO lists (id, board_id, title, color, position) VALUES (?, ?, ?, ?, ?)')
      .bind(listId, boardId, listData[i].title, listData[i].color, i).run();
  }

  const labelData = [
    { name: 'Design', color: '#a87b0a' },
    { name: 'Eng', color: '#1f2a4a' },
    { name: 'Research', color: '#4a6932' },
    { name: 'High pri', color: '#c43d12' },
    { name: 'Content', color: '#6b3a1a' },
    { name: 'Blocked', color: '#2a1a1a' },
  ];
  const labelIds: string[] = [];
  for (const lbl of labelData) {
    const lblId = uid('lbl');
    labelIds.push(lblId);
    await db.prepare('INSERT INTO labels (id, board_id, name, color) VALUES (?, ?, ?, ?)')
      .bind(lblId, boardId, lbl.name, lbl.color).run();
  }

  // ── Demo cards showcasing every feature ──
  const now = Date.now();
  const day = 86_400_000;

  const demoCards = [
    // Backlog: cards with various features
    {
      listIdx: 0, title: 'Welcome to your board!',
      description: 'This is a demo card. Click it to see the full detail view with description, checklist, comments, and more.\n\nTry dragging this card to another list!',
      labels: [labelIds[0]], assignees: [id],
      due: now + 7 * day, cover: 'wave' as const,
      checklist: [
        { text: 'Explore the board view', done: true, position: 0 },
        { text: 'Try drag and drop', done: false, position: 1 },
        { text: 'Open a card detail', done: false, position: 2 },
        { text: 'Add your own card', done: false, position: 3 },
      ],
      comments: [{ user_id: id, text: 'Welcome! This board is pre-loaded with demo cards to help you get started.', created_at: now }],
      position: 0,
    },
    {
      listIdx: 0, title: 'Bug: Login form not validating email',
      description: '## Steps to reproduce\n1. Go to login page\n2. Enter invalid email\n3. Click submit\n\n**Expected:** Error message shown\n**Actual:** Form submits anyway',
      labels: [labelIds[3], labelIds[1]], assignees: [id],
      due: now + 2 * day, cover: null,
      checklist: [
        { text: 'Steps to reproduce', done: true, position: 0 },
        { text: 'Expected behavior documented', done: true, position: 1 },
        { text: 'Fix implemented', done: false, position: 2 },
        { text: 'QA verified', done: false, position: 3 },
      ],
      comments: [],
      position: 1,
    },
    {
      listIdx: 0, title: 'Research: Alternative authentication providers',
      description: 'Evaluate OAuth providers (Google, GitHub, Apple) for social login integration.',
      labels: [labelIds[2]], assignees: [],
      due: now + 14 * day, cover: null,
      checklist: [],
      comments: [],
      position: 2,
    },
    // In Progress
    {
      listIdx: 1, title: 'Design the new dashboard layout',
      description: 'Create wireframes and high-fidelity mockups for the redesigned dashboard. Focus on mobile-first approach.',
      labels: [labelIds[0]], assignees: [id],
      due: now + 3 * day, cover: 'graph' as const,
      checklist: [
        { text: 'Wireframes complete', done: true, position: 0 },
        { text: 'High-fidelity mockups', done: true, position: 1 },
        { text: 'Mobile responsive', done: false, position: 2 },
        { text: 'Dark mode support', done: false, position: 3 },
        { text: 'Design review meeting', done: false, position: 4 },
      ],
      comments: [
        { user_id: id, text: 'Started the wireframes. Using a 12-column grid system.', created_at: now - day },
        { user_id: id, text: 'Mobile mockups are looking great!', created_at: now },
      ],
      position: 0,
    },
    {
      listIdx: 1, title: 'Implement user settings API',
      description: 'Build the REST endpoints for user profile and notification preferences.',
      labels: [labelIds[1]], assignees: [id],
      due: now + 5 * day, cover: null,
      checklist: [
        { text: 'GET /api/user/profile', done: true, position: 0 },
        { text: 'PATCH /api/user/profile', done: true, position: 1 },
        { text: 'GET /api/user/notifications', done: false, position: 2 },
        { text: 'Unit tests', done: false, position: 3 },
      ],
      comments: [],
      position: 1,
    },
    // Review
    {
      listIdx: 2, title: 'Ship: Release v2.0 announcement',
      description: 'Write and publish the release announcement for v2.0 including all new features.',
      labels: [labelIds[0], labelIds[4]], assignees: [id],
      due: now + day, cover: 'stripes' as const,
      checklist: [
        { text: 'Write changelog', done: true, position: 0 },
        { text: 'Update documentation', done: true, position: 1 },
        { text: 'Prepare social media posts', done: false, position: 2 },
        { text: 'Send email newsletter', done: false, position: 3 },
      ],
      comments: [
        { user_id: id, text: 'Changelog is ready for review.', created_at: now },
      ],
      position: 0,
    },
    // Done
    {
      listIdx: 3, title: 'Setup project repository',
      description: 'Initialize the monorepo with frontend (Astro) and backend (Hono on Cloudflare Workers).',
      labels: [labelIds[1]], assignees: [id],
      due: null, cover: null,
      checklist: [
        { text: 'Create repo', done: true, position: 0 },
        { text: 'Configure CI/CD', done: true, position: 1 },
        { text: 'Setup D1 database', done: true, position: 2 },
        { text: 'Deploy to Cloudflare', done: true, position: 3 },
      ],
      comments: [],
      position: 0,
    },
  ];

  for (const card of demoCards) {
    const cardId = uid('c');
    await db.prepare(
      'INSERT INTO cards (id, board_id, list_id, title, description, due, cover, position, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(cardId, boardId, listIds[card.listIdx], card.title, card.description, card.due || null, card.cover, card.position, id, now, now).run();

    // Labels
    for (const lblId of card.labels) {
      await db.prepare('INSERT INTO card_labels (card_id, label_id) VALUES (?, ?)').bind(cardId, lblId).run();
    }

    // Assignees
    for (const uid_val of card.assignees) {
      await db.prepare('INSERT INTO card_assignees (card_id, user_id) VALUES (?, ?)').bind(cardId, uid_val).run();
    }

    // Checklist
    for (const item of card.checklist) {
      const itemId = uid('ci');
      await db.prepare('INSERT INTO checklist_items (id, card_id, text, done, position, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(itemId, cardId, item.text, item.done ? 1 : 0, item.position, now).run();
    }

    // Comments
    for (const cm of card.comments) {
      const cmId = uid('cm');
      await db.prepare('INSERT INTO comments (id, card_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(cmId, cardId, cm.user_id, cm.text, cm.created_at).run();
    }
  }

  const token = generateSessionToken();
  await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, id, sessionExpiresAt()).run();

  return c.json({
    token,
    user: { id, email: cleanEmail, username: cleanUsername, name: name.trim(), initials: userInitials, color: userColor },
    workspace: { id: wsId, name: `${name.trim()}'s Workspace`, slug, plan: 'free' },
    boardId,
  }, 201);
});

auth.post('/login', async (c) => {
  const ip = getClientIP(c);
  if (!rateLimit(`login:${ip}`, 5, 60_000)) {
    return c.json({ error: 'Too many login attempts. Please try again later.' }, 429);
  }
  const db = getDB();
  const { username, password } = await c.req.json<{ username?: string; password?: string }>();
  if (!username || !password) return c.json({ error: 'Username and password are required' }, 400);

  const cleanUsername = username.trim().toLowerCase();
  const user = await db.prepare(
    'SELECT id, email, username, name, initials, color, password_hash FROM users WHERE username = ? OR email = ?'
  ).bind(cleanUsername, cleanUsername).first<{
    id: string; email: string; username: string; name: string;
    initials: string; color: string; password_hash: string;
  }>();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return c.json({ error: 'Invalid username or password' }, 401);
  }

  const token = generateSessionToken();
  await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, user.id, sessionExpiresAt()).run();

  // Fetch user's boards for the sidebar
  const userBoards = await db.prepare(
    `SELECT b.id, b.title, b.team FROM boards b
     JOIN workspaces w ON w.id = b.workspace_id
     JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     ORDER BY b.created_at ASC`
  ).bind(user.id).all();

  return c.json({ token, user: { id: user.id, email: user.email, username: user.username, name: user.name, initials: user.initials, color: user.color }, boards: userBoards.results });
});

auth.post('/logout', requireAuth, async (c) => {
  const db = getDB();
  const token = c.req.header('Authorization')!.slice(7);
  await db.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
  return c.json({ success: true });
});

auth.get('/me', requireAuth, async (c) => {
  const db = getDB();
  const user = getUser(c);
  // Also return user's boards for the sidebar
  const userBoards = await db.prepare(
    `SELECT b.id, b.title, b.team FROM boards b
     JOIN workspaces w ON w.id = b.workspace_id
     JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     ORDER BY b.created_at ASC`
  ).bind(user.id).all();
  return c.json({ user, boards: userBoards.results });
});

export default auth;
