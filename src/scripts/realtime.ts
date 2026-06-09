(function () {
  let ws: WebSocket | null = null;
  let ch: BroadcastChannel | null = null;
  let simTimer: ReturnType<typeof setInterval> | null = null;
  let started = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let boardId: string | null = null;
  let _userId: string | null = null;
  let _userName: string | null = null;
  let alive = false;

  function init(): void {
    if (started) return;
    started = true;

    boardId = (() => { try { return localStorage.getItem('stack.current_board_id'); } catch { return null; } })();
    _userId = window.STACK.auth?.getCurrentUser()?.id || null;
    _userName = window.STACK.auth?.getCurrentUser()?.name || 'Anonymous';

    tryWs();
    if (!ws) {
      tryBc();
    }
    startSimulation();
  }

  function getWsUrl(): string | null {
    if (!boardId) return null;
    const apiBase = (window as any).location?.hostname === 'localhost'
      ? 'ws://localhost:8787'
      : 'wss://kanban-api.kanbanboardfree.xyz';
    const token = (() => { try { return localStorage.getItem('stack.api_token'); } catch { return null; } })();
    const params = new URLSearchParams({ boardId, userId: _userId || '', userName: _userName || '' });
    if (token) params.set('token', token);
    return `${apiBase}/ws?${params}`;
  }

  function tryWs() {
    const url = getWsUrl();
    if (!url) return;
    try {
      ws = new WebSocket(url);
      ws.onopen = () => { alive = true; updateStatus(); };
      ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch {} };
      ws.onclose = () => {
        alive = false;
        ws = null;
        updateStatus();
        if (started) {
          reconnectTimer = setTimeout(tryWs, 3000);
        }
      };
      ws.onerror = () => { ws?.close(); };
    } catch {
      ws = null;
    }
  }

  function tryBc() {
    if ('BroadcastChannel' in window) {
      ch = new BroadcastChannel('stack-realtime');
      ch.onmessage = (e) => handle(e.data);
    }
  }

  function broadcast(msg: unknown): void {
    if (ws && alive) {
      ws.send(JSON.stringify(msg));
    }
    if (ch) ch.postMessage(msg);
  }

  function handle(msg: any): void {
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'connected':
        alive = true;
        updateStatus();
        break;

      case 'card:moved':
        handleCardMoved(msg);
        break;

      case 'card:updated':
        handleCardUpdated(msg);
        break;

      case 'card:created':
        handleCardCreated(msg);
        break;

      case 'card:deleted':
        handleCardDeleted(msg);
        break;

      case 'presence':
        updatePresence(msg);
        break;

      case 'toast':
        if (msg.text) window.STACK.toast('👥 ' + msg.text, 'default');
        break;

      case 'pong':
        break;
    }
  }

  function handleCardMoved(msg: any) {
    const state = window.STACK.state.get();
    const c = state.cards.find(x => x.id === msg.cardId);
    if (c) {
      c.listId = msg.toListId ?? c.listId;
      window.STACK.state.persist();
    }
  }

  function handleCardUpdated(msg: any) {
    if (!msg.card) return;
    const state = window.STACK.state.get();
    const c = state.cards.find(x => x.id === msg.cardId);
    if (c) {
      Object.assign(c, msg.card);
      window.STACK.state.persist();
    }
  }

  function handleCardCreated(msg: any) {
    if (!msg.card) return;
    const state = window.STACK.state.get();
    const exists = state.cards.find(x => x.id === msg.card.id);
    if (!exists) {
      state.cards.push(msg.card);
      window.STACK.state.persist();
    }
  }

  function handleCardDeleted(msg: any) {
    const state = window.STACK.state.get();
    state.cards = state.cards.filter(x => x.id !== msg.cardId);
    window.STACK.state.persist();
  }

  function updatePresence(msg: any) {
    const el = document.getElementById('presence-indicator');
    if (!el) return;
    const count = msg.clients?.length || 0;
    if (count > 1) {
      el.textContent = `👥 ${count} online`;
      el.className = 'presence presence--online';
    } else {
      el.textContent = '';
      el.className = 'presence';
    }
  }

  function updateStatus() {
    const el = document.getElementById('realtime-status');
    if (!el) return;
    if (alive) {
      el.textContent = '● live';
      el.className = 'realtime-status realtime-status--live';
    } else {
      el.textContent = '○ offline';
      el.className = 'realtime-status realtime-status--offline';
    }
  }

  function startSimulation(): void {
    if (simTimer) return;
    const messages = [
      'Mira moved "Onboarding flow v3" to Review',
      'Kai started a Pomodoro on "Migrate billing"',
      'Solange commented on "Pricing page rewrite"',
      'Kai added a checklist to "Cmd+K: open recent boards"',
      'Mira archived "Press kit refresh"',
    ];
    simTimer = setInterval(() => {
      if (Math.random() < 0.4 && !alive) {
        const text = messages[Math.floor(Math.random() * messages.length)];
        window.STACK.toast('👥 ' + text, 'default');
      }
    }, 18000);
  }

  function destroy(): void {
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (ws) { ws.close(); ws = null; }
    if (ch) { ch.close(); ch = null; }
    alive = false;
    started = false;
  }

  function getClients(): number {
    const el = document.getElementById('presence-indicator');
    if (!el?.textContent) return 1;
    const m = el.textContent.match(/\d+/);
    return m ? parseInt(m[0]) : 1;
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { realtime: { init, broadcast, destroy, getClients, alive: () => alive } });
})();
