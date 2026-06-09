/**
 * board.ts — render lanes, cards, drag-and-drop, inline add, search, filters.
 *
 * Bug fixes vs. the original (this was the buggiest module):
 *   1. wireSearch was defined but NEVER CALLED. It is now invoked from init().
 *   2. Search and filter pills used to clobber each other: typing in
 *      search would set card.style.display directly, but a subsequent
 *      filter click would set display without considering the search
 *      text. Fixed by introducing applyVisibility() that combines the
 *      current text filter, the active pill filter, and the user's
 *      search input.
 *   3. updateCounts used brittle :nth-child selectors on
 *      .boardhead__meta. We now give those spans ids (list-count, card-count,
 *      due-count) and look them up by id.
 *   4. Filter counts in the topbar were static HTML. We now compute them
 *      from state on every render.
 *   5. List menu (kebab) used prompt() — kept that, but added a "rename"
 *      path that no longer requires the user to type "delete" — typing
 *      the new name renames; typing "delete" deletes (with confirm).
 *   6. The moveCard→render path used to re-render the *whole* board on
 *      every drag. We now update DOM in place by moving the element,
 *      then re-render counts. This makes drag feel snappy on big boards.
 */
import type { AppState, Card, List } from './global.ts';

(function () {
  const { el, $, fmtDate, colorFor, debounce, toast } = window.STACK;

  const root = () => $('#board') as HTMLElement | null;

  // — visibility model (search + active filter pill) —
  let currentFilter: 'all' | 'assigned' | 'due' | 'label' = 'all';
  let currentText = '';

  function applyVisibility(state: AppState): void {
    const me = window.STACK.auth?.getCurrentUser()?.id;
    const week = 7 * 86_400_000;
    document.querySelectorAll<HTMLElement>('.card').forEach((node) => {
      const cid = node.dataset.cardId;
      const card = state.cards.find((c) => c.id === cid);
      if (!card) { node.style.display = ''; return; }

      let show = true;
      if (currentText) {
        show = card.title.toLowerCase().includes(currentText);
      }
      if (show && currentFilter === 'assigned') {
        show = !!me && card.assignees?.includes(me);
      } else if (show && currentFilter === 'due') {
        show = !!card.due && card.due < Date.now() + week;
      } else if (show && currentFilter === 'label') {
        show = !!card.labels?.length;
      }
      node.style.display = show ? '' : 'none';
    });
  }

  function render(state: AppState): void {
    const board = root();
    if (!board) return;
    board.innerHTML = '';

    const mode = window.STACK.swimlanes?.getMode();
    if (mode && mode !== 'none') {
      renderWithSwimlanes(state, board);
    } else {
      state.lists.forEach((list) => board.append(renderLane(state, list)));
      board.append(renderAddLane(state));
    }
    applyVisibility(state);
  }

  function renderWithSwimlanes(state: AppState, board: HTMLElement): void {
    const lanes = window.STACK.swimlanes.getSwimlanes(state);
    lanes.forEach((lane) => {
      const section = el('section', { class: 'swimlane' });
      const header = el('div', { class: 'swimlane__head' });
      header.append(
        el('span', { class: 'swimlane__dot', style: `background:${lane.color}` }),
        el('h3', { class: 'swimlane__title' }, lane.name),
        el('span', { class: 'swimlane__count' }, String(lane.cards.length))
      );
      section.append(header);

      const grid = el('div', { class: 'swimlane__grid' });
      state.lists.forEach((list) => {
        const listCards = lane.cards.filter((c) => c.listId === list.id);
        const laneEl = el('section', { class: 'lane', 'data-list-id': list.id });
        laneEl.append(el('header', { class: 'lane__head' },
          el('span', { class: 'lane__dot', style: `background:${list.color}` }),
          el('h2', { class: 'lane__title' }, list.title),
          el('span', { class: 'lane__count' }, String(listCards.length)),
        ));
        const container = el('div', { class: 'lane__cards', 'data-list-id': list.id });
        listCards.forEach((c) => container.append(renderCard(state, c)));
        laneEl.append(container);
        grid.append(laneEl);
      });
      section.append(grid);
      board.append(section);
    });
    board.append(renderAddLane(state));
  }

  function renderLane(state: AppState, listData: List): HTMLElement {
    const cards = state.cards.filter((c) => c.listId === listData.id);
    const lane = el('section', {
      class: 'lane',
      'data-list-id': listData.id,
      role: 'region',
      'aria-label': listData.title,
    });

    // WIP limit (stored as list property, default 0 = no limit)
    const wipLimit = (listData as any).wipLimit || 0;
    const countEl = el('span', { class: 'lane__count' }, String(cards.length));
    const headChildren: unknown[] = [
      el('span', { class: 'lane__dot', style: `background:${listData.color}` }),
      el('h2', { class: 'lane__title' }, listData.title),
      countEl,
    ];
    if (wipLimit > 0) {
      headChildren.push(el('span', { class: 'lane__wip' + (cards.length > wipLimit ? ' is-over' : '') }, ` / ${wipLimit}`));
    }
    headChildren.push(el('button', {
      class: 'lane__menu',
      'aria-label': 'List menu',
      title: 'Rename / delete list',
      html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
    }));
    lane.append(el('header', { class: 'lane__head' }, ...headChildren));

    const cardsContainer = el('div', { class: 'lane__cards', 'data-list-id': listData.id });
    cards.forEach((c) => cardsContainer.append(renderCard(state, c)));
    lane.append(cardsContainer);

    // List menu: kebab opens a small popover with rename / delete actions.
    const menuBtn = lane.querySelector<HTMLButtonElement>('.lane__menu')!;
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openLaneMenu(menuBtn, listData, cards.length);
    });

    const foot = el('footer', { class: 'lane__foot' });
    const addBtn = el('button', { class: 'lane__add', type: 'button', 'aria-label': 'Add a card' });
    addBtn.append(makeIcon(14, '<path d="M12 5v14M5 12h14"/>'));
    addBtn.append(document.createTextNode(' Add a card'));
    addBtn.addEventListener('click', () => openAddModal(listData.id));
    foot.append(addBtn);
    lane.append(foot);

    setupLaneDnD(lane, cardsContainer);

    return lane;
  }

  function showInlineAdd(listId: string, anchor: HTMLElement, preset: Partial<Card> = {}): void {
    const edit = el('div', { class: 'card-edit' });
    const ta = el('textarea', { placeholder: 'Enter a title for this card…', rows: '2' }) as HTMLTextAreaElement;
    if (preset.title) ta.value = preset.title;
    
    // Metadata row (showing selected options)
    const metaRow = el('div', { class: 'card-edit__meta-tags' });
    
    let selectedLabels = preset.labels ? [...preset.labels] : [];
    let selectedAssignees = preset.assignees ? [...preset.assignees] : [];
    let selectedDue = preset.due || null;
    let selectedCover = preset.cover || null;
    let selectedChecklist = preset.checklist ? [...preset.checklist] : [];
    
    const updateMetaTags = () => {
      metaRow.innerHTML = '';
      const state = window.STACK.state.get();
      
      // Labels
      selectedLabels.forEach((lid) => {
        const l = state.labels[lid];
        if (l) {
          metaRow.append(el('span', { class: 'card__label', style: `background:${l.color}; color:white;` }, l.name));
        }
      });
      
      // Assignees
      selectedAssignees.forEach((uid) => {
        const u = state.members.find((m) => m.id === uid);
        if (u) {
          metaRow.append(el('span', { class: 'card__avatar', style: `background:${colorFor(u.id)};` }, u.initials));
        }
      });
      
      // Due date
      if (selectedDue) {
        metaRow.append(el('span', { class: 'card-edit__meta-due', style: 'font-size:0.6875rem; color:var(--color-mute); background:var(--color-canvas-soft-2); padding: 2px 6px; border-radius: 4px; display:inline-flex; align-items:center; gap:2px;' }, '📅 ' + fmtDate(selectedDue)));
      }
      
      // Checklist
      if (selectedChecklist.length > 0) {
        const doneCount = selectedChecklist.filter((i) => i.d).length;
        const clTag = el('button', {
          type: 'button',
          class: 'btn btn--ghost btn--sm',
          style: 'font-size:0.6875rem; color:var(--color-link); background:color-mix(in oklab, var(--color-link) 10%, transparent); padding: 2px 6px; border-radius: 4px; cursor: pointer; border: none; display: inline-flex; align-items: center; gap: 2px;'
        }, `✓ ${doneCount}/${selectedChecklist.length} items`);
        clTag.addEventListener('click', (e) => {
          e.stopPropagation();
          openChecklistPopover(clTag);
        });
        metaRow.append(clTag);
      }
    };
    updateMetaTags();
    
    // Quick metadata selection triggers — labelled buttons for clarity
    const metaTriggers = el('div', { class: 'card-edit__triggers' });
    const labelTrigger = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'Add categories/labels' }, '🏷️ Categories');
    const userTrigger = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'Assign members' }, '👤 Assign');
    const dateTrigger = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'Set due date' }, '📅 Due');
    const checklistTrigger = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'Manage checklist' }, '☑️ Checklist');
    metaTriggers.append(labelTrigger, userTrigger, dateTrigger, checklistTrigger);
    
    // Actions row
    const actions = el('div', { class: 'card-edit__actions' });
    const add = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Add');
    const addAndOpen = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', style: 'border:1px solid var(--color-hairline-strong); padding: 4px 8px; font-size:0.6875rem;' }, 'Add & Open');
    const cancel = el('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, 'Cancel');
    actions.append(add, addAndOpen, cancel);
    
    edit.append(ta, metaRow, metaTriggers, actions);
    
    anchor.parentElement!.replaceChild(edit, anchor);
    ta.focus();
    if (preset.title) { ta.setSelectionRange(ta.value.length, ta.value.length); }
    
    const close = (commit: boolean, openModal: boolean) => {
      try {
        if (commit) {
          const t = ta.value.trim();
          if (t) {
            const cardObj = {
              title: t,
              labels: selectedLabels,
              assignees: selectedAssignees,
              due: selectedDue,
              cover: selectedCover,
              checklist: selectedChecklist
            };
            const c = window.STACK.state.addCard(listId, cardObj);
            
            if (openModal) {
              window.STACK.modal.open(c.id);
            } else {
              // Clear inputs and keep open
              ta.value = '';
              selectedLabels = preset.labels ? [...preset.labels] : [];
              selectedAssignees = preset.assignees ? [...preset.assignees] : [];
              selectedDue = preset.due || null;
              selectedCover = preset.cover || null;
              selectedChecklist = preset.checklist ? [...preset.checklist] : [];
              updateMetaTags();
              ta.focus();
              return;
            }
          }
        }
      } finally {
        if (!commit || openModal) {
          if (edit.parentElement) edit.parentElement.removeChild(edit);
          if (!anchor.parentElement) {
            const footEl = document.querySelector(`[data-list-id="${listId}"] .lane__foot`);
            if (footEl) footEl.append(anchor);
          }
        }
      }
    };
    
    add.addEventListener('click', () => close(true, false));
    addAndOpen.addEventListener('click', () => close(true, true));
    cancel.addEventListener('click', () => close(false, false));
    
    const openLabelsPopover = (trigger: HTMLElement) => {
      closeAllPopovers();
      const pop = el('div', { class: 'popover', 'data-popover': '1' });
      const inner = el('div', { class: 'popover__inner' });
      inner.append(el('div', { class: 'popover__head' }, 'Labels'));
      
      const list = el('div', { class: 'popover__list' });
      const state = window.STACK.state.get();
      Object.values(state.labels).forEach((l) => {
        const row = el('button', { class: 'popover__row', type: 'button' });
        row.append(
          el('span', { class: 'popover__chip-dot', style: `background:${l.color}` }),
          el('span', { class: 'popover__chip-name' }, l.name)
        );
        if (selectedLabels.includes(l.id)) {
          row.classList.add('is-active');
          row.append(el('span', { class: 'popover__check' }, '✓'));
        }
        row.addEventListener('click', () => {
          const idx = selectedLabels.indexOf(l.id);
          if (idx >= 0) selectedLabels.splice(idx, 1);
          else selectedLabels.push(l.id);
          updateMetaTags();
          openLabelsPopover(trigger);
        });
        list.append(row);
      });
      inner.append(list);
      pop.append(inner);
      positionPopover(pop, trigger);
      bindPopoverDismiss(pop);
    };

    const openAssigneesPopover = (trigger: HTMLElement) => {
      closeAllPopovers();
      const pop = el('div', { class: 'popover', 'data-popover': '1' });
      const inner = el('div', { class: 'popover__inner' });
      inner.append(el('div', { class: 'popover__head' }, 'Assign members'));
      
      const list = el('div', { class: 'popover__list' });
      const state = window.STACK.state.get();
      state.members.forEach((m) => {
        const row = el('button', { class: 'popover__row', type: 'button' });
        row.append(
          el('span', { class: 'popover__chip-dot', style: `background:${colorFor(m.id)}; width:16px; height:16px; border-radius:50%; display:grid; place-items:center; font-size:8px; font-weight:bold; color:white;` }, m.initials),
          el('span', { class: 'popover__chip-name' }, m.name)
        );
        if (selectedAssignees.includes(m.id)) {
          row.classList.add('is-active');
          row.append(el('span', { class: 'popover__check' }, '✓'));
        }
        row.addEventListener('click', () => {
          const idx = selectedAssignees.indexOf(m.id);
          if (idx >= 0) selectedAssignees.splice(idx, 1);
          else selectedAssignees.push(m.id);
          updateMetaTags();
          openAssigneesPopover(trigger);
        });
        list.append(row);
      });
      inner.append(list);
      pop.append(inner);
      positionPopover(pop, trigger);
      bindPopoverDismiss(pop);
    };

    const openDatePopover = (trigger: HTMLElement) => {
      closeAllPopovers();
      const pop = el('div', { class: 'popover', 'data-popover': '1' });
      const inner = el('div', { class: 'popover__inner' });
      inner.append(el('div', { class: 'popover__head' }, 'Set Due Date'));
      
      const inputRow = el('div', { class: 'popover__inner-row' });
      const input = el('input', { type: 'date', class: 'popover__date' }) as HTMLInputElement;
      if (selectedDue) input.value = new Date(selectedDue).toISOString().slice(0, 10);
      const setBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Set');
      inputRow.append(input, setBtn);
      inner.append(inputRow);
      
      const commitDate = () => {
        if (input.value) {
          const d = new Date(input.value);
          d.setHours(23, 59, 0, 0);
          selectedDue = d.getTime();
        } else {
          selectedDue = null;
        }
        updateMetaTags();
        closeAllPopovers();
      };
      setBtn.addEventListener('click', commitDate);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitDate(); });
      
      if (selectedDue) {
        inner.append(el('div', { class: 'popover__sep' }));
        const clearBtn = el('button', { class: 'popover__btn popover__btn--danger', type: 'button' }, 'Clear date');
        clearBtn.addEventListener('click', () => {
          selectedDue = null;
          updateMetaTags();
          closeAllPopovers();
        });
        inner.append(clearBtn);
      }
      
      pop.append(inner);
      positionPopover(pop, trigger);
      setTimeout(() => input.focus(), 30);
      bindPopoverDismiss(pop);
    };

    const openChecklistPopover = (trigger: HTMLElement) => {
      closeAllPopovers();
      const pop = el('div', { class: 'popover', 'data-popover': '1' });
      const inner = el('div', { class: 'popover__inner' });
      inner.append(el('div', { class: 'popover__head' }, 'Checklist'));

      const list = el('div', { class: 'checklist' });

      selectedChecklist.forEach((item, idx) => {
        const row = el('div', { class: 'checklist__item' });
        const cb = el('input', { type: 'checkbox' }) as HTMLInputElement;
        cb.checked = item.d;
        cb.addEventListener('change', () => {
          item.d = cb.checked;
          updateMetaTags();
          openChecklistPopover(trigger);
        });

        const text = el('span', { class: item.d ? 'is-done' : '' }, item.t);

        const del = el('button', {
          type: 'button', class: 'checklist__del',
          html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>'
        });
        del.addEventListener('click', () => {
          selectedChecklist.splice(idx, 1);
          updateMetaTags();
          openChecklistPopover(trigger);
        });

        row.append(cb, text, del);
        list.append(row);
      });

      if (selectedChecklist.length === 0) {
        list.append(el('p', { class: 'checklist__empty' }, 'No checklist items yet.'));
      }

      const addRow = el('div', { class: 'checklist__add' });
      const input = el('input', { placeholder: 'Add item…', class: 'popover__input' }) as HTMLInputElement;
      const addBtn = el('button', { class: 'btn btn--primary btn--sm' }, 'Add');

      const submit = () => {
        const v = input.value.trim();
        if (!v) return;
        selectedChecklist.push({ t: v, d: false });
        updateMetaTags();
        openChecklistPopover(trigger);
      };

      addBtn.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });

      addRow.append(input, addBtn);
      inner.append(list, addRow);
      pop.append(inner);

      positionPopover(pop, trigger);
      setTimeout(() => input.focus(), 30);
      bindPopoverDismiss(pop);
    };
    
    labelTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openLabelsPopover(labelTrigger);
    });
    
    userTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openAssigneesPopover(userTrigger);
    });
    
    dateTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openDatePopover(dateTrigger);
    });

    checklistTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openChecklistPopover(checklistTrigger);
    });
    
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); close(true, false); }
      if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); close(true, true); }
      if (e.key === 'Escape') { e.preventDefault(); close(false, false); }
    });
  }

  /**
   * "Add a card" modal — a large, rich overlay showing template categories
   * as big visual cards in a tabbed grid, plus quick category chips and a
   * fast-add input at the bottom.
   */
  function openAddModal(listId: string): void {
    closeAddModal();
    const state = window.STACK.state.get();

    const wrap = el('div', { class: 'add-modal', 'data-add-modal': '1' });
    const backdrop = el('div', { class: 'add-modal__backdrop' });
    wrap.append(backdrop);

    const panel = el('div', { class: 'add-modal__panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add a card' });

    // — Header —
    const head = el('div', { class: 'add-modal__head' });
    head.append(el('h2', { class: 'add-modal__title' }, 'New Card'));
    const closeBtn = el('button', { class: 'add-modal__close', 'aria-label': 'Close', html: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>' });
    head.append(closeBtn);
    panel.append(head);

    // — Tab bar —
    interface TabDef { id: string; label: string; }
    const tabs: TabDef[] = [
      { id: 'all', label: 'All' },
      { id: 'essential', label: 'Start With' },
      { id: 'development', label: 'Development' },
      { id: 'planning', label: 'Planning' },
    ];
    const tabBar = el('div', { class: 'add-modal__tabs', role: 'tablist' });
    let activeTab = 'all';
    tabs.forEach((t) => {
      const btn = el('button', { class: 'add-modal__tab' + (t.id === activeTab ? ' is-active' : ''), role: 'tab', 'aria-selected': t.id === activeTab ? 'true' : 'false', 'data-tab': t.id }, t.label);
      tabBar.append(btn);
    });
    panel.append(tabBar);

    // — Search bar —
    const searchRow = el('div', { class: 'add-modal__search' });
    const searchInput = el('input', { class: 'add-modal__search-input', type: 'search', placeholder: 'Search templates…', autocomplete: 'off' }) as HTMLInputElement;
    searchRow.append(searchInput);
    panel.append(searchRow);

    // — Template data —
    interface AddModalItem { icon: string; label: string; desc: string; features: string[]; group: string; action: () => void; }
    const lblByName = (name: string): string | null => {
      const found = Object.values(state.labels).find((l) => l.name.toLowerCase() === name.toLowerCase());
      return found ? found.id : null;
    };
    const items: AddModalItem[] = [
      { icon: '✦', label: 'Blank Card', desc: 'Start from scratch with an empty card', features: ['No presets'], group: 'essential',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement); },
      },
      { icon: '✓', label: 'Card with Checklist', desc: 'Pre-filled with 3 starter checklist items', features: ['Checklist: 3 items', 'Quick setup'], group: 'essential',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { cover: 'graph', checklist: [ { t: 'First step', d: false }, { t: 'Second step', d: false }, { t: 'Done', d: false } ] }); },
      },
      { icon: '🐛', label: 'Bug Report', desc: 'High priority bug with labels, assignee, and reproduction steps', features: ['Labels: Urgent, Blocked', 'Assignee: You', 'Due: Tomorrow', 'Checklist: 3 items'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Bug: ', labels: ['lbl_urgent', 'lbl_blocked'], due: Date.now() + 86_400_000, cover: 'wave', assignees: [window.STACK.auth?.getCurrentUser()?.id].filter(Boolean) as string[], checklist: [ { t: 'Steps to reproduce', d: false }, { t: 'Expected behavior', d: false }, { t: 'Actual behavior', d: false } ] }); },
      },
      { icon: '🧑‍💻', label: 'User Story', desc: 'Standard user story with acceptance criteria', features: ['Label: Content', 'Checklist: 5 items', 'Acceptance criteria'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Story: As a user, I want to ', labels: ['lbl_content'], checklist: [ { t: 'Acceptance criteria defined', d: false }, { t: 'Design mockups ready', d: false }, { t: 'API endpoints documented', d: false }, { t: 'Unit tests written', d: false }, { t: 'QA tested', d: false } ] }); },
      },
      { icon: '🔬', label: 'Research Task', desc: 'Research task with structured checklist and assignment', features: ['Label: Blocked', 'Assignee: You', 'Due: 1 week', 'Checklist: 4 items'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Research: ', labels: ['lbl_blocked'], due: Date.now() + 7 * 86_400_000, assignees: [window.STACK.auth?.getCurrentUser()?.id].filter(Boolean) as string[], checklist: [ { t: 'Literature review', d: false }, { t: 'Competitor analysis', d: false }, { t: 'Prototype / proof of concept', d: false }, { t: 'Write findings', d: false } ] }); },
      },
      { icon: '📋', label: 'Feature Spec', desc: 'Detailed feature specification with timeline', features: ['Label: Design', 'Due: 1 week', 'Checklist: 4 items', 'Full spec template'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Spec: ', labels: ['lbl_design'], due: Date.now() + 7 * 86_400_000, checklist: [ { t: 'Problem statement', d: false }, { t: 'User stories', d: false }, { t: 'Success metrics', d: false }, { t: 'Technical requirements', d: false } ] }); },
      },
      { icon: '🚀', label: 'Ship Announcement', desc: 'Release announcement with cover art and timeline', features: ['Labels: Design, Content', 'Cover: Wave', 'Due: This week', 'Checklist: 4 items'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Ship: ', labels: ['lbl_design', 'lbl_content'], cover: 'wave', due: Date.now() + 5 * 86_400_000, checklist: [ { t: 'Write changelog', d: false }, { t: 'Update docs', d: false }, { t: 'Tweet', d: false }, { t: 'Email subscribers', d: false } ] }); },
      },
      { icon: '🎨', label: 'Design Review', desc: 'Design review task with accessibility checks', features: ['Label: Design', 'Due: 3 days', 'Checklist: 4 items', 'Accessibility check'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Review: ', labels: ['lbl_design'], due: Date.now() + 3 * 86_400_000, checklist: [ { t: 'Visual QA complete', d: false }, { t: 'Responsive breakpoints', d: false }, { t: 'Accessibility check', d: false }, { t: 'Dark mode verified', d: false } ] }); },
      },
      { icon: '🎉', label: 'Meeting Notes', desc: 'Meeting agenda and action items with same-day due date', features: ['Label: Content', 'Due: Today', 'Checklist: 4 items', 'Agenda template'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Meeting: ', labels: ['lbl_content'], due: Date.now(), checklist: [ { t: 'Agenda', d: false }, { t: 'Attendees', d: false }, { t: 'Key decisions', d: false }, { t: 'Action items', d: false } ] }); },
      },
      { icon: '📅', label: 'Calendar Event', desc: 'Schedule a future event with due date', features: ['Due: 2 weeks', 'No assignee', 'Quick setup'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { due: Date.now() + 14 * 86_400_000 }); },
      },
      { icon: '🔗', label: 'Blocked / Dependency', desc: 'Task blocked by another card or external dependency', features: ['Label: Blocked', 'No due date', 'Checklist: 3 items'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Blocked: ', labels: ['lbl_blocked'], checklist: [ { t: 'Identify blocker', d: false }, { t: 'Contact owner', d: false }, { t: 'Resolve & unblock', d: false } ] }); },
      },
      { icon: '⚡', label: 'Quick Task', desc: 'Lightweight task — no fuss, no checklist needed', features: ['No due date', 'No labels', 'Just do it'], group: 'essential',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Quick: ' }); },
      },
      { icon: '🔥', label: 'Hotfix', desc: 'Urgent production fix — due today, no fuss', features: ['Due: Today', 'Label: Urgent', 'No checklist', 'Ship fast'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Hotfix: ', labels: ['lbl_urgent'], due: Date.now(), cover: 'sunset' }); },
      },
      { icon: '👑', label: 'Epic / Milestone', desc: 'Large initiative placeholder — track progress at scale', features: ['No due date', 'Label: Design', 'Checklist: 5 items', 'Milestone tracking'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Epic: ', labels: ['lbl_design'], cover: 'ocean', checklist: [ { t: 'Define scope', d: false }, { t: 'Break into tasks', d: false }, { t: 'Assign owners', d: false }, { t: 'Set milestones', d: false }, { t: 'Track progress', d: false } ] }); },
      },
      { icon: '📖', label: 'Documentation', desc: 'Write or update project documentation', features: ['Label: Content', 'No due date', 'Checklist: 3 items', 'Technical writing'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Docs: ', labels: ['lbl_content'], checklist: [ { t: 'Write draft', d: false }, { t: 'Peer review', d: false }, { t: 'Publish', d: false } ] }); },
      },
      { icon: '🧪', label: 'QA / Test Pass', desc: 'Quality assurance testing across feature areas', features: ['Label: Blocked', 'Due: 3 days', 'Checklist: 4 items', 'Bug tracking'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'QA: ', labels: ['lbl_blocked'], due: Date.now() + 3 * 86_400_000, cover: 'graph', checklist: [ { t: 'Smoke test', d: false }, { t: 'Regression test', d: false }, { t: 'Edge cases', d: false }, { t: 'Report results', d: false } ] }); },
      },
      { icon: '📞', label: 'Customer Feedback', desc: 'Log and respond to customer feedback', features: ['Label: Content', 'Due: 2 days', 'Checklist: 3 items', 'Follow up'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Feedback: ', labels: ['lbl_content'], due: Date.now() + 2 * 86_400_000, checklist: [ { t: 'Log feedback', d: false }, { t: 'Triage & assign', d: false }, { t: 'Respond', d: false } ] }); },
      },
      { icon: '⚙️', label: 'Technical Debt', desc: 'Refactor or clean up code / infrastructure', features: ['Label: Blocked', 'No due date', 'Checklist: 3 items', 'Scope defined'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Chore: ', labels: ['lbl_blocked'], checklist: [ { t: 'Scope the work', d: false }, { t: 'Implement fix', d: false }, { t: 'Verify & close', d: false } ] }); },
      },
      { icon: '💡', label: 'Suggestion / Idea', desc: 'Quickly capture an idea before it slips away', features: ['No presets', 'Title prefix: Idea:', 'Zero friction'], group: 'essential',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Idea: ' }); },
      },
      { icon: '🚦', label: 'Post-Incident Review', desc: 'Root cause analysis and action items after an incident', features: ['Label: Blocked', 'No due date', 'Checklist: 4 items', 'Post-mortem'], group: 'planning',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'PIR: ', labels: ['lbl_blocked'], cover: 'marble', checklist: [ { t: 'Timeline of events', d: false }, { t: 'Root cause analysis', d: false }, { t: 'Action items', d: false }, { t: 'Share findings', d: false } ] }); },
      },
      { icon: '🧩', label: 'Integration Setup', desc: 'Set up a third-party integration from scratch', features: ['Labels: Design, Blocked', 'No due date', 'Checklist: 4 items', 'API work'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Integration: ', labels: ['lbl_design', 'lbl_blocked'], checklist: [ { t: 'API research', d: false }, { t: 'Implementation', d: false }, { t: 'Testing', d: false }, { t: 'Documentation', d: false } ] }); },
      },
      { icon: '📊', label: 'Analytics / Report', desc: 'Define metrics, build queries, and share findings', features: ['Label: Content', 'Due: 3 days', 'Checklist: 4 items', 'Data driven'], group: 'development',
        action: () => { closeAddModal(); showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: 'Analytics: ', labels: ['lbl_content'], due: Date.now() + 3 * 86_400_000, checklist: [ { t: 'Define metrics', d: false }, { t: 'Build queries', d: false }, { t: 'Visualize data', d: false }, { t: 'Share report', d: false } ] }); },
      },
    ];

    // — Append user-defined templates —
    if (window.STACK.templates) {
      const userTemplates = window.STACK.templates.getAll();
      if (userTemplates.length > 0) {
        items.push({
          icon: '📁', label: '── My Templates ──', desc: '', features: [], group: 'user',
          action: () => {},
        });
        for (const ut of userTemplates) {
          items.push({
            icon: ut.icon || '📄',
            label: ut.name,
            desc: ut.description || '',
            features: [],
            group: 'user',
            action: () => {
              closeAddModal();
              showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, ut.preset || {});
            },
          });
          const last = items[items.length - 1];
          if (ut.preset?.labels) last.features.push(`Labels: ${ut.preset.labels.length}`);
          if (ut.preset?.due) last.features.push('Has due date');
          if (ut.preset?.checklist) last.features.push(`Checklist: ${ut.preset.checklist.length} items`);
        }
      }
    }

    // — Grid area —
    const gridArea = el('div', { class: 'add-modal__body' });
    const grid = el('div', { class: 'add-modal__grid' });

    function renderGrid(filterTab: string, query: string): void {
      grid.innerHTML = '';
      const q = query.toLowerCase().trim();
      let filtered = filterTab === 'all' ? items : items.filter((i) => i.group === filterTab);
      if (q) {
        filtered = filtered.filter((i) =>
          i.label.toLowerCase().includes(q) ||
          i.desc.toLowerCase().includes(q) ||
          i.features.some((f) => f.toLowerCase().includes(q))
        );
      }
      filtered.forEach((it) => {
        const card = el('button', { class: 'add-modal__card', type: 'button' });
        const iconWrap = el('div', { class: 'add-modal__card-icon' }, it.icon);
        const body = el('div', { class: 'add-modal__card-body' });
        body.append(el('span', { class: 'add-modal__card-title' }, it.label));
        body.append(el('span', { class: 'add-modal__card-desc' }, it.desc));
        const tagRow = el('div', { class: 'add-modal__card-tags' });
        it.features.forEach((f) => tagRow.append(el('span', { class: 'add-modal__tag' }, f)));
        body.append(tagRow);
        card.append(iconWrap, body);
        card.addEventListener('click', it.action);
        grid.append(card);
      });
      if (!filtered.length) {
        const msg = q ? `No templates matching "${query.trim()}"` : 'No templates in this category.';
        grid.append(el('p', { class: 'add-modal__empty' }, msg));
      }
    }
    renderGrid(activeTab, '');

    // — Search —
    let searchTimer: ReturnType<typeof setTimeout> | null = null;
    searchInput.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        renderGrid(activeTab, searchInput.value);
        gridArea.scrollTop = 0;
      }, 120);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { searchInput.value = ''; renderGrid(activeTab, ''); }
    });

    // — Tab switching —
    tabBar.addEventListener('click', (e) => {
      const tabBtn = (e.target as HTMLElement).closest('[data-tab]') as HTMLElement | null;
      if (!tabBtn) return;
      const tab = tabBtn.dataset.tab!;
      if (tab === activeTab) return;
      activeTab = tab;
      searchInput.value = '';
      tabBar.querySelectorAll('.add-modal__tab').forEach((b) => b.classList.remove('is-active'));
      tabBtn.classList.add('is-active');
      renderGrid(activeTab, '');
      gridArea.scrollTop = 0;
    });

    gridArea.append(grid);

    // — Quick categories (label chips) —
    const labelKeys = Object.keys(state.labels);
    if (labelKeys.length) {
      const quickRow = el('div', { class: 'add-modal__quick' });
      quickRow.append(el('span', { class: 'add-modal__quick-label' }, 'Quick by category'));
      const chipWrap = el('div', { class: 'add-modal__chips' });
      labelKeys.forEach((lk) => {
        const l = state.labels[lk];
        const chip = el('button', { class: 'add-modal__chip', type: 'button', title: `Add card with ${l.name}` });
        chip.append(el('span', { class: 'add-modal__chip-dot', style: `background:${l.color}` }));
        chip.append(el('span', {}, l.name));
        chip.addEventListener('click', () => {
          closeAddModal();
          showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { labels: [l.id] });
        });
        const del = el('button', {
          type: 'button', class: 'add-modal__chip-del',
          html: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        });
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!confirm(`Delete label "${l.name}"? It will be removed from all cards.`)) return;
          const s = window.STACK.state.get();
          delete s.labels[l.id];
          s.cards.forEach((crd) => { crd.labels = crd.labels.filter((x) => x !== l.id); });
          window.STACK.state.persist();
          closeAddModal();
          openAddModal(listId);
        });
        chip.append(del);
        chipWrap.append(chip);
      });
      // — Add new category chip —
      const addChip = el('button', { class: 'add-modal__chip add-modal__chip--add', type: 'button', title: 'Create new category' });
      addChip.append(el('span', { style: 'font-size:1.1em;line-height:1' }, '+'));
      const createForm = el('div', { class: 'add-modal__chip-create' });
      const colorPresets = ['#c43d12', '#1f2a4a', '#4a6932', '#a87b0a', '#6b3a1a', '#2a4a3a', '#5a2a4a', '#6c5ce7'];
      let selectedColor = colorPresets[0];
      const colorRow = el('div', { class: 'add-modal__chip-colors' });
      colorPresets.forEach((c) => {
        const dot = el('button', {
          type: 'button', class: 'add-modal__chip-color' + (c === selectedColor ? ' is-active' : ''),
          style: `background:${c}`, dataset: { color: c },
        });
        dot.addEventListener('click', () => {
          selectedColor = c;
          colorRow.querySelectorAll('.add-modal__chip-color').forEach((d) => d.classList.remove('is-active'));
          dot.classList.add('is-active');
        });
        colorRow.append(dot);
      });
      const nameRow = el('div', { class: 'add-modal__chip-name-row' });
      const nameInput = el('input', { type: 'text', class: 'add-modal__chip-name-input', placeholder: 'Category name…', autocomplete: 'off' }) as HTMLInputElement;
      const createBtn = el('button', { type: 'button', class: 'add-modal__chip-create-btn' }, 'Add');
      createBtn.addEventListener('click', () => {
        const name = nameInput.value.trim();
        if (!name) return;
        const s = window.STACK.state.get();
        const newId = window.STACK.uid('lbl');
        s.labels[newId] = { id: newId, name, color: selectedColor };
        window.STACK.state.persist();
        closeAddModal();
        openAddModal(listId);
      });
      nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createBtn.click(); } });
      nameRow.append(nameInput, createBtn);
      createForm.append(colorRow, nameRow);
      addChip.addEventListener('click', () => {
        addChip.replaceWith(createForm);
        nameInput.focus();
      });
      chipWrap.append(addChip);
      quickRow.append(chipWrap);
      gridArea.append(quickRow);
    }

    panel.append(gridArea);

    // — Footer with quick-add input —
    const foot = el('div', { class: 'add-modal__foot' });
    const quickInput = el('input', { class: 'add-modal__input', type: 'text', placeholder: 'Or type a title and press Enter to add a blank card…', 'aria-label': 'Quick card title', autocomplete: 'off' }) as HTMLInputElement;
    const addBlankBtn = el('button', { class: 'btn btn--primary', type: 'button' }, 'Add Card');
    const doQuickAdd = () => {
      const t = quickInput.value.trim();
      closeAddModal();
      if (t) {
        showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement, { title: t });
      } else {
        showInlineAdd(listId, (document.querySelector(`[data-list-id="${listId}"] .lane__add`) as HTMLElement) || document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement);
      }
    };
    addBlankBtn.addEventListener('click', doQuickAdd);
    quickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doQuickAdd(); }
    });
    foot.append(quickInput, addBlankBtn);
    panel.append(foot);

    wrap.append(panel);
    document.body.append(wrap);

    // Focus the search input in the header
    setTimeout(() => quickInput.focus(), 100);

    // — Close handlers —
    const doClose = () => { closeAddModal(); };
    closeBtn.addEventListener('click', doClose);
    backdrop.addEventListener('click', doClose);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { doClose(); document.removeEventListener('keydown', onKey); }
    };
    document.addEventListener('keydown', onKey);
  }
  function closeAddModal(): void {
    document.querySelectorAll<HTMLElement>('[data-add-modal="1"]').forEach((m) => m.remove());
  }

  /**
   * Small SVG-icon helper. Every icon we render dynamically MUST be sized
   * explicitly — otherwise an unsized <svg> falls back to 300×150 and
   * blows up its container. (This was the cause of the "huge add card
   * button" bug.)
   */
  function makeIcon(size: number, paths: string): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = paths;
    svg.style.flexShrink = '0';
    return svg;
  }

  function renderAddLane(state: AppState): HTMLElement {
    const lane = el('section', { class: 'lane lane--add' });
    const btn = el('button', { class: 'lane__add', type: 'button' });
    btn.append(makeIcon(14, '<path d="M12 5v14M5 12h14"/>'));
    btn.append(document.createTextNode(' Add another list'));
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddListMenu(btn);
    });
    lane.append(btn);
    return lane;
  }

  function openAddListMenu(anchor: HTMLElement): void {
    closeAllPopovers();
    const pop = el('div', { class: 'popover', 'data-popover': '1' });
    const inner = el('div', { class: 'popover__inner' });
    inner.append(el('div', { class: 'popover__head' }, 'Add a list'));

    const row = el('div', { class: 'popover__inner-row' });
    const input = el('input', { type: 'text', class: 'popover__input', placeholder: 'List title…', 'aria-label': 'List title' }) as HTMLInputElement;
    const addBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Add list');
    const commit = () => {
      const v = input.value.trim();
      if (!v) return;
      window.STACK.state.addList(v);
      window.STACK.toast(`+ List "${v}" added`, 'success');
      window.STACK.a11y?.announce(`List "${v}" added`);
      closeAllPopovers();
    };
    addBtn.addEventListener('click', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      if (e.key === 'Escape') { closeAllPopovers(); }
    });
    row.append(input, addBtn);
    inner.append(row);

    // Suggestions
    inner.append(el('div', { class: 'popover__sep' }));
    inner.append(el('p', { class: 'popover__hint' }, 'Quick suggestions'));
    const suggestions = ['Backlog', 'In progress', 'In review', 'Done', 'Blocked', 'Icebox'];
    const grid = el('div', { class: 'popover__chips' });
    suggestions.forEach((s) => {
      const b = el('button', { class: 'popover__chip', type: 'button' });
      b.append(el('span', { class: 'popover__chip-name' }, s));
      b.addEventListener('click', () => {
        window.STACK.state.addList(s);
        window.STACK.toast(`+ List "${s}" added`, 'success');
        closeAllPopovers();
      });
      grid.append(b);
    });
    inner.append(grid);

    pop.append(inner);
    positionPopover(pop, anchor);
    setTimeout(() => input.focus(), 30);
    bindPopoverDismiss(pop);
  }

  function cardHasLabelName(c: Card, name: string): boolean {
    return c.labels?.some((lid) => {
      const label = window.STACK.state.get().labels[lid];
      return label?.name?.toLowerCase() === name.toLowerCase();
    }) ?? false;
  }

  function getCardCategoryBadge(c: Card): string | null {
    const t = c.title.toLowerCase();
    if (t.startsWith('bug:') || t.startsWith('bug ') || cardHasLabelName(c, 'urgent')) return '🐛 Bug';
    if (t.startsWith('story:') || t.startsWith('story ') || cardHasLabelName(c, 'content')) return '🧑‍💻 Story';
    if (t.startsWith('research:')) return '🔬 Research';
    if (t.startsWith('spec:')) return '📋 Spec';
    if (t.startsWith('ship:')) return '🚀 Ship';
    if (t.startsWith('review:') || cardHasLabelName(c, 'design')) return '🎨 Review';
    if (t.startsWith('meeting:')) return '🎉 Meeting';
    if (t.startsWith('calendar:')) return '📅 Event';
    if (t.startsWith('blocked:') || t.startsWith('dependency:') || cardHasLabelName(c, 'blocked')) return '🔗 Blocked';
    if (t.startsWith('quick:')) return '⚡ Quick';
    return null;
  }

  function renderCard(state: AppState, c: Card): HTMLElement {
    const card = el('article', {
      class: 'card',
      'data-card-id': c.id,
      tabindex: '0',
      role: 'button',
      'aria-label': c.title,
    });

    if (c.cover) {
      card.append(el('div', { class: `card-cover card-cover--${c.cover}` }));
    }

    const catBadge = getCardCategoryBadge(c);
    if (catBadge) {
      card.append(el('div', { class: 'card__cat-badge' }, catBadge));
    }

    if (c.labels?.length) {
      const labels = el('div', { class: 'card__labels' });
      c.labels.forEach((lid) => {
        const l = state.labels[lid];
        if (l) labels.append(el('span', { class: 'card__label', style: `background:${l.color}` }, l.name));
      });
      card.append(labels);
    }

    const checklistPct = c.checklist?.length ? Math.round(c.checklist.filter((i) => i.d).length / c.checklist.length * 100) : 0;
    const titleClass = 'card__title' + (checklistPct === 100 ? ' card__title--done' : '');
    card.append(el('h3', { class: titleClass }, c.title));

    if (c.checklist?.length) {
      const wrap = el('div', { class: 'card__progress' });
      wrap.append(el('i', { style: `width:${checklistPct}%`, class: checklistPct > 50 ? '' : 'is-warn' }));
      card.append(wrap);
    }

    const foot = el('div', { class: 'card__foot' });

    // Task age indicator
    const ageIndicators: string[] = [];

    if (c.due) {
      const now = new Date();
      const dueDate = new Date(c.due);
      const isToday = dueDate.toDateString() === now.toDateString();
      const isPast = c.due < Date.now();
      const notDone = checklistPct < 100;
      let dateClass = '';
      if (isPast && notDone) {
        dateClass = isToday ? 'is-today' : 'is-late';
        ageIndicators.push('overdue');
      }
      foot.append(el('span', { class: dateClass, html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg> ' + fmtDate(c.due) }));
    }

    // Stale task detection (no activity, untouched)
    if (!c.activity?.length && !c.comments?.length && !c.due && c.checklist?.length === 0) {
      ageIndicators.push('fresh');
    }

    if (c.checklist?.length) {
      foot.append(el('span', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg> ' + `${c.checklist.filter((i) => i.d).length}/${c.checklist.length}` }));
    }
    if (c.comments?.length) {
      foot.append(el('span', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> ' + c.comments.length }));
    }
    if (window.STACK.pomo.isActive(c.id)) {
      foot.append(el('span', { class: 'card__pomo', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg> pomo' }));
    }
    if (c.attachments?.length) {
      foot.append(el('span', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> ' + c.attachments.length }));
    }

    // Age indicators as colored dots
    if (ageIndicators.includes('overdue')) {
      foot.append(el('span', { class: 'card__age-dot', style: 'background:var(--color-error,#e00);width:8px;height:8px;border-radius:50%;flex-shrink:0', title: 'Overdue' }));
    }
    if (ageIndicators.includes('fresh')) {
      foot.append(el('span', { class: 'card__age-dot', style: 'background:var(--color-link,#0070f3);width:8px;height:8px;border-radius:50%;flex-shrink:0', title: 'New - no details yet' }));
    }

    if (c.assignees?.length) {
      const avs = el('div', { class: 'card__avatars' });
      c.assignees.forEach((uid) => {
        const u = state.members.find((m) => m.id === uid);
        if (u) avs.append(el('span', { class: 'card__avatar', style: `background:${colorFor(u.id)}`, title: u.name }, u.initials));
      });
      foot.append(avs);
    }
    card.append(foot);

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        try { window.STACK.modal?.open(c.id); }
        catch (e2) { console.error('[STACK] modal.open failed:', e2); }
      }
    });
    (card as HTMLElement).draggable = true;
    setupCardDnD(card as HTMLElement, c);

    return card;
  }

  // — Drag & Drop —
  let dragCard: { id: string; el: HTMLElement } | null = null;

  function setupCardDnD(card: HTMLElement, data: Card): void {
    card.addEventListener('dragstart', (e) => {
      dragCard = { id: data.id, el: card };
      card.classList.add('is-dragging');
      const dt = (e as DragEvent).dataTransfer!;
      dt.effectAllowed = 'move';
      dt.setData('text/plain', data.id);
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('is-dragging');
      document.querySelectorAll('.lane').forEach((l) => l.classList.remove('is-dragover'));
      document.querySelectorAll('.card.is-ghost').forEach((c) => c.classList.remove('is-ghost'));
      dragCard = null;
    });
  }

  function setupLaneDnD(lane: HTMLElement, listEl: HTMLElement): void {
    lane.addEventListener('dragover', (e) => {
      e.preventDefault();
      lane.classList.add('is-dragover');
    });
    lane.addEventListener('dragleave', (e) => {
      if (!lane.contains((e as DragEvent).relatedTarget as Node | null)) {
        lane.classList.remove('is-dragover');
      }
    });
    lane.addEventListener('drop', (e) => {
      e.preventDefault();
      lane.classList.remove('is-dragover');
      if (!dragCard) return;
      const toListId = listEl.dataset.listId!;
      const cards = Array.from(listEl.querySelectorAll<HTMLElement>('.card:not(.is-dragging)'));
      const y = (e as DragEvent).clientY;
      let idx = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) { idx = i; break; }
      }
      window.STACK.state.moveCard(dragCard.id, toListId, idx);
      window.STACK.realtime?.broadcast({ type: 'card:moved', id: dragCard.id, toListId, idx });
    });
  }

  // — Avatars in topbar —
  function renderAvatars(state: AppState): void {
    const host = $('#avatars') as HTMLElement | null;
    if (!host) return;
    host.innerHTML = '';
    
    const currentUser = window.STACK.auth?.getCurrentUser();
    
    state.members.slice(0, 4).forEach((m) => {
      const isMe = currentUser && m.id === currentUser.id;
      const avatarBtn = el('button', {
        class: 'app__avatar' + (isMe ? ' app__avatar--me' : ''),
        style: `background:${colorFor(m.id)}; cursor: ${isMe ? 'pointer' : 'default'}`,
        title: m.name + (isMe ? ' (You) - Click to manage account' : ''),
        'aria-label': m.name,
      }, m.initials);
      
      if (isMe) {
        avatarBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openProfileMenu(avatarBtn, currentUser);
        });
      }
      host.append(avatarBtn);
    });
  }

  function openProfileMenu(anchor: HTMLElement, user: any): void {
    closeAllPopovers();
    const menu = el('div', { class: 'popover', 'data-popover': '1', style: 'width:200px' });
    const inner = el('div', { class: 'popover__inner' });
    inner.append(el('div', { class: 'popover__head' }, 'Your Account'));
    const info = el('div', { style: 'padding:8px 12px 6px; display:flex; flex-direction:column; gap:1px' });
    info.append(el('p', { style: 'font-weight:600;font-size:0.8125rem;color:var(--color-ink)' }, user.name));
    info.append(el('p', { style: 'font-size:0.6875rem;color:var(--color-mute)' }, `@${user.username}`));
    inner.append(info);
    
    const logoutBtn = el('button', { class: 'popover__btn popover__btn--danger', type: 'button' }, 'Sign Out');
    logoutBtn.addEventListener('click', () => {
      closeAllPopovers();
      window.STACK.auth?.logout();
    });
    inner.append(logoutBtn);
    menu.append(inner);
    
    positionPopover(menu, anchor);
    bindPopoverDismiss(menu);
  }

  function updateCounts(state: AppState): void {
    const total = state.cards.length;
    const week = 7 * 86_400_000;
    const due = state.cards.filter((c) => c.due && c.due < Date.now() + week && c.due > Date.now() - 86_400_000).length;
    const me = window.STACK.auth?.getCurrentUser()?.id;
    const assigned = state.cards.filter((c) => me && c.assignees?.includes(me)).length;

    setText('#card-count', `${total} cards`);
    setText('#list-count', `${state.lists.length} lists`);
    setText('#due-count', `${due} due this week`);
    setText('[data-filter-count="all"]', String(total));
    setText('[data-filter-count="assigned"]', String(assigned));
    setText('[data-filter-count="due"]', String(due));
  }
  function setText(sel: string, value: string): void {
    const n = document.querySelector(sel);
    if (n) n.textContent = value;
  }

  // — Search wiring (BUG FIX: was defined but never called) —
  function wireSearch(): void {
    const input = document.getElementById('search') as HTMLInputElement | null;
    if (!input) return;
    input.addEventListener('input', debounce((e) => {
      currentText = (e.target as HTMLInputElement).value.toLowerCase().trim();
      applyVisibility(window.STACK.state.get());
    }, 120));
  }

  // — Filter pills (BUG FIX: now combined with text search via applyVisibility) —
  function wireFilters(): void {
    document.querySelectorAll<HTMLButtonElement>('.boardhead__filter').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.boardhead__filter').forEach((x) => x.classList.remove('is-active'));
        b.classList.add('is-active');
        const f = b.dataset.filter as 'all' | 'assigned' | 'due' | 'label' | 'more';
        if (f === 'more') {
          // Future: open a "more filters" panel. For now, just toast.
          toast('More filters: label, assignee, due range, custom — coming soon', 'accent');
          return;
        }
        currentFilter = f;
        applyVisibility(window.STACK.state.get());
      });
    });
  }

  // — Saved Views —
  function wireSavedViews(): void {
    const saveBtn = document.getElementById('save-view-btn');
    if (!saveBtn) return;
    saveBtn.addEventListener('click', () => {
      const viewName = prompt('Save view as:');
      if (!viewName) return;
      const views = JSON.parse(localStorage.getItem('stack.saved_views') || '[]');
      views.push({ name: viewName, filter: currentFilter, text: currentText, view: currentView, timestamp: Date.now() });
      localStorage.setItem('stack.saved_views', JSON.stringify(views));
      toast(`View "${viewName}" saved`, 'success');
      renderSavedViewsDropdown();
    });
    renderSavedViewsDropdown();
  }

  function renderSavedViewsDropdown(): void {
    const container = document.getElementById('saved-views');
    if (!container) return;
    container.querySelectorAll('.saved-views-dropdown').forEach(d => d.remove());
    const views = JSON.parse(localStorage.getItem('stack.saved_views') || '[]');
    if (views.length === 0) return;
    const dropdown = el('div', { class: 'saved-views-dropdown' });
    views.forEach((v: any, i: number) => {
      const item = el('button', { class: 'saved-views-item' }, v.name);
      item.addEventListener('click', () => {
        currentFilter = v.filter || 'all';
        currentText = v.text || '';
        if (v.view) {
          currentView = v.view;
          document.querySelectorAll('.view-btn').forEach(b => {
            b.classList.toggle('is-active', b.dataset.view === v.view);
          });
        }
        document.querySelectorAll('.boardhead__filter').forEach(b => {
          b.classList.toggle('is-active', b.dataset.filter === currentFilter);
        });
        const searchInput = document.getElementById('search') as HTMLInputElement;
        if (searchInput) searchInput.value = currentText;
        const state = window.STACK.state.get();
        if (currentView === 'calendar') renderCalendar(state);
        else originalRender(state);
        toast(`View "${v.name}" loaded`, 'success');
      });
      const delBtn = el('button', { class: 'saved-views-delete', 'aria-label': 'Delete view' });
      delBtn.innerHTML = '&times;';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        views.splice(i, 1);
        localStorage.setItem('stack.saved_views', JSON.stringify(views));
        renderSavedViewsDropdown();
        toast('View deleted', 'success');
      });
      const row = el('div', { class: 'saved-views-row' });
      row.append(item, delBtn);
      dropdown.append(row);
    });
    container.append(dropdown);
  }

  // — Title inline edit (BUG FIX: persistence + Esc restores) —
  function wireTitle(): void {
    const t = document.getElementById('board-title-text');
    if (!t) return;
    const parent = t.closest<HTMLElement>('.boardhead__title')!;
    parent.addEventListener('dblclick', () => startEdit(parent, t));
    parent.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); startEdit(parent, t); }
    });
  }
  function startEdit(parent: HTMLElement, t: HTMLElement): void {
    const state = window.STACK.state.get();
    const original = state.board.title;
    parent.contentEditable = 'true';
    parent.focus();
    const sel = document.getSelection();
    sel?.selectAllChildren(parent);
    const stop = (commit: boolean) => {
      parent.contentEditable = 'false';
      if (commit) {
        const v = t.textContent?.trim() || '';
        if (v && v !== original) {
          state.board.title = v;
          void window.STACK.state.persist();
          const crumb = document.getElementById('crumb-board');
          if (crumb) crumb.textContent = v;
        } else {
          t.textContent = original;
        }
      } else {
        t.textContent = original;
      }
      parent.removeEventListener('blur', onBlur);
      parent.removeEventListener('keydown', onKey);
    };
    const onBlur = () => stop(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); parent.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); stop(false); }
    };
    parent.addEventListener('blur', onBlur);
    parent.addEventListener('keydown', onKey);
  }

  function init(state: AppState): void {
    // Set board title from state
    const titleEl = document.getElementById('board-title-text');
    if (titleEl && state.board?.title) titleEl.textContent = state.board.title;
    // Set workspace label
    const wsLabel = document.getElementById('ws-label');
    if (wsLabel) {
      const wsName = localStorage.getItem('stack.workspace_name') || 'My Workspace';
      wsLabel.textContent = wsName;
    }
    
    // — Event delegation for card clicks —
    const board = root();
    if (board) {
      board.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        // Don't open modal if clicking a button or a menu inside the card
        if (target.closest('button') || target.closest('.lane__menu')) return;
        
        const card = target.closest('.card') as HTMLElement | null;
        if (card && board.contains(card)) {
          const cid = card.dataset.cardId;
          if (cid) window.STACK.modal.open(cid);
        }
      });
    }

    renderWithView(state);
    renderAvatars(state);
    updateCounts(state);
    wireSearch();   // BUG FIX: was missing
    wireFilters();
    wireTitle();
    initViewToggle();
    wireSavedViews();
  }

  // — List menu popover (kebab on each lane) —

  function openLaneMenu(anchor: HTMLElement, listData: List, cardCount: number): void {
    closeAllPopovers();
    const menu = el('div', { class: 'popover', 'data-popover': '1' });
    const inner = el('div', { class: 'popover__inner' });

    // Inline rename
    const renameRow = el('div', { class: 'popover__inner-row' });
    const renameInput = el('input', { type: 'text', class: 'popover__input', value: listData.title, 'aria-label': 'Rename list' }) as HTMLInputElement;
    const renameBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Save');
    const doRename = () => {
      const v = renameInput.value.trim();
      if (v && v !== listData.title) {
        window.STACK.state.renameList(listData.id, v);
        toast('List renamed', 'success');
      }
      closeAllPopovers();
    };
    renameBtn.addEventListener('click', doRename);
    renameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doRename(); }
      if (e.key === 'Escape') { closeAllPopovers(); }
    });
    renameRow.append(renameInput, renameBtn);
    inner.append(renameRow);

    // WIP limit
    inner.append(el('div', { class: 'popover__sep' }));
    const wipRow = el('div', { class: 'popover__inner-row' });
    const currentWip = (listData as any).wipLimit || 0;
    const wipInput = el('input', { type: 'number', class: 'popover__input', value: currentWip ? String(currentWip) : '', 'aria-label': 'WIP limit (0 = no limit)', placeholder: '0 = no limit', min: '0' }) as HTMLInputElement;
    const wipBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Set WIP');
    wipBtn.addEventListener('click', () => {
      const v = parseInt(wipInput.value) || 0;
      window.STACK.state.updateList(listData.id, { wipLimit: v });
      toast(v > 0 ? `WIP limit set to ${v}` : 'WIP limit removed', 'success');
      closeAllPopovers();
      window.STACK.board.render(window.STACK.state.get());
    });
    wipRow.append(wipInput, wipBtn);
    inner.append(el('p', { class: 'popover__hint' }, 'Work-in-progress limit per list'));
    inner.append(wipRow);

    // Separator + meta
    inner.append(el('div', { class: 'popover__sep' }));
    inner.append(el('p', { class: 'popover__hint' }, `${cardCount} card${cardCount === 1 ? '' : 's'} in this list`));

    // Danger zone: delete
    const delBtn = el('button', { class: 'popover__btn popover__btn--danger', type: 'button' }, '🗑  Delete list');
    delBtn.addEventListener('click', () => {
      if (confirm(`Delete "${listData.title}" and its ${cardCount} cards?`)) {
        window.STACK.state.deleteList(listData.id);
        toast(`🗑 Deleted list "${listData.title}"`, 'success');
      }
      closeAllPopovers();
    });
    inner.append(delBtn);

    menu.append(inner);
    positionPopover(menu, anchor);
    setTimeout(() => {
      renameInput.focus();
      renameInput.select();
    }, 30);
    bindPopoverDismiss(menu);
  }

  function closeAllPopovers(): void {
    document.querySelectorAll<HTMLElement>('[data-popover="1"]').forEach((p) => p.remove());
    document.querySelectorAll<HTMLElement>('[data-add-menu="1"]').forEach((m) => m.remove());
  }

  function openInviteModal(): void {
    closeAllPopovers();
    const modal = el('div', { class: 'add-modal', 'data-popover': '1' });
    const backdrop = el('div', { class: 'add-modal__backdrop' });
    backdrop.addEventListener('click', closeAllPopovers);
    
    const panel = el('div', { class: 'add-modal__panel', style: 'max-width: 480px' });
    const head = el('div', { class: 'add-modal__head' });
    head.append(el('h2', { class: 'add-modal__title' }, 'Invite to Board'));
    const close = el('button', { class: 'add-modal__close', 'aria-label': 'Close' }, '×');
    close.addEventListener('click', closeAllPopovers);
    head.append(close);
    
    const body = el('div', { class: 'add-modal__body' });
    body.append(el('p', { style: 'font-size: 0.875rem; color: var(--color-body); margin-bottom: var(--spacing-md)' }, 'Share this link with your team to collaborate in real-time.'));
    
    const linkWrap = el('div', { style: 'display: flex; gap: 8px; margin-bottom: var(--spacing-lg)' });
    const input = el('input', { type: 'text', class: 'add-modal__input', value: 'Generating invite link…', readonly: 'true', style: 'flex: 1' }) as HTMLInputElement;
    const copyBtn = el('button', { class: 'btn btn--primary' }, 'Copy');
    copyBtn.addEventListener('click', () => {
      window.STACK.share.copy(input.value);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => copyBtn.textContent = 'Copy', 2000);
    });
    linkWrap.append(input, copyBtn);
    body.append(linkWrap);
    
    const info = el('div', { style: 'background: var(--color-canvas-soft); padding: var(--spacing-md); border-radius: var(--radius-md); border: 1px solid var(--color-hairline)' });
    info.append(el('h4', { style: 'font-size: 0.75rem; font-family: var(--font-mono); text-transform: uppercase; margin-bottom: 4px; color: var(--color-ink)' }, 'Share Settings'));
    info.append(el('p', { style: 'font-size: 0.75rem; color: var(--color-mute)' }, 'Anyone with this link can join and edit the board. You can revoke the link in Settings.'));
    body.append(info);
    
    panel.append(head, body);
    modal.append(backdrop, panel);
    document.body.append(modal);
    
    // Generate share link asynchronously
    window.STACK.share.board().then((link: string) => {
      if (link) {
        input.value = link;
        input.select();
      } else {
        input.value = 'Could not generate link';
      }
    });
    
    input.select();
  }

  function positionPopover(pop: HTMLElement, anchor: HTMLElement): void {
    pop.style.position = 'fixed';
    pop.style.zIndex = '250';
    pop.style.visibility = 'hidden';
    document.body.append(pop);

    const r = anchor.getBoundingClientRect();
    const w = 280;
    let left = r.right + 8;
    if (left + w > window.innerWidth - 8) left = r.left - w - 8;
    if (left < 8) left = 8;
    pop.style.left = `${left}px`;

    const popHeight = pop.offsetHeight;
    let top = r.top;
    if (top + popHeight > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - popHeight - 8);
    }
    if (top < 8) top = 8;
    pop.style.top = `${top}px`;

    pop.style.visibility = '';
  }

  function bindPopoverDismiss(pop: HTMLElement): void {
    const onDoc = (e: MouseEvent) => {
      if (pop.contains(e.target as Node)) return;
      pop.remove();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') pop.remove();
    };
    setTimeout(() => {
      document.addEventListener('click', onDoc, { capture: true, once: true });
      document.addEventListener('keydown', onKey, { capture: true, once: true });
    }, 0);
  }

  // — Calendar View —
  let currentView: 'board' | 'list' | 'calendar' = 'board';
  let calMonth: number = new Date().getMonth();
  let calYear: number = new Date().getFullYear();

  function renderCalendar(state: AppState): void {
    const board = root();
    if (!board) return;
    board.innerHTML = '';

    const firstDay = new Date(calYear, calMonth, 1);
    const lastDay = new Date(calYear, calMonth + 1, 0);
    const startOffset = firstDay.getDay();
    const daysInMonth = lastDay.getDate();
    const prevMonthLast = new Date(calYear, calMonth, 0).getDate();

    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

    const cal = el('div', { class: 'calendar-view' });

    // Header
    const header = el('div', { class: 'calendar-header' });
    const title = el('h2', { class: 'calendar-header__title' }, `${monthNames[calMonth]} ${calYear}`);
    const nav = el('div', { class: 'calendar-header__nav' });
    
    const todayBtn = el('button', { class: 'calendar-nav-btn', style: 'width: auto; padding: 0 12px; font-size: 0.75rem; font-weight: 500' }, 'Today');
    todayBtn.addEventListener('click', () => {
      const now = new Date();
      calMonth = now.getMonth();
      calYear = now.getFullYear();
      renderCalendar(state);
    });

    const prevBtn = el('button', { class: 'calendar-nav-btn', title: 'Previous month' });
    prevBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>';
    prevBtn.addEventListener('click', () => {
      if (calMonth === 0) { calMonth = 11; calYear--; }
      else calMonth--;
      renderCalendar(state);
    });

    const nextBtn = el('button', { class: 'calendar-nav-btn', title: 'Next month' });
    nextBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>';
    nextBtn.addEventListener('click', () => {
      if (calMonth === 11) { calMonth = 0; calYear++; }
      else calMonth++;
      renderCalendar(state);
    });

    nav.append(todayBtn, prevBtn, nextBtn);
    header.append(title, nav);
    cal.append(header);

    // Grid
    const grid = el('div', { class: 'calendar-grid' });

    // Day headers
    dayNames.forEach(d => grid.append(el('div', { class: 'calendar-day-header' }, d)));

    // Build cards by date
    const cardsByDate = new Map<string, Card[]>();
    state.cards.forEach(c => {
      if (c.due) {
        const key = new Date(c.due).toISOString().slice(0, 10);
        if (!cardsByDate.has(key)) cardsByDate.set(key, []);
        cardsByDate.get(key)!.push(c);
      }
    });

    // Render days
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startOffset + 1;
      const dayEl = el('div', { class: 'calendar-day' });
      let dateStr = '';
      let displayNum = 0;

      if (dayNum < 1) {
        // Previous month
        displayNum = prevMonthLast + dayNum;
        dayEl.classList.add('is-other-month');
        const pm = calMonth === 0 ? 11 : calMonth - 1;
        const py = calMonth === 0 ? calYear - 1 : calYear;
        dateStr = `${py}-${String(pm + 1).padStart(2, '0')}-${String(displayNum).padStart(2, '0')}`;
      } else if (dayNum > daysInMonth) {
        // Next month
        displayNum = dayNum - daysInMonth;
        dayEl.classList.add('is-other-month');
        const nm = calMonth === 11 ? 0 : calMonth + 1;
        const ny = calMonth === 11 ? calYear + 1 : calYear;
        dateStr = `${ny}-${String(nm + 1).padStart(2, '0')}-${String(displayNum).padStart(2, '0')}`;
      } else {
        displayNum = dayNum;
        dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(displayNum).padStart(2, '0')}`;
        if (dateStr === todayStr) dayEl.classList.add('is-today');
      }

      dayEl.append(el('div', { class: 'calendar-day__num' }, String(displayNum)));

      // Add cards for this date
      const cards = cardsByDate.get(dateStr) || [];
      cards.slice(0, 3).forEach(c => {
        const isDone = c.checklist?.length ? c.checklist.every(item => item.d) : false;
        const cardEl = el('div', { class: 'calendar-card' + (isDone ? ' is-done' : '') });
        if (c.labels?.length) {
          const lbl = state.labels[c.labels[0]];
          if (lbl) cardEl.append(el('span', { class: 'calendar-card__label', style: `background:${lbl.color}` }));
        }
        cardEl.append(c.title);
        cardEl.addEventListener('click', () => {
          window.STACK.modal.open(c.id);
        });
        dayEl.append(cardEl);
      });
      if (cards.length > 3) {
        dayEl.append(el('div', { class: 'calendar-card', style: 'color:var(--color-mute);font-style:italic' }, `+${cards.length - 3} more`));
      }

      grid.append(dayEl);
    }
    cal.append(grid);
    board.append(cal);
  }

  // View toggle wiring
  function initViewToggle(): void {
    document.querySelectorAll<HTMLElement>('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view as 'board' | 'list' | 'calendar';
        if (!view || view === currentView) return;
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        currentView = view;
        const state = window.STACK.state.get();
        if (view === 'calendar') renderCalendar(state);
        else render(state);
      });
    });
  }

  // — Enhanced render with view support —
  const originalRender = render;
  function renderWithView(state: AppState): void {
    if (currentView === 'calendar') {
      renderCalendar(state);
    } else {
      originalRender(state);
    }
  }

  // Override render to use view-aware version
  // (renderWithView is what gets exported)

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    board: {
      init,
      render: renderWithView,
      updateCounts,
      renderAvatars,
      openInviteModal,
    }
  });
})();
