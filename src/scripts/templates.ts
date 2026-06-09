(function () {
  const KEY = 'stack.templates';

  interface UserTemplate {
    id: string;
    name: string;
    description: string;
    icon: string;
    group: string;
    preset: {
      title?: string;
      labels?: string[];
      assignees?: string[];
      due?: number;
      cover?: string;
      checklist?: { t: string; d: boolean }[];
      description?: string;
    };
    createdAt: number;
  }

  function loadAll(): UserTemplate[] {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function saveAll(templates: UserTemplate[]) {
    try { localStorage.setItem(KEY, JSON.stringify(templates)); } catch {}
  }

  function create(template: Omit<UserTemplate, 'id' | 'createdAt'>): UserTemplate {
    const t: UserTemplate = {
      ...template,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    const all = loadAll();
    all.push(t);
    saveAll(all);
    return t;
  }

  function update(id: string, patch: Partial<UserTemplate>): boolean {
    const all = loadAll();
    const idx = all.findIndex(t => t.id === id);
    if (idx === -1) return false;
    Object.assign(all[idx], patch);
    saveAll(all);
    return true;
  }

  function remove(id: string): boolean {
    const all = loadAll();
    const idx = all.findIndex(t => t.id === id);
    if (idx === -1) return false;
    all.splice(idx, 1);
    saveAll(all);
    return true;
  }

  function getAll(): UserTemplate[] {
    return loadAll();
  }

  window.STACK = window.STACK || ({} as STACK);
  (window.STACK as any).templates = { create, update, remove, getAll };
})();
