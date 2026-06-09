/**
 * focus.ts — full-screen single-card view.
 *
 * Bug fix vs. the original:
 *   - The "Start 25-min Pomodoro" button called close() then pomo.start().
 *     That destroyed the focus host before the timer had a chance to set
 *     up. We now start the timer *first*, then close the focus view.
 */
import type { Card } from './global.ts';

(function () {
  const { el, fmtDate, colorFor } = window.STACK;
  let host: HTMLDivElement | null = null;

  function open(cardId: string): void {
    const state = window.STACK.state.get();
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) return;
    close();
    host = el('div', { class: 'focus', role: 'dialog', 'aria-modal': 'true', 'aria-label': c.title }) as HTMLDivElement;
    const inner = el('div', { class: 'focus__inner' });

    inner.append(el('p', { class: 'eyebrow' }, 'Focus mode · Esc to exit'));
    inner.append(el('h1', { class: 'focus__title' }, c.title));
    if (c.description) inner.append(el('p', { class: 'focus__desc' }, c.description));

    if (c.checklist?.length) {
      const cs = el('ul', { class: 'checklist', style: 'margin-top: var(--space-3)' });
      c.checklist.forEach((item, idx) => {
        const row = el('li', { class: 'checklist__item' });
        const cb = el('input', { type: 'checkbox' }) as HTMLInputElement;
        cb.checked = item.d;
        cb.addEventListener('change', () => window.STACK.state.toggleChecklist(c.id, idx));
        row.append(cb, el('label', { class: item.d ? 'is-done' : '' }, item.t));
        cs.append(row);
      });
      inner.append(cs);
    }

    const meta = el('div', { class: 'focus__meta' });
    if (c.due) meta.append(el('span', { class: 'chip' }, '📅 ' + fmtDate(c.due)));
    c.labels?.forEach((lid) => {
      const l = state.labels[lid];
      if (l) meta.append(el('span', { class: 'card__label', style: `background:${l.color}` }, l.name));
    });
    c.assignees?.forEach((uid) => {
      const u = state.members.find((m) => m.id === uid);
      if (u) meta.append(el('span', { class: 'app__avatar', style: `background:${colorFor(u.id)};margin-left:0` }, u.initials));
    });
    inner.append(meta);

    const ctrls = el('div', { class: 'u-flex u-gap-3 u-mt-6' });
    const pomo = el('button', { class: 'btn btn--primary' }, '🍅 Start 25-min Pomodoro');
    pomo.addEventListener('click', () => {
      window.STACK.pomo.start(c.id);  // start first
      close();                        // then close focus view
    });
    const openCard = el('button', { class: 'btn' }, 'Open full card →');
    openCard.addEventListener('click', () => { close(); window.STACK.modal.open(c.id); });
    ctrls.append(pomo, openCard);
    inner.append(ctrls);

    host.append(inner);
    document.body.append(host);
    window.STACK.a11y.setInitialFocus(host, { initialFocus: '.btn--primary' });
  }

  function close(): void {
    if (!host) return;
    host.remove();
    host = null;
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { focus: { open, close } });
})();
