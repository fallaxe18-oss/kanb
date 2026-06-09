/**
 * share.ts — public share links using API-backed tokens.
 *
 * Generates share links with a server-issued token that grants
 * workspace membership when clicked, so recipients can view & edit
 * the board without manual invite workflows.
 */

import { apiPost } from './api/client';

(function () {
  function baseAppUrl(): string {
    const u = new URL('/app', location.origin);
    return u.toString().replace(/\/$/, '');
  }

  async function board(): Promise<string> {
    const boardId = localStorage.getItem('stack.current_board_id');
    if (!boardId) {
      window.STACK.toast('No board loaded', 'error');
      return '';
    }
    try {
      const data = await apiPost<{ token: string; board_id: string }>(`/boards/${boardId}/share`);
      const link = `${baseAppUrl()}?join=${encodeURIComponent(data.token)}`;
      copy(link);
      window.STACK.toast('🔗 Invite link copied — share with your team', 'accent');
      return link;
    } catch {
      // Fallback: old-style share link for local/dev
      const link = `${baseAppUrl()}?share=${encodeURIComponent(boardId)}`;
      copy(link);
      window.STACK.toast('🔗 Board link copied (offline fallback)', 'accent');
      return link;
    }
  }

  function card(id: string): string {
    const link = `${url('card')}&cid=${encodeURIComponent(id)}`;
    copy(link);
    window.STACK.toast('🔗 Card link copied', 'accent');
    return link;
  }

  function url(id: string): string {
    return `${baseAppUrl()}?share=${encodeURIComponent(id)}`;
  }

  function copy(text: string): void {
    try {
      navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* noop */ }
      ta.remove();
    }
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { share: { board, card, copy } });
})();
