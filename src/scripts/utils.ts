/**
 * utils.ts — small DOM/formatting helpers used everywhere.
 * Exposes itself as window.STACK.utils (and a few ergonomic aliases on the root).
 */

(function () {
  const $  = <T extends Element = Element>(sel: string, root: ParentNode = document): T | null =>
    root.querySelector(sel) as T | null;
  const $$ = <T extends Element = Element>(sel: string, root: ParentNode = document): T[] =>
    Array.from(root.querySelectorAll(sel)) as T[];

  type Attrs = Record<string, unknown> & { class?: string; html?: string; dataset?: Record<string, string> };
  const el = (tag: string, attrs: Attrs = {}, ...children: unknown[]): HTMLElement => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = String(v);
      else if (k === 'html') {
        // — Patch inline SVGs that forgot width/height. Without explicit
        //   size, browsers fall back to 300×150 and blow up the parent
        //   button (the "huge add card button" bug). We rewrite any
        //   <svg viewBox=...> to include a 14×14 default. Callers that
        //   need a different size can pass width="N" height="N" inside
        //   the SVG itself. —
        let html = String(v);
        html = html.replace(/<svg(\s+)(?![^>]*\bwidth=)/gi, '<svg$1width="14" height="14" ');
        node.innerHTML = html;
      }
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v as object);
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else {
        node.setAttribute(k, String(v));
      }
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  };

  const escape = (s: string = ''): string => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

  const fmtDate = (d: number | string | Date): string => {
    if (!d) return '';
    const dt = new Date(d);
    const now = new Date();
    const diff = (dt.getTime() - now.getTime()) / 86_400_000;
    if (Math.abs(diff) < 1) return 'Today';
    if (Math.abs(diff) < 2) return dt > now ? 'Tomorrow' : 'Yesterday';
    if (Math.abs(diff) < 7) return dt.toLocaleDateString(undefined, { weekday: 'long' });
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const fmtRelative = (d: number | string | Date): string => {
    const dt = new Date(d);
    const diff = (Date.now() - dt.getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86_400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604_800) return `${Math.floor(diff / 86_400)}d ago`;
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const uid = (p = 'id'): string =>
    `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

  const initials = (name = ''): string =>
    name.trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase();

  const debounce = <F extends (...a: unknown[]) => void>(fn: F, ms = 200): F => {
    let t: ReturnType<typeof setTimeout> | null = null;
    return ((...args: unknown[]) => {
      if (t) clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    }) as F;
  };

  const on = (node: ParentNode, ev: string, sel: string, fn: (e: Event, target: HTMLElement) => void): void => {
    node.addEventListener(ev, (e) => {
      const target = (e.target as Element | null)?.closest(sel) as HTMLElement | null;
      if (target && node.contains(target)) fn.call(target, e, target);
    });
  };

  const toast = (msg: string, kind: 'default' | 'success' | 'accent' | 'error' = 'default', ms = 2800): void => {
    const host = document.getElementById('toast-host');
    if (!host) return;
    const cls = kind && kind !== 'default' ? `toast toast--${kind}` : 'toast';
    const t = el('div', { class: cls }, msg);
    host.append(t);
    setTimeout(() => {
      t.style.transition = 'opacity 240ms, transform 240ms';
      t.style.opacity = '0';
      t.style.transform = 'translateX(20px)';
      setTimeout(() => t.remove(), 240);
    }, ms);
  };

  // — Avatars: deterministic color from a string —
  const AVATAR_PALETTE = ['#c43d12', '#1f2a4a', '#4a6932', '#a87b0a', '#6b3a1a', '#2a4a3a', '#5a2a4a'];
  const colorFor = (s = ''): string => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
  };

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    $, $$, el, escape, fmtDate, fmtRelative, uid, initials, debounce, on, toast, colorFor,
  });
})();
