(function () {
  const STORAGE_KEY = 'stack.sync_queue';

  interface SyncOp {
    id: string;
    method: string;
    path: string;
    body?: any;
    retries: number;
    createdAt: number;
  }

  let processing = false;
  let statusEl: HTMLElement | null = null;

  function enqueue(op: Omit<SyncOp, 'id' | 'retries' | 'createdAt'>) {
    const queue = load();
    queue.push({ ...op, id: crypto.randomUUID(), retries: 0, createdAt: Date.now() });
    save(queue);
    updateStatus();
    if (!processing) process();
  }

  function load(): SyncOp[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function save(queue: SyncOp[]) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(queue)); } catch {}
  }

  async function process() {
    if (processing) return;
    processing = true;
    const queue = load();
    const remaining: SyncOp[] = [];

    for (const op of queue) {
      const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
      if (!token) { remaining.push(op); continue; }

      const apiBase = (window as any).location?.hostname === 'localhost' ? 'http://localhost:8787/api' : 'https://kanban-api.kanbanboardfree.xyz/api';

      try {
        const res = await fetch(`${apiBase}${op.path}`, {
          method: op.method,
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          ...(op.body ? { body: JSON.stringify(op.body) } : {}),
        });
        if (!res.ok && res.status !== 404 && res.status !== 409) {
          if (op.retries < 3) {
            remaining.push({ ...op, retries: op.retries + 1 });
          }
        }
      } catch {
        if (op.retries < 3) {
          remaining.push({ ...op, retries: op.retries + 1 });
        }
      }
    }

    save(remaining);
    updateStatus();
    processing = false;

    if (remaining.length > 0) {
      setTimeout(process, 15000);
    }
  }

  function updateStatus() {
    const queue = load();
    if (!statusEl) statusEl = document.getElementById('sync-status');
    if (statusEl) {
      if (queue.length > 0) {
        statusEl.textContent = `⟳ ${queue.length} pending`;
        statusEl.className = 'sync-status sync-status--pending';
      } else {
        statusEl.textContent = '✓ synced';
        statusEl.className = 'sync-status sync-status--ok';
      }
    }
  }

  function init() {
    updateStatus();
    const queue = load();
    if (queue.length > 0) process();
    window.addEventListener('online', () => { if (load().length > 0) process(); });
  }

  function pending(): number { return load().length; }

  window.STACK = window.STACK || ({} as STACK);
  (window.STACK as any).sync = { enqueue, init, pending, process };
})();
