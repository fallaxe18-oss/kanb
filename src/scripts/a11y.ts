/**
 * a11y.ts — focus management, focus trap, live regions, keyboard navigation.
 *
 * Features:
 *   - Focus trap for modal/overlay panels
 *   - Live region announcements for screen readers
 *   - Arrow key navigation between cards
 *   - Skip to content link
 *   - Reduced motion support
 */

(function () {
  const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

  let liveRegion: HTMLElement | null = null;

  function ensureLiveRegion(): HTMLElement {
    if (liveRegion) return liveRegion;
    liveRegion = document.createElement('div');
    liveRegion.setAttribute('role', 'status');
    liveRegion.setAttribute('aria-live', 'polite');
    liveRegion.setAttribute('aria-atomic', 'true');
    liveRegion.className = 'sr-only';
    document.body.append(liveRegion);
    return liveRegion;
  }

  function announce(message: string, priority: 'polite' | 'assertive' = 'polite'): void {
    const region = ensureLiveRegion();
    region.setAttribute('aria-live', priority);
    region.textContent = '';
    requestAnimationFrame(() => { region.textContent = message; });
  }

  function trapFocus(container: HTMLElement, e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;
    const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function setInitialFocus(panel: HTMLElement | null, opts: { initialFocus?: string } = {}): void {
    if (!panel) return;
    const target = (opts.initialFocus ? panel.querySelector(opts.initialFocus) : null) as HTMLElement | null
      ?? panel.querySelector<HTMLElement>(FOCUSABLE)
      ?? panel;
    requestAnimationFrame(() => {
      try { (target as HTMLElement).focus({ preventScroll: false }); }
      catch { (target as HTMLElement).focus(); }
    });
  }

  function onGlobalKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    const overlays = document.querySelectorAll<HTMLElement>('.modal, .focus');
    if (!overlays.length) return;
    const top = overlays[overlays.length - 1];
    e.stopPropagation();
    const closeBtn = top.querySelector<HTMLElement>('.modal__close');
    if (closeBtn) closeBtn.click();
    else top.remove();
    announce('Panel closed');
  }

  function onArrowKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const t = e.target as Element | null;
    if (t && typeof t.matches === 'function' && t.matches('input, textarea, [contenteditable="true"]')) return;

    const cards = Array.from(document.querySelectorAll<HTMLElement>('.card:not([style*="display: none"])'));
    if (!cards.length) return;

    const current = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.card');
    if (!current) return;

    const idx = cards.indexOf(current);
    if (idx < 0) return;

    let next: HTMLElement | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      next = cards[Math.min(cards.length - 1, idx + 1)];
    } else {
      next = cards[Math.max(0, idx - 1)];
    }

    if (next) {
      e.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function init(): void {
    document.addEventListener('keydown', onGlobalKey, { capture: true });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const overlay = Array.from(document.querySelectorAll<HTMLElement>('.modal, .focus, .cmdk')).pop();
      if (overlay) trapFocus(overlay, e);
    });
    document.addEventListener('keydown', onArrowKey);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('reduce-motion');
    }
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { a11y: { init, setInitialFocus, trapFocus, announce } });
})();
