/**
 * theme.ts — Light/dark/auto theme management. Mounts a global click
 * handler for any [data-action="theme"] button on the page.
 *
 * Bug fix vs. the original:
 *   - In the original, theme.js was in <head> WITHOUT `defer` and ran
 *     before other scripts. In Astro we ship it as a module so it always
 *     runs after the DOM is parsed. The handler attaches *after* DOMContentLoaded
 *     to be safe.
 */

(function () {
  const KEY = 'kbf.theme';
  const root = document.documentElement;

  function apply(t: string): void {
    if (t === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', t);
    }
  }

  function get(): string {
    try {
      return localStorage.getItem(KEY) || 'auto';
    } catch {
      return 'auto';
    }
  }

  function set(next: string): void {
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    apply(next);
  }

  function cycle(): string {
    const cur = get();
    const next = cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto';
    set(next);
    try {
      window.STACK.toast?.(`Theme: ${next}`);
    } catch {}
    return next;
  }

  function init(): void {
    apply(get());

    document.addEventListener('click', (e) => {
      const btn = (e.target as Element | null)?.closest('[data-action="theme"]') as HTMLElement | null;
      if (!btn) return;
      cycle();
    });

    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        const v = get();
        if (v === 'auto') apply('auto');
      });
    } catch {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.STACK = window.STACK || ({} as any);
  Object.assign(window.STACK, {
    theme: { init, apply, get, set, cycle }
  });
})();
