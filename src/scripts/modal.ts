import type { AppState, Card } from './global.ts';

(function () {
  const { el, fmtDate, fmtRelative, colorFor } = window.STACK;
  let host: HTMLDivElement | null = null;
  let currentCardId: string | null = null;

  interface CategoryDef {
    id: string; name: string; icon: string; color: string;
    borderColor: string; textColor: string;
    desc: string; guide: string[];
  }

  const CATEGORIES: Record<string, CategoryDef> = {
    bug: {
      id: 'bug', name: 'Bug Report', icon: '🐛',
      color: '#fff0f0', borderColor: '#ffc9c9', textColor: '#c92a2a',
      desc: 'Document software defects, crashes, or unintended behaviors.',
      guide: [
        'Steps to reproduce must be clearly detailed.',
        'Expected vs actual behavior should be defined.',
        'Urgency and blocker status must be tagged properly.'
      ]
    },
    story: {
      id: 'story', name: 'User Story', icon: '🧑‍💻',
      color: '#edf5ff', borderColor: '#b6d4fe', textColor: '#1a5fb4',
      desc: 'Specify user requirements and acceptance criteria.',
      guide: [
        'Define user role: "As a...", "I want to...", "So that...".',
        'State clear acceptance criteria.',
        'Ensure review checklist is attached.'
      ]
    },
    research: {
      id: 'research', name: 'Research Task', icon: '🔬',
      color: '#f3edff', borderColor: '#d0bfff', textColor: '#6741d9',
      desc: 'Discovery, literature reviews, and engineering spikes.',
      guide: [
        'List out primary research questions.',
        'Add competitor links or references.',
        'Provide a prototype or documented summary.'
      ]
    },
    spec: {
      id: 'spec', name: 'Feature Spec', icon: '📋',
      color: '#fff8e6', borderColor: '#f5d48b', textColor: '#b2700a',
      desc: 'Design, planning, and technical specifications.',
      guide: [
        'Document architecture decisions and API payloads.',
        'Verify timeline constraints and milestones.',
        'Collaborate with design and product leads.'
      ]
    },
    ship: {
      id: 'ship', name: 'Ship Announcement', icon: '🚀',
      color: '#e6fcf5', borderColor: '#96f2d7', textColor: '#0c8f6e',
      desc: 'Coordinate feature launches and marketing posts.',
      guide: [
        'Complete the release notes checklist.',
        'Publish tweet, newsletter, and dev-blog.',
        'Verify production deployments and metrics.'
      ]
    },
    review: {
      id: 'review', name: 'Design Review', icon: '🎨',
      color: '#fff0f6', borderColor: '#faa2c1', textColor: '#c2255c',
      desc: 'Review UI design assets and responsive mockups.',
      guide: [
        'Check design specs against mobile breakpoints.',
        'Validate color contrast ratios and accessibility.',
        'Verify dark mode variables and aesthetics.'
      ]
    },
    meeting: {
      id: 'meeting', name: 'Meeting Notes', icon: '🎉',
      color: '#edf2ff', borderColor: '#bac8ff', textColor: '#3b5bdb',
      desc: 'Team standups, retrospectives, or brainstorms.',
      guide: [
        'Note all attendees and key agendas.',
        'Document major technical decisions.',
        'Ensure action items are assigned with owners.'
      ]
    },
    event: {
      id: 'event', name: 'Calendar Event', icon: '📅',
      color: '#e7f5ff', borderColor: '#a5d8ff', textColor: '#1864ab',
      desc: 'Schedule future calendar tasks and milestones.',
      guide: [
        'Set due date and reminders.',
        'Detail event context in description.',
        'Coordinate with relevant team assignees.'
      ]
    },
    dependency: {
      id: 'dependency', name: 'Dependency / Blocked', icon: '🔗',
      color: '#fff4e6', borderColor: '#ffc078', textColor: '#c7610a',
      desc: 'Tasks blocked by or blocking other work.',
      guide: [
        'Mark which card(s) this depends on.',
        'Set a "blocked" label or status.',
        'Resolve dependencies before moving to Done.'
      ]
    },
    quick: {
      id: 'quick', name: 'Quick Task', icon: '⚡',
      color: '#fffbe6', borderColor: '#ffe066', textColor: '#b08800',
      desc: 'A lightweight, no-fuss task meant for fast execution.',
      guide: [
        'Keep description minimal or optional.',
        'Expect same-day completion.',
        'No checklist required — just do it.'
      ]
    }
  };

  function cardHasLabelName(c: Card, name: string): boolean {
    return c.labels?.some((lid) => {
      const label = window.STACK.state.get().labels[lid];
      return label?.name?.toLowerCase() === name.toLowerCase();
    }) ?? false;
  }

  function getCardCategory(c: Card): CategoryDef | null {
    const t = c.title.toLowerCase();
    if (t.startsWith('bug:') || t.startsWith('bug ')) return CATEGORIES.bug;
    if (t.startsWith('story:') || t.startsWith('story ')) return CATEGORIES.story;
    if (t.startsWith('research:')) return CATEGORIES.research;
    if (t.startsWith('spec:')) return CATEGORIES.spec;
    if (t.startsWith('ship:')) return CATEGORIES.ship;
    if (t.startsWith('review:')) return CATEGORIES.review;
    if (t.startsWith('meeting:')) return CATEGORIES.meeting;
    if (t.startsWith('calendar:')) return CATEGORIES.event;
    if (t.startsWith('dependency:') || t.startsWith('blocked:')) return CATEGORIES.dependency;
    if (t.startsWith('quick:')) return CATEGORIES.quick;
    if (cardHasLabelName(c, 'blocked')) return CATEGORIES.dependency;
    if (cardHasLabelName(c, 'urgent') || cardHasLabelName(c, 'high pri')) return CATEGORIES.bug;
    if (cardHasLabelName(c, 'design')) return CATEGORIES.review;
    if (cardHasLabelName(c, 'content') || cardHasLabelName(c, 'eng') || cardHasLabelName(c, 'research')) return CATEGORIES.story;
    if (!c.description && (!c.checklist || c.checklist.length === 0) && !c.due) return CATEGORIES.quick;
    return null;
  }

  function open(cardId: string): void {
    const state = window.STACK.state.get();
    const c = state.cards.find((x) => x.id === cardId);
    if (!c) { console.warn('[STACK] modal.open: card not found'); return; }
    currentCardId = cardId;
    host = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': c.title }) as HTMLDivElement;
    host.append(renderPanel(state, c));
    document.body.append(host);
    host.addEventListener('click', (e) => { if (e.target === host) close(); });
    window.STACK.a11y?.setInitialFocus(host, { initialFocus: '.modal__title' });
  }

  function close(): void {
    if (!host) return;
    host.remove();
    host = null;
    currentCardId = null;
    void window.STACK.state.persist();
  }

  let activeTab = 'desc';
  let panelCache: { main: HTMLElement; side: HTMLElement } | null = null;

  function renderPanel(state: AppState, c: Card): HTMLElement {
    const panel = el('div', { class: 'modal__panel' });

    // ── Cover ──
    if (c.cover) {
      const cover = el('div', { class: 'modal__cover' + (c.cover ? ` modal__cover--${c.cover}` : '') });
      const grads: Record<string, string> = {
        graph: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
        wave: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        marble: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
        sunset: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
        ocean: 'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)',
        stripes: 'repeating-linear-gradient(45deg, #d97706 0 6px, #f5a623 6px 12px)',
      };
      cover.style.background = grads[c.cover] || '';
      panel.append(cover);
    }

    // ── HEADER: category pill (only if a category is detected) ──
    const cat = getCardCategory(c);
    if (cat) {
      const header = el('div', { class: 'modal-header' });
      const catBadge = el('span', {
        class: 'modal-cat',
        style: `background:${cat.color};color:${cat.textColor};border-color:${cat.borderColor}`,
      }, `${cat.icon} ${cat.name}`);
      header.append(catBadge);
      panel.append(header);
    }

    // ── Close button (always, positioned absolute in panel) ──
    const closeBtn = el('button', {
      class: 'modal__close', 'aria-label': 'Close',
      html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    });
    closeBtn.addEventListener('click', close);
    panel.append(closeBtn);

    // ── TITLE ──
    const title = el('textarea', {
      class: 'modal__title', 'aria-label': 'Card title', rows: '1',
    }) as HTMLTextAreaElement;
    title.value = c.title;
    const autoSize = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
    autoSize();
    title.addEventListener('input', () => { window.STACK.state.updateCard(c.id, { title: title.value }); autoSize(); });
    panel.append(title);

    // ── META ROW (labels + assignees + due) ──
    const metaRow = el('div', { class: 'modal-meta' });
    if (c.labels?.length) {
      c.labels.forEach((lid) => {
        const l = state.labels[lid];
        if (l) metaRow.append(el('span', { class: 'card__label', style: `background:${l.color}18;color:${l.color}` }, l.name));
      });
    }
    if (c.due) {
      const overdue = c.due < Date.now();
      const dueEl = el('span', {
        class: 'modal-meta-due' + (overdue ? ' is-overdue' : ''),
      }, `${overdue ? '🔴' : '📅'} ${fmtDate(c.due)}${overdue ? ' (overdue)' : ''}`);
      metaRow.append(dueEl);
    }
    if (c.assignees?.length) {
      const avWrap = el('div', { class: 'card__avatars' });
      c.assignees.forEach((uid) => {
        const u = state.members.find((m) => m.id === uid);
        if (u) avWrap.append(el('span', {
          class: 'card__avatar', style: `background:${colorFor(u.id)}`,
          title: u.name,
        }, u.initials));
      });
      metaRow.append(avWrap);
    }
    panel.append(metaRow);

    // ── CATEGORY GUIDELINES (collapsible) ──
    if (cat) {
      const guide = el('details', { class: 'modal-guide', style: `border-color:${cat.borderColor}` });
      const summary = el('summary', { class: 'modal-guide-summary', style: `color:${cat.textColor}` }, `📋 ${cat.name} Guidelines`);
      guide.append(summary);
      const guideBody = el('div', { class: 'modal-guide-body' });
      guideBody.append(el('p', { style: 'font-size:0.75rem;color:var(--color-body,#555);margin:0 0 8px' }, cat.desc));
      const ul = el('ul', { style: 'margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px' });
      cat.guide.forEach((g) => {
        const li = el('li', { style: 'font-size:0.75rem;color:var(--color-body,#555);display:flex;align-items:center;gap:6px;padding-left:0' }, `• ${g}`);
        ul.append(li);
      });
      guideBody.append(ul);
      const verifyBtn = el('button', {
        class: 'btn btn--sm', type: 'button',
        style: 'margin-top:8px;padding:3px 10px;font-size:0.6875rem;display:inline-flex;align-items:center;gap:4px',
      }, '🛡️ Verify Guidelines');
      verifyBtn.addEventListener('click', () => verifyCategorySpecs(c.id, cat));
      guideBody.append(verifyBtn);
      guide.append(guideBody);
      panel.append(guide);
    }

    // ── BODY: tabs + sidebar ──
    const body = el('div', { class: 'modal__body' });
    const main = el('div', { class: 'modal__main' });
    const side = el('div', { class: 'modal__side' });
    panelCache = { main, side };

    // ── Tab bar ──
    const tabBar = el('div', { class: 'modal__tabs' });
    const attachCount = c.attachments?.length || 0;
    const tabMeta: Record<string, { label: string; icon: string }> = {
      desc: {
        label: 'Description',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
      },
      checklist: {
        label: `Checklist (${c.checklist?.filter(i => i.d).length || 0}/${c.checklist?.length || 0})`,
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>'
      },
      comments: {
        label: `Comments (${c.comments?.length || 0})`,
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
      },
      activity: {
        label: 'Activity',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>'
      },
      attachments: {
        label: `Attachment${attachCount !== 1 ? 's' : ''}${attachCount ? ` (${attachCount})` : ''}`,
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>'
      },
      timetrack: {
        label: 'Time',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>'
      },
    };
    activeTab = 'desc';
    const tabContent = el('div', { class: 'modal__tab-content' });
    const tabIds = ['desc', 'checklist', 'comments', 'activity', 'attachments', 'timetrack'];
    tabIds.forEach((id) => {
      const meta = tabMeta[id];
      const btn = el('button', {
        class: 'modal__tab' + (id === activeTab ? ' is-active' : ''),
        'data-tab': id,
        type: 'button',
      });
      btn.innerHTML = (meta?.icon ? `<span class="modal__tab-icon">${meta.icon}</span>` : '') + (meta?.label || '');
      btn.addEventListener('click', () => {
        activeTab = id;
        tabBar.querySelectorAll('.modal__tab').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        renderTabContent(state, c, tabContent);
      });
      tabBar.append(btn);
    });
    main.append(tabBar);
    main.append(tabContent);

    // ── SIDEBAR ──
    const icons: Record<string, string> = {
      checklist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
      labels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2H2v10l9.29 9.29a2 2 0 0 0 2.83 0l6.17-6.17a2 2 0 0 0 0-2.83L12 2z"/><circle cx="7" cy="7" r="1.5" fill="currentColor"/></svg>',
      due: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
      assignees: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      cover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
      move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
      attachment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
      pomodoro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      time: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
      trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    };

    type SideItem = { iconKey: string; label: string; labelSub?: string; action: (...args: any[]) => void };

    function makeSideBtn(item: SideItem, container: HTMLElement): void {
      const btn = el('button', { class: 'modal__side-btn', type: 'button' });
      const iconEl = el('span', { class: 'modal__side-btn-icon', html: icons[item.iconKey] || '' });
      const labelWrap = el('span', { class: 'modal__side-btn-label' });
      labelWrap.append(document.createTextNode(item.label));
      if (item.labelSub) {
        labelWrap.append(el('small', { class: 'modal__side-btn-sub' }, item.labelSub));
      }
      btn.append(iconEl, labelWrap);
      btn.addEventListener('click', () => item.action(btn));
      container.append(btn);
    }

    const clTotal = c.checklist?.length || 0;
    const clDone = c.checklist?.filter(i => i.d).length || 0;
    const listName = state.lists.find(l => l.id === c.listId)?.title || '';
    const assigneeNames = c.assignees?.map(uid => state.members.find(m => m.id === uid)?.name).filter(Boolean) || [];
    const dueSub = c.due ? (() => {
      const diff = c.due - Date.now();
      const days = Math.round(diff / 86400000);
      if (days < 0) return `overdue by ${Math.abs(days)}d`;
      if (days === 0) return 'due today';
      if (days === 1) return 'due tomorrow';
      return `due in ${days}d`;
    })() : '';

    const addItems: SideItem[] = [
      { iconKey: 'checklist', label: 'Checklist', labelSub: clTotal ? `${clDone}/${clTotal} items` : '', action: () => { if (activeTab !== 'checklist') { activateTab('checklist'); } } },
      { iconKey: 'labels', label: 'Labels', labelSub: c.labels?.length ? `${c.labels.length} label${c.labels.length > 1 ? 's' : ''}` : '', action: (btn: HTMLElement) => { openPopover(btn, (close) => buildLabelPicker(c, close)); } },
      { iconKey: 'due', label: c.due ? fmtDate(c.due) : 'Due date', labelSub: dueSub, action: (btn: HTMLElement) => { openPopover(btn, (close) => buildDuePicker(c, close)); } },
      { iconKey: 'assignees', label: assigneeNames.length ? assigneeNames.join(', ') : 'Assignees', labelSub: assigneeNames.length ? '' : undefined, action: (btn: HTMLElement) => { openPopover(btn, (close) => buildAssigneePicker(c, close)); } },
      { iconKey: 'cover', label: c.cover ? `Cover: ${c.cover}` : 'Cover', action: (btn: HTMLElement) => { openPopover(btn, (close) => buildCoverPicker(c, close)); } },
      { iconKey: 'move', label: 'Move to list', labelSub: listName, action: (btn: HTMLElement) => { openPopover(btn, (close) => buildListPicker(c, close)); } },
      { iconKey: 'attachment', label: c.attachments?.length ? `Attachment (${c.attachments.length})` : 'Attachment', action: () => { if (activeTab !== 'attachments') { activateTab('attachments'); } } },
    ];

    const powerItems: SideItem[] = [
      { iconKey: 'pomodoro', label: window.STACK.pomo.isActive(c.id) ? 'Stop Pomodoro' : 'Start Pomodoro', action: () => togglePomo(c) },
      { iconKey: 'time', label: 'Track time', action: () => startTimeTrack(c) },
      { iconKey: 'ai', label: 'AI Summarize', action: () => { activateTab('ai-summary'); window.STACK.toast('AI re-summarized', 'accent'); } },
      { iconKey: 'share', label: 'Share card', action: () => window.STACK.share.card(c.id) },
    ];

    const addGroup = el('div', { class: 'modal__sidebar-group' });
    addGroup.append(el('h4', {}, 'Add to card'));
    addItems.forEach((item) => makeSideBtn(item, addGroup));
    side.append(addGroup);

    const powerGroup = el('div', { class: 'modal__sidebar-group' });
    powerGroup.append(el('h4', {}, 'Power-ups'));
    powerItems.forEach((item) => makeSideBtn(item, powerGroup));
    side.append(powerGroup);

    // ── Delete ──
    const delBtn = el('button', { class: 'modal__side-btn modal__side-btn--danger', type: 'button' });
    delBtn.append(el('span', { class: 'modal__side-btn-icon', html: icons.trash }));
    delBtn.append(el('span', { class: 'modal__side-btn-label' }, 'Delete card'));
    delBtn.addEventListener('click', () => {
      if (confirm('Delete this card?')) { window.STACK.state.deleteCard(c.id); close(); }
    });
    side.append(delBtn);

    body.append(main, side);
    panel.append(body);

    // ── Render initial tab ──
    renderTabContent(state, c, tabContent);

    return panel;
  }

  function activateTab(tabId: string) {
    const tab = document.querySelector(`[data-tab="${tabId}"]`) as HTMLElement;
    if (tab) tab.click();
  }

  function renderTabContent(state: AppState, c: Card, container: HTMLElement) {
    container.innerHTML = '';
    if (activeTab === 'desc') renderDescTab(state, c, container);
    else if (activeTab === 'checklist') renderChecklistTab(state, c, container);
    else if (activeTab === 'comments') renderCommentsTab(state, c, container);
    else if (activeTab === 'activity') renderActivityTab(state, c, container);
    else if (activeTab === 'attachments') renderAttachmentsTab(state, c, container);
    else if (activeTab === 'timetrack') renderTimeTrackTab(state, c, container);
    else if (activeTab === 'ai-summary') renderAITab(state, c, container);
  }

  // ── DESCRIPTION TAB ──
  function renderDescTab(state: AppState, c: Card, container: HTMLElement) {
    let preview = false;
    const wrap = el('div', { class: 'modal-desc-wrap' });
    const toolbar = el('div', { class: 'modal-desc-toolbar' });
    const mdBtn = (label: string, cmd: string) => {
      const btn = el('button', { type: 'button', class: 'modal-desc-tb-btn', title: label, html: cmd });
      toolbar.append(btn);
      return btn;
    };
    mdBtn('Bold', '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z"/></svg>');
    mdBtn('Italic', '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z"/></svg>');
    mdBtn('Heading', '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 4v16h3v-6h12v6h3V4h-3v6H6V4H3z"/></svg>');
    mdBtn('List', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>');
    mdBtn('Link', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>');
    toolbar.append(el('span', { class: 'modal-desc-tb-sep' }));
    const previewBtn = el('button', { type: 'button', class: 'modal-desc-tb-btn is-active' }, 'Edit');
    previewBtn.addEventListener('click', () => {
      preview = !preview;
      previewBtn.textContent = preview ? 'Preview' : 'Edit';
      previewBtn.classList.toggle('is-active', !preview);
      ta.style.display = preview ? 'none' : '';
      previewEl.style.display = preview ? 'block' : 'none';
      if (preview) renderPreview();
    });
    toolbar.append(previewBtn);
    const saveIndicator = el('span', { class: 'modal-desc-save' }, 'Saved');
    toolbar.append(saveIndicator);

    const ta = el('textarea', {
      class: 'modal__desc',
      placeholder: 'Add a detailed description…',
    }) as HTMLTextAreaElement;
    ta.value = c.description || '';

    const previewEl = el('div', { class: 'modal-desc-preview', style: 'display:none' });

    function insertMarkdown(before: string, after = ''): void {
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const sel = ta.value.slice(start, end) || 'text';
      ta.setRangeText(`${before}${sel}${after}`, start, end, 'end');
      ta.dispatchEvent(new Event('input'));
      ta.focus();
    }

    toolbar.querySelectorAll('.modal-desc-tb-btn:not(:last-child)').forEach((btn, i) => {
      const actions = ['**', '*', '##\n', '- ', '[', ']'];
      btn.addEventListener('click', () => {
        const a = actions[i];
        if (i < 2) insertMarkdown(a, a);
        else if (i === 2) insertMarkdown('## ');
        else if (i === 3) insertMarkdown('- ');
        else if (i === 4) {
          const url = prompt('URL:');
          if (url) insertMarkdown('[', `](${url})`);
        }
      });
    });

    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    const save = debounce(() => {
      window.STACK.state.updateCard(c.id, { description: ta.value });
      saveIndicator.textContent = 'Saving…';
      saveIndicator.classList.add('is-saving');
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveIndicator.textContent = 'Saved'; saveIndicator.classList.remove('is-saving'); }, 1000);
    }, 300);
    ta.addEventListener('input', () => {
      save();
      saveIndicator.textContent = 'Unsaved';
      saveIndicator.classList.remove('is-saving');
    });

    function renderPreview(): void {
      let html = ta.value
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/######\s(.+)/g, '<h6>$1</h6>')
        .replace(/#####\s(.+)/g, '<h5>$1</h5>')
        .replace(/####\s(.+)/g, '<h4>$1</h4>')
        .replace(/###\s(.+)/g, '<h3>$1</h3>')
        .replace(/##\s(.+)/g, '<h2>$1</h2>')
        .replace(/#\s(.+)/g, '<h1>$1</h1>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code>$1</code>')
        .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/^- (.+)/gm, '<li>$1</li>')
        .replace(/\n{2,}/g, '</p><p>')
        .replace(/\n/g, '<br>');
      if (!html.startsWith('<')) html = '<p>' + html;
      if (!html.endsWith('>')) html = html + '</p>';
      previewEl.innerHTML = html;
    }

    wrap.append(toolbar, ta, previewEl);
    container.append(wrap);
  }

  // ── CHECKLIST TAB ──
  let checklistInput: HTMLInputElement | null = null;

  function renderChecklistTab(state: AppState, c: Card, container: HTMLElement) {
    container.innerHTML = '';
    const fresh = window.STACK.state.get().cards.find((x) => x.id === c.id) || c;
    const done = fresh.checklist?.filter(i => i.d).length || 0;
    const total = fresh.checklist?.length || 0;
    const pct = total ? Math.round(done / total * 100) : 0;

    const head = el('div', { class: 'modal-checklist-head' });
    const statLabel = el('span', { class: 'modal-checklist-stat' }, `${done}/${total}`);
    const pctLabel = el('span', { style: 'font-size:0.6875rem;color:var(--color-mute);margin-left:2px;font-family:var(--font-mono)' }, `${total ? `${pct}%` : ''}`);
    head.append(statLabel, pctLabel);
    const barOuter = el('div', { class: 'modal-checklist-bar' });
    const barInner = el('div', { style: `width:${pct}%` });
    barOuter.append(barInner);
    head.append(barOuter);
    container.append(head);

    const list = el('div', { class: 'checklist' });
    (fresh.checklist || []).forEach((item, idx) => {
      const row = el('div', { class: 'checklist__item' + (item.d ? ' is-done' : ''), draggable: 'true', dataset: { clIdx: String(idx) } });
      const grip = el('span', { class: 'checklist__grip', html: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="8" cy="6" r="2"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="16" cy="18" r="2"/></svg>' });
      const cb = el('input', { type: 'checkbox' }) as HTMLInputElement;
      cb.checked = item.d;
      cb.addEventListener('change', () => {
        window.STACK.state.toggleChecklist(c.id, idx);
        renderChecklistTab(window.STACK.state.get(), window.STACK.state.get().cards.find(x => x.id === c.id) || c, container);
      });
      const text = el('label', { class: item.d ? 'is-done' : '' }, item.t);
      const del = el('button', {
        type: 'button', class: 'checklist__del', 'aria-label': 'Delete item',
        html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
      });
      del.addEventListener('click', () => {
        window.STACK.state.deleteChecklistItem(c.id, idx);
        renderChecklistTab(window.STACK.state.get(), window.STACK.state.get().cards.find(x => x.id === c.id) || c, container);
      });
      row.addEventListener('dragstart', (e) => { e.dataTransfer?.setData('text/plain', String(idx)); row.classList.add('is-dragging'); });
      row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('is-over'); });
      row.addEventListener('dragleave', () => row.classList.remove('is-over'));
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('is-over');
        const from = parseInt(e.dataTransfer?.getData('text/plain') || '', 10);
        if (!isNaN(from) && from !== idx) {
          window.STACK.state.reorderChecklist(c.id, from, idx);
          renderChecklistTab(window.STACK.state.get(), window.STACK.state.get().cards.find(x => x.id === c.id) || c, container);
        }
      });
      row.append(grip, cb, text, del);
      list.append(row);
    });
    container.append(list);

    const addRow = el('div', { class: 'checklist__add' });
    checklistInput = el('input', { placeholder: 'Add item…', class: 'modal-cl-input' }) as HTMLInputElement;
    const btn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Add');
    const submit = () => {
      const v = checklistInput!.value.trim();
      if (!v) return;
      window.STACK.state.addChecklistItem(c.id, v);
      checklistInput!.value = '';
      renderChecklistTab(window.STACK.state.get(), window.STACK.state.get().cards.find(x => x.id === c.id) || c, container);
    };
    btn.addEventListener('click', submit);
    checklistInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    addRow.append(checklistInput, btn);
    container.append(addRow);

    setTimeout(() => checklistInput?.focus(), 0);
  }

  // ── COMMENTS TAB ──
  let editingCommentId: string | null = null;
  const EMOJI_LIST = ['👍', '❤️', '😄', '🎉', '😕', '🚀'];

  function renderCommentsTab(state: AppState, c: Card, container: HTMLElement) {
    container.innerHTML = '';
    const fresh = window.STACK.state.get().cards.find((x) => x.id === c.id) || c;
    const me = window.STACK.auth?.getCurrentUser()?.id;
    const list = el('div', { class: 'modal__comments-list' });
    (fresh.comments || []).forEach((cm) => {
      const u = state.members.find((m) => m.id === cm.who) || state.members[0] || { id: '?', name: 'Unknown', initials: '?' };
      const isMine = cm.who === me;
      const row = el('div', { class: 'comment' + (isMine ? ' is-mine' : '') });
      row.append(el('span', { class: 'comment__avatar', style: `background:${colorFor(u.id)}` }, u.initials));
      const body = el('div', { class: 'comment__body' });
      const head = el('div', { class: 'comment__head' });
      head.append(el('span', { class: 'comment__name' }, u.name), el('span', { class: 'comment__time' }, fmtRelative(cm.t)));
      if (cm.edited) head.append(el('span', { class: 'comment__edited' }, '(edited)'));
      if (isMine) {
        const actions = el('span', { class: 'comment__actions' });
        const editBtn = el('button', { type: 'button', class: 'comment__action', html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' });
        editBtn.addEventListener('click', () => {
          if (editingCommentId === cm.id) { editingCommentId = null; renderCommentsTab(window.STACK.state.get(), fresh, container); return; }
          editingCommentId = cm.id;
          const textEl = body.querySelector('.comment__text') as HTMLElement;
          const editTa = el('textarea', { class: 'comment__edit-ta' }) as HTMLTextAreaElement;
          editTa.value = cm.text;
          const saveEdit = () => {
            const v = editTa.value.trim();
            if (v && v !== cm.text) {
              const idx = fresh.comments.indexOf(cm);
              if (idx !== -1) {
                fresh.comments[idx] = { ...cm, text: v, edited: true };
                window.STACK.state.updateCard(c.id, { comments: [...fresh.comments] });
              }
            }
            editingCommentId = null;
            renderCommentsTab(window.STACK.state.get(), fresh, container);
          };
          editTa.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveEdit(); } });
          textEl.replaceWith(editTa);
          editTa.focus();
          const saveBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button', style: 'margin-top:4px' }, 'Save');
          saveBtn.addEventListener('click', saveEdit);
          editTa.after(saveBtn);
        });
        const delBtn = el('button', { type: 'button', class: 'comment__action', html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' });
        delBtn.addEventListener('click', () => {
          const idx = fresh.comments.indexOf(cm);
          if (idx !== -1) {
            fresh.comments.splice(idx, 1);
            window.STACK.state.updateCard(c.id, { comments: [...fresh.comments] });
            renderCommentsTab(window.STACK.state.get(), fresh, container);
          }
        });
        actions.append(editBtn, delBtn);
        head.append(actions);
      }
      body.append(head, el('p', { class: 'comment__text' }, cm.text));

      // Emoji reactions
      const reactBar = el('div', { class: 'comment__reactions' });
      const myReacts = cm.reactions || {};
      const allEmojis = new Set<string>(EMOJI_LIST);
      Object.keys(myReacts).forEach((e) => allEmojis.add(e));
      allEmojis.forEach((emoji) => {
        const users = myReacts[emoji] || [];
        const hasMe = me ? users.includes(me) : false;
        const chip = el('button', { type: 'button', class: 'comment__reaction' + (hasMe ? ' is-active' : '') });
        chip.append(document.createTextNode(`${emoji} ${users.length || ''}`));
        chip.addEventListener('click', () => {
          const idx = fresh.comments.indexOf(cm);
          if (idx === -1) return;
          const updated = { ...fresh.comments[idx] };
          const reacts = { ...(updated.reactions || {}) };
          const list2 = [...(reacts[emoji] || [])];
          if (me) {
            const mi = list2.indexOf(me);
            if (mi !== -1) list2.splice(mi, 1);
            else list2.push(me);
          }
          if (list2.length) reacts[emoji] = list2;
          else delete reacts[emoji];
          updated.reactions = reacts;
          fresh.comments[idx] = updated;
          window.STACK.state.updateCard(c.id, { comments: [...fresh.comments] });
          renderCommentsTab(window.STACK.state.get(), fresh, container);
        });
        reactBar.append(chip);
      });
      body.append(reactBar);

      row.append(body);
      list.append(row);
    });
    container.append(list);

    const myMember = state.members.find((m) => m.id === window.STACK.auth?.getCurrentUser()?.id) || state.members[0] || { id: 'you', name: 'You', initials: 'Y' };
    const composer = el('div', { class: 'comment-composer' });
    composer.append(el('span', { class: 'comment__avatar', style: `background:${colorFor(myMember.id)}` }, myMember.initials));
    const wrap = el('div', { class: 'modal-composer-body' });
    const ta = el('textarea', { placeholder: 'Write a comment… ⌘+Enter to send', class: 'modal-composer-input' }) as HTMLTextAreaElement;
    const actions = el('div', { class: 'modal-composer-actions' });
    const submitBtn = el('button', { class: 'btn btn--primary btn--sm', type: 'button' }, 'Comment');
    submitBtn.addEventListener('click', () => {
      const t = ta.value.trim();
      if (!t) return;
      window.STACK.state.addComment(c.id, t);
      ta.value = '';
      renderCommentsTab(window.STACK.state.get(), window.STACK.state.get().cards.find(x => x.id === c.id) || c, container);
    });
    ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submitBtn.click(); } });
    actions.append(submitBtn);
    wrap.append(ta, actions);
    composer.append(wrap);
    container.append(composer);
  }

  // ── ACTIVITY TAB ──
  function renderActivityTab(state: AppState, c: Card, container: HTMLElement) {
    const types = ['all', 'created', 'moved', 'checklist', 'comment', 'label', 'updated'];
    let activeType = 'all';

    function renderActivity() {
      container.innerHTML = '';
      const filterBar = el('div', { class: 'activity-filters' });
      types.forEach((t) => {
        const btn = el('button', { type: 'button', class: 'activity-filter' + (t === activeType ? ' is-active' : '') }, t);
        btn.addEventListener('click', () => { activeType = t; renderActivity(); });
        filterBar.append(btn);
      });
      container.append(filterBar);

      const list = el('div', { class: 'activity' });
      const items = c.activity || [];
      const filtered = activeType === 'all' ? items : items.filter((a) => a.text.startsWith(activeType));
      if (!filtered.length) {
        list.append(el('p', { style: 'text-align:center;color:var(--color-mute,#999);font-size:0.8125rem;padding:20px' }, 'No activity yet'));
      } else {
        [...filtered].reverse().forEach((a) => {
          const u = state.members.find((m) => m.id === a.who) || state.members[0] || { id: '?', name: 'Unknown', initials: '?' };
          const iconMap: Record<string, string> = { created: '➕', moved: '↗️', checklist: '☑️', comment: '💬', label: '🏷️', updated: '✏️' };
          const prefix = a.text.split(' ')[0];
          const row = el('div', { class: 'activity__item' });
          row.append(el('span', { class: 'activity__icon' }, iconMap[prefix] || '📌'));
          const time = el('span', { class: 'activity__time' }, fmtRelative(a.t));
          const text = el('span', { class: 'activity__text' }, `${u.name} ${a.text}`);
          row.append(time, text);
          list.append(row);
        });
      }
      container.append(list);
    }
    renderActivity();
  }

  // ── AI TAB ──
  function renderAITab(state: AppState, c: Card, container: HTMLElement) {
    const { summary, suggestions } = window.STACK.ai.summarize(c, state);
    const box = el('div', { class: 'modal__ai-box' });
    box.append(el('p', { style: 'font-size:0.8125rem;color:var(--color-body,#555);line-height:1.5' }, summary));
    if (suggestions.length) {
      const ul = el('ul', { style: 'margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px' });
      suggestions.forEach((s) => {
        const li = el('li', {
          class: 'modal__ai-box-suggestion',
          html: `<span>${s}</span>`,
        });
        li.addEventListener('click', () => {
          if (s.includes('checklist') || s.includes('step')) {
            activateTab('checklist');
          } else if (s.includes('description')) {
            activateTab('desc');
          }
          window.STACK.toast('📌 AI suggestion applied', 'accent');
        });
        ul.append(li);
      });
      box.append(ul);
    }
    container.append(box);
  }

  // ── VERIFY CATEGORY SPECS ──
  function verifyCategorySpecs(cardId: string, cat: CategoryDef) {
    const fresh = window.STACK.state.get().cards.find((x) => x.id === cardId);
    if (!fresh) return;
    let ok = true;
    let msg = '';
    const desc = (fresh.description ?? '').toLowerCase();
    if (cat.id === 'bug') {
      const has = desc.includes('reproduce') || desc.includes('steps') || fresh.checklist?.some(i => i.t.toLowerCase().includes('repro') || i.t.toLowerCase().includes('step'));
      ok = has; msg = has ? '✅ Bug Report guidelines verified' : '❌ Missing reproduction steps';
    } else if (cat.id === 'story') {
      const has = desc.includes('acceptance') || fresh.checklist?.some(i => i.t.toLowerCase().includes('acceptance'));
      ok = has; msg = has ? '✅ Story guidelines verified' : '❌ Missing acceptance criteria';
    } else {
      const complete = fresh.checklist?.length > 0 && fresh.checklist.every(i => i.d);
      ok = complete; msg = complete ? '✅ All guidelines verified' : fresh.checklist?.length === 0 ? '❌ Checklist is empty' : '❌ Complete all checklist items';
    }
    window.STACK.toast(msg, ok ? 'success' : 'error');
  }

  // ── ATTACHMENTS TAB ──
  function renderAttachmentsTab(state: AppState, c: Card, container: HTMLElement) {
    const fresh = window.STACK.state.get().cards.find((x) => x.id === c.id) || c;
    const atts = fresh.attachments || [];
    const grid = el('div', { class: 'attach-grid' });
    atts.forEach((a) => {
      const card = el('div', { class: 'attach-card' });
      const isImg = a.type.startsWith('image/');
      if (isImg) {
        const img = el('img', { class: 'attach-card__thumb', src: a.url, alt: a.name, loading: 'lazy' }) as HTMLImageElement;
        card.append(img);
      } else {
        const icon = a.type.startsWith('video/') ? '🎬' : '📄';
        card.append(el('div', { class: 'attach-card__icon' }, icon));
      }
      const info = el('div', { class: 'attach-card__info' });
      info.append(el('div', { class: 'attach-card__name' }, a.name));
      info.append(el('div', { class: 'attach-card__meta' }, `${(a.size / 1024).toFixed(0)} KB · ${new Date(a.addedAt).toLocaleDateString()}`));
      card.append(info);
      const del = el('button', { type: 'button', class: 'attach-card__del', html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' });
      del.addEventListener('click', async () => {
        try {
          const token = localStorage.getItem('stack.api_token');
          const API_BASE = location.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
          const res = await fetch(`${API_BASE}/cards/${c.id}/attachments/${a.id}`, {
            method: 'DELETE',
            headers: token ? { 'Authorization': `Bearer ${token}` } : {},
          });
          if (!res.ok) throw new Error();
          if (fresh.attachments) {
            fresh.attachments = fresh.attachments.filter((x) => x.id !== a.id);
            window.STACK.state.updateCard(c.id, { attachments: [...fresh.attachments] });
          }
          renderAttachmentsTab(window.STACK.state.get(), fresh, container);
        } catch { window.STACK.toast('Failed to delete attachment', 'error'); }
      });
      card.append(del);
      grid.append(card);
    });
    container.append(grid);

    const dropZone = el('div', { class: 'attach-dropzone' }, 'Drop files here or click to upload');
    const fileInput = el('input', { type: 'file', multiple: true, style: 'display:none' }) as HTMLInputElement;
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-over'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault(); dropZone.classList.remove('is-over');
      handleFiles(e.dataTransfer?.files);
    });
    fileInput.addEventListener('change', () => handleFiles(fileInput.files));
    container.append(dropZone, fileInput);

    function handleFiles(files?: FileList | null): void {
      if (!files) return;
      const API_BASE = location.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';
      const token = localStorage.getItem('stack.api_token');
      Array.from(files).forEach(async (f) => {
        try {
          const formData = new FormData();
          formData.append('file', f);
          const res = await fetch(`${API_BASE}/cards/${c.id}/attachments`, {
            method: 'POST',
            headers: token ? { 'Authorization': `Bearer ${token}` } : {},
            body: formData,
          });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data?.error || `Upload failed (${res.status})`);
          }
          const result = await res.json();
          const a = result.attachment;
          const fresh2 = window.STACK.state.get().cards.find((x) => x.id === c.id) || c;
          if (!fresh2.attachments) fresh2.attachments = [];
          fresh2.attachments.push(a);
          window.STACK.state.updateCard(c.id, { attachments: [...fresh2.attachments] });
          renderAttachmentsTab(window.STACK.state.get(), fresh2, container);
        } catch (err: any) {
          window.STACK.toast(err?.message || 'Upload failed', 'error');
        }
      });
    }
  }

  // ── TIME TRACKING TAB ──
  function renderTimeTrackTab(state: AppState, c: Card, container: HTMLElement) {
    const key = 'stack.time';
    const raw = localStorage.getItem(key);
    const tally: Record<string, number> = raw ? JSON.parse(raw) : {};
    const sessions = tally[c.id] || 0;

    const runBtn = el('button', { type: 'button', class: 'btn btn--primary', style: 'width:100%;padding:10px;font-size:0.875rem' }, sessions > 0 ? '⏱ Log another session' : '⏱ Start tracking');
    runBtn.addEventListener('click', () => {
      tally[c.id] = (tally[c.id] || 0) + 1;
      localStorage.setItem(key, JSON.stringify(tally));
      window.STACK.toast(`⏱ Session logged (${tally[c.id]} total)`, 'success');
      renderTimeTrackTab(state, c, container);
    });

    const resetBtn = el('button', { type: 'button', class: 'btn', style: 'width:100%;padding:8px;font-size:0.75rem;margin-top:6px;color:var(--color-mute)' }, 'Reset time');
    resetBtn.addEventListener('click', () => {
      delete tally[c.id];
      localStorage.setItem(key, JSON.stringify(tally));
      renderTimeTrackTab(state, c, container);
    });

    const box = el('div', { class: 'timetrack' });
    box.append(el('div', { class: 'timetrack__total' }, `${sessions} session${sessions !== 1 ? 's' : ''}`));
    if (sessions > 0) {
      box.append(el('div', { class: 'timetrack__est' }, `~${(sessions * 25)} min estimated`));
    }
    box.append(runBtn);
    if (sessions > 0) box.append(resetBtn);
    container.append(box);
  }

  // ── SIDEBAR HELPERS ──
  function togglePomo(card: Card): void {
    if (window.STACK.pomo.isActive(card.id)) window.STACK.pomo.stop();
    else window.STACK.pomo.start(card.id);
  }

  function startTimeTrack(card: Card): void {
    if (window.STACK.timetrack?.isActive(card.id)) {
      window.STACK.timetrack.stop(card.id);
      const total = window.STACK.timetrack.getTotalForCard(card.id);
      window.STACK.toast(`⏱ Stopped — total ${window.STACK.timetrack.formatDuration(total)}`, 'success');
    } else {
      window.STACK.timetrack.start(card.id);
    }
  }

  // ── POPOVER SYSTEM ──
  function openPopover(anchor: HTMLElement | null, build: (close: () => void) => HTMLElement): void {
    closePopovers();
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const pop = el('div', { class: 'modal-popover' });
    pop.append(build(() => closePopovers()));
    document.body.append(pop);
    // Measure after append so layout is computed
    const pw = pop.offsetWidth || 260;
    const ph = pop.offsetHeight || 300;
    // Horizontal: prefer left of anchor, fallback right, then center
    let left = r.left - pw - 8;
    if (left < 8) left = r.right + 8;
    if (left + pw > window.innerWidth - 8) left = Math.max(8, (window.innerWidth - pw) / 2);
    pop.style.left = `${left}px`;
    // Vertical: try below anchor first, then above, then centered
    let top = r.top;
    if (top + ph > window.innerHeight - 8) {
      top = r.bottom - ph;
      if (top < 8) top = Math.max(8, (window.innerHeight - ph) / 2);
    }
    pop.style.top = `${Math.max(8, top)}px`;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closePopovers(); };
    const doc = (e: MouseEvent) => { if (!pop.contains(e.target as Node)) closePopovers(); };
    setTimeout(() => { document.addEventListener('click', doc, true); document.addEventListener('keydown', esc, true); }, 0);
    window.__popoverCleanup = () => { document.removeEventListener('click', doc, true); document.removeEventListener('keydown', esc, true); };
  }

  function closePopovers(): void {
    document.querySelectorAll('.modal-popover').forEach(p => p.remove());
    if (window.__popoverCleanup) { window.__popoverCleanup(); window.__popoverCleanup = null; }
  }

  // ── PICKER BUILDERS ──
  function buildLabelPicker(card: Card, close: () => void): HTMLElement {
    const st = window.STACK.state.get();
    const wrap = el('div', { class: 'popover-inner' });
    wrap.append(el('div', { class: 'popover-head' }, 'Labels'));
    const grid = el('div', { class: 'popover-grid' });

    function renderLabels() {
      grid.innerHTML = '';
      const s = window.STACK.state.get();
      Object.values(s.labels).forEach((l) => {
        const active = card.labels.includes(l.id);
        const wrap2 = el('div', { class: 'popover-chip-wrap' });
        const b = el('button', {
          class: 'popover-chip' + (active ? ' is-active' : ''), type: 'button',
        });
        b.append(el('span', { class: 'popover-dot', style: `background:${l.color}` }));
        b.append(el('span', {}, l.name));
        if (active) b.append(el('span', { style: 'margin-left:auto;color:var(--color-link,#0070f3);font-weight:700' }, '✓'));
        b.addEventListener('click', () => {
          card.labels = active ? card.labels.filter(x => x !== l.id) : [...card.labels, l.id];
          window.STACK.state.updateCard(card.id, { labels: card.labels });
          close(); reOpen(card.id);
        });
        wrap2.append(b);
        const del = el('button', {
          type: 'button', class: 'popover-chip-del',
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        });
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!confirm(`Delete label "${l.name}"? It will be removed from all cards.`)) return;
          delete s.labels[l.id];
          s.cards.forEach((crd) => { crd.labels = crd.labels.filter((x) => x !== l.id); });
          window.STACK.state.persist();
          close(); reOpen(card.id);
        });
        wrap2.append(del);
        grid.append(wrap2);
      });
    }
    renderLabels();
    wrap.append(grid);

    // Custom label creator
    const createSection = el('div', { class: 'popover-label-create' });
    createSection.append(el('div', { class: 'popover-label-create-head' }, 'Create new label'));
    const colorPresets = ['#c43d12', '#1f2a4a', '#4a6932', '#a87b0a', '#6b3a1a', '#2a4a3a', '#5a2a4a', '#6c5ce7'];
    let selectedColor = colorPresets[0];
    const colorPicker = el('div', { class: 'popover-label-colors' });
    colorPresets.forEach((c) => {
      const dot = el('button', {
        type: 'button', class: 'popover-label-color' + (c === selectedColor ? ' is-active' : ''),
        style: `background:${c}`, dataset: { color: c },
      });
      dot.addEventListener('click', () => {
        selectedColor = c;
        colorPicker.querySelectorAll('.popover-label-color').forEach((d) => d.classList.remove('is-active'));
        dot.classList.add('is-active');
      });
      colorPicker.append(dot);
    });
    const inputRow = el('div', { class: 'popover-label-input-row' });
    const nameInput = el('input', { type: 'text', class: 'popover-label-input', placeholder: 'Label name…' }) as HTMLInputElement;
    const addBtn = el('button', { type: 'button', class: 'popover-label-add-btn' }, 'Create');
    addBtn.addEventListener('click', () => {
      const name = nameInput.value.trim();
      if (!name) return;
      const s = window.STACK.state.get();
      const newId = window.STACK.uid('lbl');
      s.labels[newId] = { id: newId, name, color: selectedColor };
      card.labels.push(newId);
      window.STACK.state.updateCard(card.id, { labels: card.labels });
      window.STACK.state.persist();
      close(); reOpen(card.id);
    });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addBtn.click(); } });
    inputRow.append(nameInput, addBtn);
    createSection.append(colorPicker, inputRow);
    wrap.append(createSection);

    return wrap;
  }

  function buildDuePicker(card: Card, close: () => void): HTMLElement {
    const wrap = el('div', { class: 'popover-inner' });
    wrap.append(el('div', { class: 'popover-head' }, 'Due date'));
    const inp = el('input', { type: 'date', class: 'popover-date' }) as HTMLInputElement;
    if (card.due) inp.value = new Date(card.due).toISOString().slice(0, 10);
    inp.addEventListener('change', () => {
      if (!inp.value) return;
      window.STACK.state.updateCard(card.id, { due: new Date(inp.value + 'T17:00:00').getTime() });
      close(); reOpen(card.id);
    });
    wrap.append(inp);
    const chips = el('div', { class: 'popover-chips' });
    const day = 86400000;
    [{ label: 'Today', off: 0 }, { label: 'Tomorrow', off: day }, { label: 'Next week', off: 7 * day }, { label: 'Next month', off: 30 * day }].forEach((q) => {
      const b = el('button', { class: 'popover-chip', type: 'button' }, q.label);
      b.addEventListener('click', () => {
        const d = new Date(); d.setDate(d.getDate() + Math.round(q.off / day)); d.setHours(17, 0, 0, 0);
        window.STACK.state.updateCard(card.id, { due: d.getTime() }); close(); reOpen(card.id);
      });
      chips.append(b);
    });
    wrap.append(chips);
    if (card.due) {
      const clear = el('button', { class: 'popover-danger', type: 'button' }, 'Clear date');
      clear.addEventListener('click', () => { window.STACK.state.updateCard(card.id, { due: null }); close(); reOpen(card.id); });
      wrap.append(clear);
    }
    return wrap;
  }

  function buildAssigneePicker(card: Card, close: () => void): HTMLElement {
    const state = window.STACK.state.get();
    const wrap = el('div', { class: 'popover-inner' });
    wrap.append(el('div', { class: 'popover-head' }, 'Assignees'));
    const list = el('div', { class: 'popover-list' });
    state.members.forEach((u) => {
      const active = card.assignees.includes(u.id);
      const row = el('button', { class: 'popover-row' + (active ? ' is-active' : ''), type: 'button' });
      row.append(el('span', { style: `background:${colorFor(u.id)};width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:9px;font-weight:700;color:#fff;flex-shrink:0` }, u.initials));
      row.append(el('span', { style: 'flex:1;text-align:left' }, u.name));
      if (active) row.append(el('span', { style: 'color:var(--color-link,#0070f3);font-weight:700' }, '✓'));
      row.addEventListener('click', () => {
        card.assignees = active ? card.assignees.filter(x => x !== u.id) : [...card.assignees, u.id];
        window.STACK.state.updateCard(card.id, { assignees: card.assignees });
        close(); reOpen(card.id);
      });
      list.append(row);
    });
    wrap.append(list);
    return wrap;
  }

  function buildCoverPicker(card: Card, close: () => void): HTMLElement {
    const wrap = el('div', { class: 'popover-inner' });
    wrap.append(el('div', { class: 'popover-head' }, 'Cover'));
    const grid = el('div', { class: 'popover-cover-grid' });
    const covers = [
      { id: 'wave', bg: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' },
      { id: 'graph', bg: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' },
      { id: 'marble', bg: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' },
      { id: 'sunset', bg: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' },
      { id: 'ocean', bg: 'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)' },
      { id: 'stripes', bg: 'repeating-linear-gradient(45deg, #d97706 0 6px, #f5a623 6px 12px)' },
      { id: null, bg: '#f5f5f5' },
    ];
    covers.forEach((cv) => {
      const active = (card.cover || null) === cv.id;
      const b = el('button', { class: 'popover-cover' + (active ? ' is-active' : ''), type: 'button', style: `background:${cv.bg}` });
      b.append(el('span', { style: `font-size:0.6875rem;font-weight:500;background:rgba(0,0,0,0.4);color:#fff;padding:2px 8px;border-radius:4px` }, cv.id || 'None'));
      b.addEventListener('click', () => { window.STACK.state.updateCard(card.id, { cover: cv.id as any }); close(); reOpen(card.id); });
      grid.append(b);
    });
    wrap.append(grid);
    return wrap;
  }

  function buildListPicker(card: Card, close: () => void): HTMLElement {
    const state = window.STACK.state.get();
    const wrap = el('div', { class: 'popover-inner' });
    wrap.append(el('div', { class: 'popover-head' }, 'Move to list'));
    const list = el('div', { class: 'popover-list' });
    state.lists.forEach((l) => {
      const active = card.listId === l.id;
      const row = el('button', { class: 'popover-row' + (active ? ' is-active' : ''), type: 'button' });
      row.append(el('span', { style: `background:${l.color};width:12px;height:12px;border-radius:3px;flex-shrink:0` }));
      row.append(el('span', { style: 'flex:1;text-align:left' }, `${l.title} (${state.cards.filter(c => c.listId === l.id).length})`));
      if (!active) row.addEventListener('click', () => { window.STACK.state.moveCard(card.id, l.id, state.cards.filter(c => c.listId === l.id).length); close(); reOpen(card.id); });
      list.append(row);
    });
    wrap.append(list);
    return wrap;
  }

  function reOpen(cardId: string): void { close(); setTimeout(() => open(cardId), 0); }

  function debounce<F extends (...args: any[]) => void>(fn: F, ms: number): F {
    let t: ReturnType<typeof setTimeout> | null = null;
    return ((...args: any[]) => { if (t) clearTimeout(t); t = setTimeout(() => fn(...args), ms); }) as F;
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { modal: { open, close } });
})();
