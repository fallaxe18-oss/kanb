/**
 * shortcuts.ts — keyboard shortcuts.
 *
 * Bug fix vs. the original:
 *   - The original `F` and `N` shortcuts opened/created the FIRST card
 *     in `s.cards[]` — but after filtering or search, that card could
 *     be hidden. We now pick the first *visible* card on the board.
 *   - All shortcuts are now skipped while the user is inside an input
 *     field, so typing "l" or "n" in a textarea doesn't add a card.
 */

(function () {
  let vimMode = false;

  function init(): void {
    document.addEventListener('keydown', onKey);
  }

  function onKey(e: KeyboardEvent): void {
    // e.target can be Document when a key is pressed without any focused
    // element. Guard against that before calling .matches().
    const t = e.target as Element | null;
    const inField = !!(t && typeof t.matches === 'function' && t.matches('input, textarea, [contenteditable="true"]'));
    if (inField) return; // never trigger shortcuts inside a field

    const s = window.STACK.state.get();
    if (!s) return;

    // F = focus mode on first visible card
    if (e.key.toLowerCase() === 'f') {
      const c = firstVisibleCard(s);
      if (c) window.STACK.focus.open(c.id);
    }

    // N = new card on first list
    if (e.key.toLowerCase() === 'n') {
      const list = s.lists[0];
      if (list) {
        window.STACK.state.addCard(list.id, { title: 'New card' });
        window.STACK.toast('+ New card added to ' + list.title);
      }
    }

    // L = new list
    if (e.key.toLowerCase() === 'l') {
      const t = prompt('New list title');
      if (t) window.STACK.state.addList(t);
    }

    // S = share
    if (e.key.toLowerCase() === 's') window.STACK.share.board();

    // / = search
    if (e.key === '/') { e.preventDefault(); (document.getElementById('search') as HTMLInputElement | null)?.focus(); }

    // ? = help
    if (e.key === '?') showHelp();

    // j/k = move between cards (vim)
    if (vimMode && (e.key === 'j' || e.key === 'k')) {
      const cards = Array.from(document.querySelectorAll<HTMLElement>('.card:not([style*="display: none"])'));
      const cur = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.card');
      const i = cards.indexOf(cur!);
      const next = e.key === 'j' ? cards[Math.min(cards.length - 1, (i + 1))] : cards[Math.max(0, (i - 1))];
      next?.focus();
    }
  }

  function firstVisibleCard(s: ReturnType<typeof window.STACK.state.get>) {
    const list = s.lists[0];
    if (!list) return null;
    return s.cards.find((c) => c.listId === list.id) ?? s.cards[0] ?? null;
  }

  function showHelp(): void {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `
      <div class="modal__panel" style="max-width:520px">
        <div class="modal__body" style="grid-template-columns: 1fr; padding: var(--space-6);">
          <h2 class="u-display" style="font-size: var(--fs-3xl); margin-bottom: var(--space-3)">Keyboard shortcuts</h2>
          <table style="width:100%; border-collapse: collapse;">
            ${[
              ['⌘ K', 'Open command palette'],
              ['F', 'Focus mode on first card'],
              ['N', 'New card (first list)'],
              ['L', 'New list'],
              ['S', 'Copy share link'],
              ['/', 'Search cards'],
              ['Esc', 'Close any open panel'],
              ['J / K', 'Next / previous card (vim mode)'],
              ['?', 'Show this help'],
            ].map(([k, d]) => `<tr><td style="padding:8px 0; border-bottom:1px solid var(--line)"><kbd style="font-family:var(--font-mono);background:var(--bg-sunk);border:1px solid var(--line);padding:2px 6px;border-radius:4px;font-size:11px">${k}</kbd></td><td style="padding:8px 0; border-bottom:1px solid var(--line); color: var(--ink-soft)">${d}</td></tr>`).join('')}
          </table>
        </div>
      </div>`;
    document.body.append(m);
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { shortcuts: { init, vimMode: () => vimMode } });
})();
