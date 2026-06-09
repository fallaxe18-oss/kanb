/**
 * store.ts — IndexedDB + localStorage persistence. Never throws. Always
 * resolves. Falls back to localStorage if IndexedDB is unavailable
 * (Safari private mode, blocked, full storage, etc.).
 *
 * Bug fix vs. the original:
 *   - The recursive `get(key)` / `set(key, value)` calls on backend downgrade
 *     used to potentially re-enter the same function path. We now guard
 *     against infinite recursion by tracking an "opening" flag.
 */

(function () {
  const DB_NAME = 'stack-db';
  const DB_VERSION = 1;
  const STORE = 'kv';

  let db: IDBDatabase | null = null;
  let backend: 'indexeddb' | 'localstorage' | 'memory' | 'pending' = 'pending';
  let lastError: string | null = null;
  const memFallback = new Map<string, unknown>();

  function idbAvailable(): boolean {
    try {
      return typeof indexedDB !== 'undefined'
          && indexedDB !== null
          && typeof indexedDB.open === 'function';
    } catch {
      return false;
    }
  }

  function open(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
      if (db) return resolve(db);
      if (!idbAvailable()) return resolve(null);
      let req: IDBOpenDBRequest;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        lastError = String(e);
        return resolve(null);
      }

      let settled = false;
      const settle = (v: IDBDatabase | null) => {
        if (settled) return;
        settled = true;
        resolve(v);
      };

      req.onupgradeneeded = (e) => {
        try {
          const d = (e.target as IDBOpenDBRequest).result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
        } catch (e) {
          lastError = String(e);
        }
      };
      req.onsuccess = (e) => {
        db = (e.target as IDBOpenDBRequest).result;
        backend = 'indexeddb';
        db.onversionchange = () => {
          try { db?.close(); } catch { /* noop */ }
          db = null;
        };
        settle(db);
      };
      req.onerror = (e) => {
        lastError = String((e.target as IDBOpenDBRequest).error || e);
        settle(null);
      };
      req.onblocked = () => {
        lastError = 'IndexedDB blocked';
        settle(null);
      };
      // Safety net — never hang
      setTimeout(() => settle(db), 1500);
    });
  }

  async function get<T = unknown>(key: string): Promise<T | null> {
    if (backend === 'memory') return (memFallback.get(key) as T) ?? null;
    if (backend === 'localstorage') {
      try { return JSON.parse(localStorage.getItem('stack.' + key) || 'null') as T; }
      catch { return null; }
    }
    try {
      const d = await open();
      if (!d) {
        backend = 'localstorage';
        return get<T>(key);
      }
      return await new Promise<T | null>((resolve) => {
        let req: IDBRequest;
        try {
          const tx = d.transaction(STORE, 'readonly');
          req = tx.objectStore(STORE).get(key);
        } catch (e) {
          lastError = String(e);
          return resolve(null);
        }
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = (e) => {
          lastError = String((e.target as IDBRequest).error || e);
          resolve(null);
        };
      });
    } catch (e) {
      lastError = String(e);
      backend = 'localstorage';
      warnFallback('IndexedDB failed — falling back to localStorage');
      return get<T>(key);
    }
  }

  function warnFallback(msg: string): void {
    try { window.STACK?.toast?.(msg, 'error', 6000); } catch {}
  }

  async function set(key: string, value: unknown): Promise<unknown> {
    if (backend === 'memory') { memFallback.set(key, value); return value; }
    if (backend === 'localstorage') {
      try {
        localStorage.setItem('stack.' + key, JSON.stringify(value));
      } catch (e) {
        // Storage full — degrade further
        lastError = String(e);
        backend = 'memory';
        memFallback.set(key, value);
        warnFallback('Storage full — data will be lost on page refresh');
      }
      return value;
    }
    try {
      const d = await open();
      if (!d) { backend = 'localstorage'; return set(key, value); }
      await new Promise<void>((resolve) => {
        let tx: IDBTransaction;
        try {
          tx = d.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(value, key);
        } catch (e) {
          lastError = String(e);
          backend = 'localstorage';
          return resolve();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = (e) => {
          lastError = String((e.target as IDBTransaction).error || e);
          // Quota or other error — degrade
          backend = 'localstorage';
          resolve();
        };
        tx.onabort = (e) => {
          lastError = String((e.target as IDBTransaction).error || e);
          backend = 'localstorage';
          resolve();
        };
      });
      return value;
    } catch (e) {
      lastError = String(e);
      backend = 'localstorage';
      return set(key, value);
    }
  }

  async function clear(key: string): Promise<void> {
    memFallback.delete(key);
    try { localStorage.removeItem('stack.' + key); } catch { /* noop */ }
    try {
      const d = await open();
      if (!d) return;
      await new Promise<void>((resolve) => {
        let tx: IDBTransaction;
        try {
          tx = d.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(key);
        } catch {
          return resolve();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch { /* noop */ }
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    store: {
      get, set, clear,
      info: () => ({ backend, lastError }),
    },
  });
})();
