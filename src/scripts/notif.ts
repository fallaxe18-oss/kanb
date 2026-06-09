/**
 * notif.ts — in-app notification bell + dropdown.
 * Stores/reads notifications from localStorage key 'stack.notifs'.
 */

(function () {
  const STORAGE_KEY = 'stack.notifs';

  type Notification = {
    id: string;
    text: string;
    time: number;
    read: boolean;
    link?: string;
  };

  let dropdown: HTMLDivElement | null = null;

  function loadNotifs(): Notification[] {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as Notification[];
    } catch {
      return [];
    }
  }

  function saveNotifs(notifs: Notification[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notifs));
  }

  function ensureInit() {
    if (loadNotifs().length === 0) {
      saveNotifs([
        {
          id: crypto.randomUUID(),
          text: 'Welcome! This is your first notification.',
          time: Date.now(),
          read: false,
        },
      ]);
    }
  }

  function unreadCount(): number {
    return loadNotifs().filter((n) => !n.read).length;
  }

  function updateBadge() {
    const badge = document.getElementById('notif-badge');
    if (!badge) return;
    const count = unreadCount();
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.style.display = '';
    } else {
      badge.style.display = 'none';
    }
  }

  function timeAgo(ts: number): string {
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return `${Math.floor(days / 30)}mo ago`;
  }

  function esc(s: string): string {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function openDropdown(anchor: HTMLElement) {
    if (dropdown) {
      dropdown.remove();
      dropdown = null;
      return;
    }

    const notifs = loadNotifs();
    dropdown = document.createElement('div');
    dropdown.className = 'notif-dropdown';

    const head = document.createElement('div');
    head.className = 'notif-dropdown-head';
    const title = document.createElement('span');
    title.className = 'notif-dropdown-title';
    title.textContent = 'Notifications';
    head.appendChild(title);

    if (notifs.some((n) => !n.read)) {
      const markAllBtn = document.createElement('button');
      markAllBtn.className = 'notif-mark-all';
      markAllBtn.type = 'button';
      markAllBtn.textContent = 'Mark all read';
      markAllBtn.addEventListener('click', () => {
        const all = loadNotifs();
        all.forEach((n) => (n.read = true));
        saveNotifs(all);
        dropdown?.querySelectorAll('.notif-item.unread').forEach((el) => el.classList.remove('unread'));
        updateBadge();
      });
      head.appendChild(markAllBtn);
    }

    dropdown.appendChild(head);

    if (notifs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'notif-empty';
      empty.textContent = 'No notifications yet';
      dropdown.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'notif-list';
      const recent = notifs.slice(0, 30);
      recent.forEach((n) => {
        const item = document.createElement('div');
        item.className = 'notif-item' + (n.read ? '' : ' unread');
        item.innerHTML = `
          <span class="notif-icon">${n.read ? '🔔' : ''}</span>
          <div class="notif-body">
            <div class="notif-text">${esc(n.text)}</div>
            <div class="notif-time">${timeAgo(n.time)}</div>
          </div>
        `;
        if (!n.read) {
          item.addEventListener('click', () => {
            markRead(n.id);
            item.classList.add('notif-item');
            item.classList.remove('unread');
            updateBadge();
          });
        }
        list.appendChild(item);
      });
      dropdown.appendChild(list);
    }

    const rect = anchor.getBoundingClientRect();
    dropdown.style.top = `${rect.bottom + 4}px`;
    dropdown.style.right = `${window.innerWidth - rect.right}px`;
    dropdown.style.position = 'fixed';

    const close = (e: Event) => {
      if (!dropdown?.contains(e.target as Node) && e.target !== anchor && !anchor.contains(e.target as Node)) {
        dropdown?.remove();
        dropdown = null;
        document.removeEventListener('click', close);
        document.removeEventListener('keydown', keyHandler);
      }
    };

    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dropdown?.remove();
        dropdown = null;
        document.removeEventListener('click', close);
        document.removeEventListener('keydown', keyHandler);
      }
    };

    setTimeout(() => {
      document.addEventListener('click', close);
      document.addEventListener('keydown', keyHandler);
    }, 0);

    document.body.appendChild(dropdown);
  }

  function markRead(id: string) {
    const all = loadNotifs();
    const n = all.find((x) => x.id === id);
    if (n) n.read = true;
    saveNotifs(all);
  }

  function init() {
    ensureInit();
    updateBadge();
  }

  function destroy() {
    if (dropdown) {
      dropdown.remove();
      dropdown = null;
    }
  }

  document.addEventListener('click', (e: Event) => {
    const bell = (e.target as Element)?.closest('#notif-bell');
    if (bell) {
      e.preventDefault();
      openDropdown(bell as HTMLElement);
    }
  });

  window.STACK = window.STACK || ({} as any);
  window.STACK.notifUI = { init, destroy };
})();
