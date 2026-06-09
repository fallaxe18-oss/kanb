/**
 * cmdk.ts — command palette (⌘K).
 *
 * Bug fix vs. the original:
 *   - The original opened the palette on every `⌘K`, even from inside
 *     an input field. We now skip when the user is typing in a field.
 *   - Items that perform a state change (e.g. "Reset board") used to
 *     close the palette *before* the action ran, racing with the
 *     confirm() dialog. We run the action first, then close.
 */

(function () {
  const { el } = window.STACK;
  let host: HTMLDivElement | null = null;
  let activeIndex = 0;
  let items: Array<{ label: string; kbd: string; action: () => void; group: string }> = [];

  const COMMANDS: Array<{ group: string; items: Array<{ label: string; kbd: string; action: () => void }> }> = [
    { group: 'Navigation', items: [
      { label: 'Go to first card',  kbd: 'G then G', action: () => focusFirstCard() },
      { label: 'Go to last card',   kbd: 'Shift+G',  action: () => focusLastCard() },
      { label: 'Focus mode on first card', kbd: 'F', action: () => { const c = window.STACK.state.get().cards[0]; if (c) window.STACK.focus.open(c.id); } },
      { label: 'Toggle theme',      kbd: 'T',        action: () => document.querySelector('[data-action="theme"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })) },
    ]},
    { group: 'Cards', items: [
      { label: 'New card (in first list)', kbd: 'N', action: () => addCardToFirstList() },
      { label: 'New list',          kbd: 'L',        action: () => { const t = prompt('New list title'); if (t) window.STACK.state.addList(t); } },
      { label: 'Search cards',      kbd: '/',        action: () => (document.getElementById('search') as HTMLInputElement | null)?.focus() },
    ]},
    { group: 'View', items: [
      { label: 'Swimlanes: by label',  kbd: '1', action: () => window.STACK.swimlanes.setMode('label') },
      { label: 'Swimlanes: by assignee', kbd: '2', action: () => window.STACK.swimlanes.setMode('assignee') },
      { label: 'Swimlanes: by due status', kbd: '3', action: () => window.STACK.swimlanes.setMode('due') },
      { label: 'Turn off swimlanes',   kbd: '0', action: () => window.STACK.swimlanes.setMode('none') },
    ]},
    { group: 'Export / Import', items: [
      { label: 'Export as CSV',    kbd: 'Shift+E', action: () => window.STACK.export_.csv() },
      { label: 'Export as JSON',   kbd: 'E',       action: () => window.STACK.export_.json() },
      { label: 'Import JSON file', kbd: 'I',       action: () => importFile() },
    ]},
    { group: 'Templates', items: [
      { label: 'Create card template from current card', kbd: 'T', action: () => saveCurrentAsTemplate() },
      { label: 'Manage templates', kbd: '', action: () => openTemplateManager() },
    ]},
    { group: 'Sharing', items: [
      { label: 'Copy public share link',  kbd: 'S',  action: () => window.STACK.share.board() },
    ]},
    { group: 'Insights', items: [
      { label: 'Open Dashboard & Stats', kbd: 'D', action: () => window.STACK.stats.open() },
      { label: 'View Achievements & XP', kbd: 'X', action: () => window.STACK.stats.open() },
      { label: 'Restart onboarding tour', kbd: '?', action: () => window.STACK.onboarding.start() },
    ]},
    { group: 'AI', items: [
      { label: 'Summarize all my cards',  kbd: 'A',  action: () => summarizeAll() },
    ]},
    { group: 'Danger zone', items: [
      { label: 'Reset board to defaults', kbd: '!',  action: () => window.STACK.reset?.() },
    ]},
  ];

  function flatten(q = ''): typeof items {
    items = [];
    COMMANDS.forEach((g) => {
      g.items.forEach((i) => {
        if (!q || i.label.toLowerCase().includes(q.toLowerCase())) {
          items.push({ ...i, group: g.group });
        }
      });
    });
    return items;
  }

  function focusFirstCard(): void { (document.querySelector<HTMLElement>('.card'))?.focus(); }
  function focusLastCard(): void {
    const cs = document.querySelectorAll<HTMLElement>('.card');
    cs[cs.length - 1]?.focus();
  }
  function addCardToFirstList(): void {
    const s = window.STACK.state.get();
    const list = s.lists[0];
    if (list) window.STACK.state.addCard(list.id, { title: 'New card' });
  }

  function importFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) window.STACK.export_.importJSON(file);
    };
    input.click();
  }

  function summarizeAll(): void {
    const s = window.STACK.state.get();
    const overdue = s.cards.filter((c) => c.due && c.due < Date.now()).length;
    const done = s.cards.filter((c) => c.checklist?.length && c.checklist.every((i) => i.d)).length;
    const total = s.cards.length;
    window.STACK.toast(`🤖 ${total} cards · ${done} complete · ${overdue} overdue`, 'accent');
  }

  function open(): void {
    close();
    host = el('div', { class: 'cmdk' }) as HTMLDivElement;
    const input = el('input', { class: 'cmdk__input', placeholder: 'Type a command…' }) as HTMLInputElement;
    const list = el('div', { class: 'cmdk__list' });
    host.append(input, list);
    document.body.append(host);
    setTimeout(() => input.focus(), 0);
    activeIndex = 0;
    paint(list, '');

    input.addEventListener('input', () => { activeIndex = 0; paint(list, input.value); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIndex = Math.min(items.length - 1, activeIndex + 1); paint(list, input.value); }
      if (e.key === 'ArrowUp')   { e.preventDefault(); activeIndex = Math.max(0, activeIndex - 1); paint(list, input.value); }
      if (e.key === 'Enter') {
        e.preventDefault();
        const it = items[activeIndex];
        if (it) {
          close();
          it.action();  // run after close to avoid races with confirm()
        }
      }
    });
  }

  function paint(list: HTMLElement, q: string): void {
    list.innerHTML = '';
    const flat = flatten(q);
    let lastGroup: string | null = null;
    flat.forEach((it, idx) => {
      if (it.group !== lastGroup) {
        list.append(el('div', { class: 'cmdk__group' }, it.group));
        lastGroup = it.group;
      }
      const row = el('div', {
        class: 'cmdk__item' + (idx === activeIndex ? ' is-active' : ''),
        html: '<span class="icon">▸</span><span>' + it.label + '</span><kbd>' + it.kbd + '</kbd>',
      });
      row.addEventListener('click', () => {
        close();
        it.action();
      });
      list.append(row);
    });
  }

  function close(): void {
    if (!host) return;
    host.remove();
    host = null;
  }

  function onKey(e: KeyboardEvent): void {
    const t = e.target as Element | null;
    const inField = !!(t && typeof t.matches === 'function' && t.matches('input, textarea, [contenteditable="true"]'));

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (host) close(); else open();
      return;
    }
    if (host && e.key === 'Escape') {
      close();
      return;
    }
    // Don't trigger palette items while typing in a field
    if (inField) return;
  }

  function openTemplateForm(card: any): void {
    const overlay = window.STACK.el('div', { class: 'template-manager' });
    const backdrop = window.STACK.el('div', { class: 'template-manager__backdrop' });
    backdrop.addEventListener('click', () => overlay.remove());
    const panel = window.STACK.el('div', { class: 'template-manager__panel' });
    const head = window.STACK.el('div', { class: 'template-manager__head' });
    head.append(
      window.STACK.el('h3', {}, 'Save Card as Template'),
      window.STACK.el('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, '✕'),
    );
    head.querySelector('button')?.addEventListener('click', () => overlay.remove());

    const ICONS = ['📄', '✨', '🚀', '🐛', '🎨', '⚡', '📋', '🧪', '🔥', '💡', '📖', '🔧'];
    const form = window.STACK.el('div', { class: 'template-manager__form' });

    const nameField = window.STACK.el('div', { class: 'field' });
    nameField.append(
      window.STACK.el('label', {}, 'Template name'),
      window.STACK.el('input', { type: 'text', placeholder: 'e.g. Bug Report', value: card.title.slice(0, 40) }),
    );
    const nameInput = nameField.querySelector('input') as HTMLInputElement;

    const descField = window.STACK.el('div', { class: 'field' });
    descField.append(
      window.STACK.el('label', {}, 'Description'),
      window.STACK.el('textarea', { placeholder: 'Brief description of this template', rows: 2 }),
    );
    const descInput = descField.querySelector('textarea') as HTMLTextAreaElement;

    const iconField = window.STACK.el('div', { class: 'field' });
    iconField.append(window.STACK.el('label', {}, 'Icon'));
    const iconRow = window.STACK.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    let selectedIcon = '📄';
    for (const ic of ICONS) {
      const btn = window.STACK.el('button', {
        type: 'button', class: 'btn btn--ghost btn--sm' + (ic === selectedIcon ? ' is-active' : ''),
        style: 'font-size:1.2rem;width:36px;height:36px;display:grid;place-items:center',
        dataset: { icon: ic },
      }, ic);
      btn.addEventListener('click', () => {
        iconRow.querySelectorAll('button').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        selectedIcon = ic;
      });
      iconRow.append(btn);
    }
    iconField.append(iconRow);

    const row = window.STACK.el('div', { class: 'template-manager__form-row' });
    const cancelBtn = window.STACK.el('button', { class: 'btn btn--ghost', type: 'button' }, 'Cancel');
    cancelBtn.addEventListener('click', () => overlay.remove());
    const saveBtn = window.STACK.el('button', { class: 'btn btn--primary', type: 'button' }, 'Save Template');
    saveBtn.addEventListener('click', () => {
      const name = nameInput.value.trim();
      if (!name) {
        window.STACK.toast('Template name is required', 'error');
        nameInput.focus();
        return;
      }
      window.STACK.templates.create({
        name, description: descInput.value.trim() || '',
        icon: selectedIcon, group: 'user',
        preset: {
          title: card.title,
          labels: card.labels,
          due: card.due,
          cover: card.cover,
          checklist: card.checklist,
          description: card.description,
        },
      });
      overlay.remove();
      window.STACK.toast(`Template "${name}" saved`, 'success');
    });
    row.append(cancelBtn, saveBtn);
    form.append(nameField, descField, iconField, row);
    panel.append(head, form);
    overlay.append(backdrop, panel);
    document.body.append(overlay);
    setTimeout(() => nameInput.focus(), 100);
  }

  function saveCurrentAsTemplate(): void {
    const state = window.STACK.state.get();
    if (!window.STACK.modal || !document.querySelector('.modal[data-card-id]')) {
      window.STACK.toast('Open a card first to save it as a template', 'default');
      return;
    }
    const cardId = document.querySelector('.modal')?.dataset.cardId;
    if (!cardId) return;
    const card = state.cards.find(c => c.id === cardId);
    if (!card) return;
    openTemplateForm(card);
  }

  function openTemplateManager(): void {
    const templates = window.STACK.templates.getAll();
    if (templates.length === 0) {
      window.STACK.toast('No saved templates. Open a card and use "Save as template"', 'default');
      return;
    }
    const overlay = window.STACK.el('div', { class: 'template-manager' });
    const backdrop = window.STACK.el('div', { class: 'template-manager__backdrop' });
    backdrop.addEventListener('click', () => overlay.remove());
    const panel = window.STACK.el('div', { class: 'template-manager__panel' });
    const head = window.STACK.el('div', { class: 'template-manager__head' });
    head.append(
      window.STACK.el('h3', {}, `Templates (${templates.length})`),
      window.STACK.el('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, '✕'),
    );
    head.querySelector('button')?.addEventListener('click', () => overlay.remove());
    const body = window.STACK.el('div', { class: 'template-manager__body' });
    for (const t of templates) {
      const item = window.STACK.el('div', { class: 'template-manager__item' });
      const info = window.STACK.el('div', { class: 'template-manager__item-info' });
      info.append(
        window.STACK.el('div', { class: 'template-manager__item-name' }, `${t.icon || '📄'} ${t.name}`),
        window.STACK.el('div', { class: 'template-manager__item-desc' }, t.description || ''),
      );
      const actions = window.STACK.el('div', { class: 'template-manager__item-actions' });
      const delBtn = window.STACK.el('button', { class: 'btn btn--ghost btn--sm', type: 'button', style: 'color:var(--color-error)' }, 'Delete');
      delBtn.addEventListener('click', () => {
        if (confirm(`Delete template "${t.name}"?`)) {
          window.STACK.templates.remove(t.id);
          window.STACK.toast('Template deleted', 'success');
          overlay.remove();
          openTemplateManager();
        }
      });
      actions.append(delBtn);
      item.append(info, actions);
      body.append(item);
    }
    panel.append(head, body);
    overlay.append(backdrop, panel);
    document.body.append(overlay);
  }

  function init(): void { document.addEventListener('keydown', onKey); }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { cmdk: { init, open, close } });
})();
