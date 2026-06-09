/**
 * state.ts — board state management.
 * Loads board data from the API, keeps local cache for responsiveness.
 * Falls back to IndexedDB/localStorage if the API is unavailable.
 */
import type { AppState, Card, List, Member, Label } from './global.ts';
import type { BoardData } from './api/boards';
import { apiGet, apiPost, apiPatch, apiDelete } from './api/client';

(function () {
  const { uid } = window.STACK;
  const KEY = 'board.v1';

  const day = 86_400_000;

  // ── Seed (fallback when no API and no localStorage) ──
  function seed(): AppState {
    const loggedIn = window.STACK.auth?.getCurrentUser();
    const me: Member = loggedIn
      ? { id: loggedIn.id, name: loggedIn.name, initials: loggedIn.initials }
      : { id: 'you_local', name: 'You', initials: 'YO' };

    const lists: List[] = [
      { id: uid('l'), title: 'To Do', color: '#97866c' },
      { id: uid('l'), title: 'Done', color: '#4a6932' },
    ];

    const labels: Record<string, Label> = {
      'lbl_urgent': { id: 'lbl_urgent', name: 'Urgent', color: '#e53e3e' },
      'lbl_blocked': { id: 'lbl_blocked', name: 'Blocked', color: '#d97706' },
      'lbl_content': { id: 'lbl_content', name: 'Content', color: '#2563eb' },
      'lbl_design': { id: 'lbl_design', name: 'Design', color: '#7c3aed' },
    };
    const c = (overrides: Partial<Card>): Card => ({
      id: uid('c'),
      listId: lists[0].id,
      title: 'Untitled',
      labels: [],
      assignees: [],
      due: null,
      cover: null,
      checklist: [],
      description: '',
      comments: [],
      activity: [],
      ...overrides,
    });

    const cards: Card[] = [
      c({
        title: 'Quick: Welcome Tour & Quick Start (Open me!)',
        listId: lists[0].id,
        description: 'Welcome to KanbanFree! This card shows you category badges, guidelines, and the interactive checklist system.\n\nTips:\n- Click any card to see its CATEGORY badge and category-specific guidelines.\n- The floating "Guide" button re-launches the interactive tour.\n- Press Ctrl+K (Cmd+K) to open the Command Palette.\n- Press D in the palette to open Dashboard & Stats.\n- Complete every checklist item to earn XP and unlock achievements!',
        checklist: [
          { t: 'Explore the interactive tour (auto-starts for new users)', d: false },
          { t: 'Open a card to see its category badge & guidelines', d: false },
          { t: 'Create a card using "+ Add a card" templates', d: false },
          { t: 'Check off checklist items to earn XP', d: false },
          { t: 'Press ⌘K, type "stats" and view your achievements', d: false }
        ],
      }),
      c({
        title: 'Bug: Navigation menu crashes on mobile Safari',
        listId: lists[0].id,
        labels: ['lbl_urgent'],
        description: 'Steps to reproduce:\n1. Open the board on mobile Safari.\n2. Tap the settings gear icon in the sidebar.\n\nExpected behavior:\nThe settings panel slides out from the right.\n\nActual behavior:\nThe page crashes with an out-of-memory error.',
        checklist: [
          { t: 'Steps to reproduce verified', d: true },
          { t: 'Expected behavior documented', d: true },
          { t: 'Fix memory leak in sidebar HMR', d: false }
        ]
      }),
      c({
        title: 'Story: As a user, I want to edit my notifications preferences',
        listId: lists[0].id,
        labels: ['lbl_content'],
        description: 'Acceptance Criteria:\n- Users can toggle email notifications.\n- Users can toggle browser push notifications.',
        checklist: [
          { t: 'Acceptance criteria defined', d: true },
          { t: 'Design mockups ready', d: false },
          { t: 'API endpoints implemented', d: false },
          { t: 'Unit tests passing', d: false }
        ]
      }),
      c({
        title: 'Setup complete',
        listId: lists[1].id,
        checklist: [
          { t: 'Initialize Git repository', d: true },
          { t: 'Deploy local development server', d: true }
        ]
      }),
    ];

    return {
      board: { title: 'Getting Started', team: 'Personal' },
      members: [me],
      lists,
      labels,
      cards,
      filters: { text: '', filter: 'all' },
      pomo: { activeCardId: null, endsAt: null, mode: 'work' },
    };
  }

  // ── Transform API board data to AppState ──
  function apiToState(data: BoardData): AppState {
    const labels: Record<string, Label> = {};
    for (const lbl of data.labels as any[]) {
      labels[lbl.id] = { id: lbl.id, name: lbl.name, color: lbl.color };
    }
    const members: Member[] = (data.members as any[]).map((m: any) => ({
      id: m.id,
      name: m.name,
      initials: m.initials,
    }));
    const lists: List[] = (data.lists as any[]).map((l: any) => ({
      id: l.id,
      title: l.title,
      color: l.color,
      wipLimit: l.wip_limit,
    }));
    const cards: Card[] = (data.cards as any[]).map((c: any) => ({
      id: c.id,
      listId: c.list_id,
      title: c.title,
      labels: (c.labels || []).map((l: any) => l.id),
      assignees: (c.assignees || []).map((a: any) => a.id),
      due: c.due,
      cover: c.cover,
      checklist: (c.checklist || []).map((ci: any) => ({ t: ci.text, d: !!ci.done })),
      description: c.description || '',
      comments: (c.comments || []).map((cm: any) => ({
        id: cm.id,
        who: cm.user_id,
        t: cm.created_at,
        text: cm.text,
      })),
      activity: [],
    }));
    return {
      board: { title: data.board.title, team: data.board.team },
      members,
      lists,
      labels,
      cards,
      filters: { text: '', filter: 'all' },
      pomo: { activeCardId: null, endsAt: null, mode: 'work' },
    };
  }

  let state: AppState | null = null;
  const subs = new Set<(s: AppState) => void>();

  // Get the board ID from localStorage or URL
  function getBoardId(): string | null {
    try {
      return localStorage.getItem('stack.current_board_id');
    } catch {
      return null;
    }
  }

  async function load(): Promise<AppState> {
    // Try API first
    const boardId = getBoardId();
    if (boardId) {
      try {
        const data = await apiGet<BoardData>(`/boards/${boardId}`);
        state = apiToState(data);
        // Merge in any local labels and card assignments that aren't on the server
        try {
          const saved = (await window.STACK.store.get(KEY)) as AppState | null;
          if (saved?.labels) {
            Object.values(saved.labels).forEach((lbl) => {
              if (!state!.labels[lbl.id]) {
                state!.labels[lbl.id] = lbl;
              }
            });
          }
          if (saved?.cards) {
            state!.cards.forEach((card) => {
              const savedCard = saved.cards.find((sc) => sc.id === card.id);
              if (savedCard) {
                const localOnly = savedCard.labels.filter((lid) => !card.labels.includes(lid));
                if (localOnly.length) card.labels.push(...localOnly);
              }
            });
          }
        } catch {}
        try { await window.STACK.store.set(KEY, state); } catch {}
        return state;
      } catch (e) {
        console.warn('[STACK] API load failed, trying local:', e);
      }
    }

    // Fallback: localStorage / IndexedDB
    try {
      const saved = (await window.STACK.store.get(KEY)) as AppState | null;
      if (saved && saved.cards?.length > 0) {
        state = saved;
        return state;
      }
    } catch {}

    // Last resort: seed data
    state = seed();
    try { await window.STACK.store.set(KEY, state); } catch {}
    return state;
  }

  async function persist(): Promise<void> {
    if (!state) return;
    try { await window.STACK.store.set(KEY, state); } catch {}
    subs.forEach((fn) => fn(state!));
  }

  function get(): AppState {
    if (!state) throw new Error('STACK.state: not loaded yet');
    return state;
  }

  function subscribe(fn: (s: AppState) => void): () => void {
    subs.add(fn);
    return () => subs.delete(fn);
  }

  // ── Mutations ──
  function addCard(listId: string, partial: Partial<Card> = {}): Card {
    if (!state) throw new Error('STACK.state: not loaded yet');
    const card: Card = {
      id: uid('c'),
      listId,
      title: partial.title || 'Untitled',
      labels: partial.labels || [],
      assignees: partial.assignees || [],
      due: partial.due ?? null,
      cover: partial.cover ?? null,
      checklist: partial.checklist || [],
      description: partial.description || '',
      comments: [],
      activity: [{ t: Date.now(), who: me().id, text: 'Created.' }],
    };
    state.cards.push(card);
    void persist();
    // Persist to API if logged in
    const boardId = getBoardId();
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (boardId && token) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      fetch(`${apiBase}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          board_id: boardId,
          list_id: listId,
          title: card.title,
          description: card.description,
          labels: card.labels,
          assignees: card.assignees,
          due: card.due,
          cover: card.cover,
          checklist: card.checklist.map((ci, i) => ({ text: ci.t, done: ci.d, position: i })),
        }),
      }).then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          if (data.card?.id) {
            card.id = data.card.id;
            void persist();
          }
        }
      }).catch(() => {});
    }
    window.STACK.a11y?.announce(`Card "${card.title}" added`);
    return card;
  }

  function updateCard(id: string, patch: Partial<Card>): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === id);
    if (!c) return;
    Object.assign(c, patch);
    void persist();
    // Persist to API
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (token && !id.startsWith('c_')) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      const body: any = {};
      if (patch.title !== undefined) body.title = patch.title;
      if (patch.description !== undefined) body.description = patch.description;
      if (patch.due !== undefined) body.due = patch.due;
      if (patch.cover !== undefined) body.cover = patch.cover;
      if (patch.listId !== undefined) body.list_id = patch.listId;
      if (Object.keys(body).length > 0) {
        fetch(`${apiBase}/cards/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(body),
        }).catch(() => {});
      }
      // Sync labels
      if (patch.labels !== undefined) {
        fetch(`${apiBase}/cards/${id}/labels`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ label_ids: patch.labels }),
        }).catch(() => {});
      }
      // Sync assignees
      if (patch.assignees !== undefined) {
        fetch(`${apiBase}/cards/${id}/assignees`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ assignee_ids: patch.assignees }),
        }).catch(() => {});
      }
    }
  }

  function deleteCard(id: string): void {
    if (!state) return;
    const card = state.cards.find((c) => c.id === id);
    state.cards = state.cards.filter((c) => c.id !== id);
    void persist();
    // Persist to API
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (token && !id.startsWith('c_')) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      fetch(`${apiBase}/cards/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } }).catch(() => {});
    }
    window.STACK.a11y?.announce(`Card "${card?.title || 'unknown'}" deleted`);
  }

  function moveCard(cardId: string, toListId: string, toIndex?: number): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    const remaining = state.cards.filter((x) => x.id !== cardId);
    const dest = remaining.filter((x) => x.listId === toListId);
    const idx = Math.max(0, Math.min(toIndex ?? dest.length, dest.length));
    dest.splice(idx, 0, c);
    c.listId = toListId;
    const ordered: Card[] = [];
    state.lists.forEach((l) => {
      dest.filter((x) => x.listId === l.id).forEach((x) => ordered.push(x));
    });
    state.cards.forEach((x) => { if (!ordered.includes(x)) ordered.push(x); });
    state.cards = ordered;
    void persist();
    // Persist to API
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (token && !cardId.startsWith('c_')) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      fetch(`${apiBase}/cards/${cardId}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ list_id: toListId, position: idx }),
      }).catch(() => {});
    }
    const list = state.lists.find((l) => l.id === toListId);
    window.STACK.a11y?.announce(`Card "${c.title}" moved to ${list?.title || 'list'}`);
  }

  function addList(title: string): void {
    if (!state) return;
    const palette = ['#97866c', '#a87b0a', '#1f2a4a', '#c43d12', '#4a6932', '#6b3a1a'];
    state.lists.push({ id: uid('l'), title, color: palette[state.lists.length % palette.length] });
    void persist();
  }

  function renameList(id: string, title: string): void {
    if (!state) return;
    const l = state.lists.find((x) => x.id === id);
    if (l) { l.title = title; void persist(); }
  }

  function updateList(id: string, patch: Partial<List>): void {
    if (!state) return;
    const l = state.lists.find((x) => x.id === id);
    if (l) { Object.assign(l, patch); void persist(); }
  }

  function deleteList(id: string): void {
    if (!state) return;
    state.cards = state.cards.filter((c) => c.listId !== id);
    state.lists = state.lists.filter((l) => l.id !== id);
    void persist();
  }

  function me(): Member {
    const loggedIn = window.STACK.auth?.getCurrentUser();
    if (loggedIn) {
      if (!state) throw new Error('STACK.state: not loaded yet');
      let member = state.members.find(m => m.id === loggedIn.id);
      if (!member) {
        member = { id: loggedIn.id, name: loggedIn.name, initials: loggedIn.initials };
        state.members.push(member);
      }
      return member;
    }
    return state?.members?.[0] || { id: 'unknown', name: 'You', initials: 'YO' };
  }

  function addComment(cardId: string, text: string): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    const activeUser = me();
    c.comments = c.comments || [];
    const commentId = uid('cm');
    c.comments.push({ id: commentId, who: activeUser.id, t: Date.now(), text });
    c.activity.push({ t: Date.now(), who: activeUser.id, text: 'Commented.' });
    void persist();
    // Persist to API
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (token && !cardId.startsWith('c_')) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      fetch(`${apiBase}/cards/${cardId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ text }),
      }).catch(() => {});
    }
  }

  function toggleChecklist(cardId: string, idx: number): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    const item = c.checklist[idx];
    if (!item) return;
    item.d = !item.d;
    c.activity.push({ t: Date.now(), who: me().id, text: item.d ? `Completed "${item.t}"` : `Reopened "${item.t}"` });
    void persist();
    // Persist to API
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    if (token && !cardId.startsWith('c_')) {
      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      // Find the checklist item ID from the card's API data (use position as proxy)
      fetch(`${apiBase}/cards/${cardId}`).then(r => r.json()).then((data: any) => {
        const items = data.card?.checklist || [];
        const apiItem = items[idx];
        if (apiItem?.id) {
          fetch(`${apiBase}/cards/${cardId}/checklist/${apiItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          }).catch(() => {});
        }
      }).catch(() => {});
    }
  }

  function addChecklistItem(cardId: string, text: string): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    c.checklist.push({ t: text, d: false });
    void persist();
  }

  function deleteChecklistItem(cardId: string, idx: number): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    c.checklist.splice(idx, 1);
    void persist();
  }

  function reorderChecklist(cardId: string, fromIdx: number, toIdx: number): void {
    if (!state) return;
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    const item = c.checklist.splice(fromIdx, 1)[0];
    if (!item) return;
    c.checklist.splice(toIdx, 0, item);
    void persist();
  }

  async function reset(): Promise<AppState> {
    await window.STACK.store.clear(KEY);
    state = seed();
    await window.STACK.store.set(KEY, state);
    subs.forEach((fn) => fn(state!));
    return state;
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    state: {
      load,
      get,
      subscribe,
      persist,
      reset,
      addCard,
      updateCard,
      deleteCard,
      moveCard,
      addList,
      renameList,
      updateList,
      deleteList,
      addComment,
      toggleChecklist,
      addChecklistItem,
      deleteChecklistItem,
      reorderChecklist,
    },
  });
})();
