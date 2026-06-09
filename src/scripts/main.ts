/**
 * main.ts — entry point for the kanban app.
 * Imports every module so they self-register on window.STACK,
 * then bootstraps the board.
 */
import './utils';
import './theme';
import './store';
import './state';
import './auth';
import './ai';
import './pomo';
import './share';
import './realtime';
import './board';
import './a11y';
import './modal';
import './focus';
import './cmdk';
import './shortcuts';
import './export';
import './swimlanes';
import './touch';
import './admin';
import './notif';
import './onboarding';
import './gamification';
import './stats';
import './sync';
import './timetrack';
import './templates';

import { apiPost } from './api/client';
import type { AppState } from './global.ts';

(async function () {
  const params = new URLSearchParams(location.search);
  const joinToken = params.get('join');

  // Initialize and check auth (now async — validates token with the server)
  if (window.STACK.auth) {
    await window.STACK.auth.init();
    if (!window.STACK.auth.getCurrentUser()) {
      if (joinToken) {
        // Stash the join token so auth redirects back after login
        try { sessionStorage.setItem('stack.join_token', joinToken); } catch {}
      }
      return; // Stop booting the application if not logged in
    }
  }

  // Process invite/join token after successful auth
  if (joinToken) {
    try {
      sessionStorage.removeItem('stack.join_token');
      const data = await apiPost(`/boards/join/${joinToken}`);
      if (data.board?.id) {
        localStorage.setItem('stack.current_board_id', data.board.id);
        const u = new URL(location.href);
        u.searchParams.delete('join');
        window.history.replaceState({}, '', u.toString());
        window.STACK.toast(`You've been added to "${data.board.title}"`, 'success');
      }
    } catch (e) {
      console.error('[STACK] failed to join board:', e);
      window.STACK.toast('Could not join board — invalid or expired link', 'error');
    }
  }

  let state: AppState;
  try {
    state = await window.STACK.state.load();
  } catch (e) {
    console.error('[STACK] failed to load state:', e);
    // Hard fallback: render an empty board
    state = {
      board: { title: 'Empty board', team: '' },
      members: [],
      lists: [],
      labels: {},
      cards: [],
      filters: { text: '', filter: 'all' },
      pomo: { activeCardId: null, endsAt: null, mode: 'work' },
    };
    // Avoid XSS: build DOM rather than innerHTML
    const wrap = document.createElement('div');
    wrap.style.cssText = 'padding:2rem;text-align:center;font-family:system-ui';
    const h = document.createElement('h1');
    h.textContent = 'STACK could not load';
    const p = document.createElement('p');
    p.style.color = '#666';
    p.textContent = (e as Error)?.message || 'Unknown error';
    const btn = document.createElement('button');
    btn.textContent = 'Reload';
    btn.style.cssText = 'padding:.5rem 1rem;margin-top:1rem';
    btn.addEventListener('click', () => location.reload());
    wrap.append(h, p, btn);
    document.body.replaceChildren(wrap);
    return;
  }

  // Defensive: if storage returned a partial state, fill in missing keys
  if (!state.lists) state.lists = [];
  if (!state.cards) state.cards = [];
  if (!state.members) state.members = [];
  if (!state.labels) state.labels = {};

  window.STACK.board.init(state);
  window.STACK.cmdk.init();
  window.STACK.shortcuts.init();
  window.STACK.a11y.init();
  window.STACK.realtime.init();
  window.STACK.pomo.resume();
  (window.STACK.notifUI as any).init();
  window.STACK.gamification.load();
  window.STACK.sync.init();
  window.STACK.timetrack.init();
  window.STACK.gamification.hookState();
  window.STACK.gamification.onSession();
  if (!window.STACK.onboarding.hasSeen()) {
    setTimeout(() => window.STACK.onboarding.start(), 600);
  }

  // — Global UI action wiring —
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest('[data-action]') as HTMLElement | null;
    if (!a) return;
    const action = a.dataset.action;

    if (action === 'focus') {
      // BUG FIX: open the first *visible* card, not cards[0]
      const s = window.STACK.state.get();
      const c = s.cards.find((x) => x.listId === s.lists[0]?.id) ?? s.cards[0];
      if (c) window.STACK.focus.open(c.id);
    }
    if (action === 'share') window.STACK.share.board();
    if (action === 'invite') window.STACK.board.openInviteModal();
  });

  // — Re-render on state changes —
  window.STACK.state.subscribe((s) => {
    window.STACK.board.render(s);
    window.STACK.board.updateCounts(s);
    window.STACK.board.renderAvatars(s);
  });

  // — Show storage backend in the footer (resolved async) —
  setTimeout(() => {
    const info = window.STACK.store.info();
    const el = document.getElementById('foot-storage');
    if (el) el.textContent = `storage: ${info.backend}` + (info.lastError ? ' ⚠' : '');
  }, 200);

  // — Reset board (used by command palette) —
  window.STACK.reset = async () => {
    if (!confirm('Reset the board to its default state? All your changes will be lost.')) return;
    await window.STACK.state.reset();
    window.STACK.toast('Board reset to defaults', 'success');
  };

  // — First-time hint —
  if (!localStorage.getItem('stack.hint.seen')) {
    setTimeout(() => {
      const h = document.createElement('div');
      h.className = 'hint';
      h.innerHTML = 'Press <kbd>⌘ K</kbd> for the command palette, or <kbd>?</kbd> for shortcuts';
      document.body.append(h);
      setTimeout(() => h.remove(), 6000);
      localStorage.setItem('stack.hint.seen', '1');
    }, 800);
  }

  // — Read-only share mode (hide invite button) —
  if (params.has('share')) {
    document.body.style.cursor = 'default';
    document.querySelectorAll('[data-action="invite"]').forEach((b) => b.remove());
  }
})();
