(function () {
  const STEPS: Array<{
    target: string;
    title: string;
    body: string;
    placement: 'top' | 'bottom' | 'left' | 'right';
    beforeHighlight?: () => void;
  }> = [
    {
      target: '#board',
      title: 'Welcome to KanbanFree!',
      body: 'This is your Kanban board. Cards move left to right as tasks progress. Let us take a 30-second tour to get you started.',
      placement: 'bottom',
    },
    {
      target: '[data-list-id]',
      title: 'Lists (Columns)',
      body: 'Each column is a list representing a stage of work — "To Do", "In Progress", "Done". Drag cards between lists to update their status.',
      placement: 'bottom',
    },
    {
      target: '.lane__add',
      title: 'Add Cards',
      body: 'Click "+ Add a card" on any list to open the template chooser. Pick a template (Bug, Story, etc.) or add a blank card with pre-filled metadata.',
      placement: 'top',
      beforeHighlight: () => {
        document.querySelectorAll<HTMLElement>('.lane__add').forEach(el => el.style.outline = '2px solid var(--color-link)');
      },
    },
    {
      target: '#search',
      title: 'Search & Filters',
      body: 'Search any card by title, or use the filter pills (All, My Cards, Due Soon, Priority) to narrow down what you see.',
      placement: 'bottom',
    },
    {
      target: '.boardhead__view-toggle',
      title: 'Multiple Views',
      body: 'Switch between Board, List, and Calendar views. Each view gives you a different perspective on your work.',
      placement: 'bottom',
    },
    {
      target: '.card',
      title: 'Click a Card',
      body: 'Click any card to open its detail modal. There you will find description, checklist, comments, labels, assignees, due dates, and category-specific guidelines.',
      placement: 'right',
    },
    {
      target: '[data-action="focus"]',
      title: 'Focus Mode',
      body: 'Press F or click the target icon to enter full-screen focus mode on a card — perfect for deep work sessions.',
      placement: 'bottom',
    },
    {
      target: '#floating-help-btn',
      title: 'Help is Always Here',
      body: 'Click this floating "Guide" button anytime to re-open this tour, view shortcuts, and access help docs.',
      placement: 'left',
    },
  ];

  let currentStep = -1;
  let overlay: HTMLElement | null = null;
  let tooltip: HTMLElement | null = null;
  let spotlight: HTMLElement | null = null;

  function createOverlay() {
    overlay = document.createElement('div');
    overlay.className = 'onboarding-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none';
    document.body.append(overlay);

    spotlight = document.createElement('div');
    spotlight.className = 'onboarding-spotlight';
    spotlight.style.cssText = 'position:fixed;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,0.55),0 8px 32px rgba(0,0,0,0.3);transition:all 400ms cubic-bezier(0.22,1,0.36,1);pointer-events:none;z-index:10000';
    overlay.append(spotlight);
  }

  function createTooltip(step: typeof STEPS[0]) {
    if (tooltip) tooltip.remove();
    tooltip = document.createElement('div');
    tooltip.className = 'onboarding-tooltip';
    tooltip.style.cssText = 'position:fixed;z-index:10001;background:var(--color-canvas,#fff);border:1px solid var(--color-hairline,#e8e8e8);border-radius:16px;padding:20px 24px;max-width:380px;box-shadow:0 16px 48px rgba(0,0,0,0.18),0 4px 12px rgba(0,0,0,0.08);font-family:system-ui,sans-serif;animation:modal-in 300ms cubic-bezier(0.22,1,0.36,1)';

    const dot = document.createElement('div');
    dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:var(--color-link,#0070f3);margin-bottom:12px';

    const title = document.createElement('h3');
    title.textContent = step.title;
    title.style.cssText = 'font-size:1rem;font-weight:600;margin:0 0 6px;color:var(--color-ink,#111)';

    const body = document.createElement('p');
    body.textContent = step.body;
    body.style.cssText = 'font-size:0.8125rem;color:var(--color-body,#555);line-height:1.5;margin:0 0 16px';

    const progress = document.createElement('div');
    progress.style.cssText = 'display:flex;gap:6px;margin-bottom:14px';
    for (let i = 0; i < STEPS.length; i++) {
      const p = document.createElement('span');
      p.style.cssText = `width:${i === currentStep ? '20px' : '6px'};height:6px;border-radius:3px;background:${i === currentStep ? 'var(--color-link,#0070f3)' : 'var(--color-hairline-strong,#ccc)'};transition:all 200ms ease`;
      progress.append(p);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;justify-content:space-between;align-items:center';

    const skip = document.createElement('button');
    skip.textContent = 'Skip tour';
    skip.style.cssText = 'background:none;border:none;color:var(--color-mute,#999);font-size:0.75rem;cursor:pointer;padding:4px 0;font-family:inherit';
    skip.addEventListener('click', end);

    const nav = document.createElement('div');
    nav.style.cssText = 'display:flex;gap:8px';

    const isFirst = currentStep === 0;
    const isLast = currentStep === STEPS.length - 1;

    if (!isFirst) {
      const prev = document.createElement('button');
      prev.textContent = 'Back';
      prev.style.cssText = 'padding:6px 14px;border-radius:8px;border:1px solid var(--color-hairline,#e8e8e8);background:transparent;color:var(--color-ink,#111);font-size:0.8125rem;cursor:pointer;font-family:inherit';
      prev.addEventListener('click', () => go(currentStep - 1));
      nav.append(prev);
    }

    const next = document.createElement('button');
    next.textContent = isLast ? 'Done! 🎉' : 'Next';
    next.style.cssText = 'padding:6px 16px;border-radius:8px;border:none;background:var(--color-link,#0070f3);color:#fff;font-size:0.8125rem;font-weight:500;cursor:pointer;font-family:inherit';
    next.addEventListener('click', () => {
      if (isLast) { end(); return; }
      go(currentStep + 1);
    });
    nav.append(next);

    actions.append(skip, nav);
    tooltip.append(dot, title, body, progress, actions);
    document.body.append(tooltip);
  }

  function positionTooltip(target: HTMLElement, placement: string) {
    if (!tooltip) return;
    const tr = target.getBoundingClientRect();
    const tt = tooltip.getBoundingClientRect();
    const gap = 12;
    let left = 0, top = 0;

    switch (placement) {
      case 'top':
        left = tr.left + tr.width / 2 - tt.width / 2;
        top = tr.top - tt.height - gap;
        break;
      case 'bottom':
        left = tr.left + tr.width / 2 - tt.width / 2;
        top = tr.bottom + gap;
        break;
      case 'left':
        left = tr.left - tt.width - gap;
        top = tr.top + tr.height / 2 - tt.height / 2;
        break;
      case 'right':
        left = tr.right + gap;
        top = tr.top + tr.height / 2 - tt.height / 2;
        break;
    }

    left = Math.max(16, Math.min(left, window.innerWidth - tt.width - 16));
    top = Math.max(16, Math.min(top, window.innerHeight - tt.height - 16));

    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }

  function positionSpotlight(target: HTMLElement) {
    if (!spotlight) return;
    const r = target.getBoundingClientRect();
    const pad = 8;
    spotlight.style.left = (r.left - pad) + 'px';
    spotlight.style.top = (r.top - pad) + 'px';
    spotlight.style.width = (r.width + pad * 2) + 'px';
    spotlight.style.height = (r.height + pad * 2) + 'px';
  }

  function go(idx: number) {
    currentStep = idx;
    const step = STEPS[idx];
    if (!step) return;

    if (tooltip) tooltip.remove();

    const target = document.querySelector(step.target) as HTMLElement;
    if (!target) {
      end();
      window.STACK.toast('Tour target not found — skipping', 'accent');
      return;
    }

    if (step.beforeHighlight) step.beforeHighlight();

    target.scrollIntoView({ block: 'center', behavior: 'smooth' });

    setTimeout(() => {
      positionSpotlight(target);
      createTooltip(step);
      positionTooltip(target, step.placement);
    }, 200);
  }

  function start() {
    if (overlay) return;
    createOverlay();
    go(0);
    localStorage.setItem('stack.onboarding.seen', '1');
  }

  function end() {
    if (tooltip) { tooltip.remove(); tooltip = null; }
    if (spotlight) { spotlight.remove(); spotlight = null; }
    if (overlay) { overlay.remove(); overlay = null; }
    currentStep = -1;
    document.querySelectorAll<HTMLElement>('.lane__add').forEach(el => el.style.outline = '');
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    onboarding: {
      start,
      end,
      hasSeen: (): boolean => !!localStorage.getItem('stack.onboarding.seen'),
    }
  });
})();
