(function () {
  const KEY = 'stack.timetrack';

  interface TimeSession {
    id: string;
    cardId: string;
    start: number;
    end: number | null;
    duration: number;
  }

  interface TimeData {
    sessions: TimeSession[];
    activeCardId: string | null;
    activeStart: number | null;
  }

  function load(): TimeData {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return { sessions: [], activeCardId: null, activeStart: null };
  }

  function save(data: TimeData) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }

  function start(cardId: string) {
    const data = load();
    if (data.activeCardId) {
      stopActive(data);
    }
    data.activeCardId = cardId;
    data.activeStart = Date.now();
    save(data);
    window.STACK.toast('⏱ Timer started', 'default');
    tickUI(cardId);
  }

  function stop(cardId?: string) {
    const data = load();
    if (!data.activeCardId) return;
    if (cardId && data.activeCardId !== cardId) return;
    stopActive(data);
    save(data);
    window.STACK.toast('⏱ Timer stopped', 'default');
    clearUI();
  }

  function stopActive(data: TimeData) {
    if (!data.activeCardId || !data.activeStart) return;
    const duration = Date.now() - data.activeStart;
    data.sessions.push({
      id: crypto.randomUUID(),
      cardId: data.activeCardId,
      start: data.activeStart,
      end: Date.now(),
      duration,
    });
    data.activeCardId = null;
    data.activeStart = null;
  }

  function getTotalForCard(cardId: string): number {
    const data = load();
    let total = data.sessions
      .filter(s => s.cardId === cardId)
      .reduce((sum, s) => sum + s.duration, 0);
    if (data.activeCardId === cardId && data.activeStart) {
      total += Date.now() - data.activeStart;
    }
    return total;
  }

  function formatDuration(ms: number): string {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function getWeeklyData(): { day: string; total: number }[] {
    const data = load();
    const days: { day: string; total: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayStr = d.toISOString().slice(0, 10);
      const dayStart = new Date(dayStr).getTime();
      const dayEnd = dayStart + 86_400_000;
      const total = data.sessions
        .filter(s => s.start >= dayStart && s.start < dayEnd)
        .reduce((sum, s) => sum + s.duration, 0);
      days.push({ day: dayStr, total });
    }
    return days;
  }

  function isActive(cardId: string): boolean {
    const data = load();
    return data.activeCardId === cardId;
  }

  function getActiveCard(): string | null {
    return load().activeCardId;
  }

  let tickTimer: ReturnType<typeof setInterval> | null = null;

  function tickUI(cardId: string) {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      const el = document.querySelector(`[data-card-id="${cardId}"] .card__time`);
      if (el) {
        const total = getTotalForCard(cardId);
        el.textContent = '⏱ ' + formatDuration(total);
      }
    }, 1000);
  }

  function clearUI() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function renderHeatmap(): string {
    const week = getWeeklyData();
    const max = Math.max(...week.map(d => d.total), 1);
    return week.map(d => {
      const pct = Math.round((d.total / max) * 100);
      const label = d.total > 0 ? formatDuration(d.total) : '0m';
      return `<div class="heatmap-cell" style="--heat:${pct}" title="${d.day}: ${label}"><span>${d.day.slice(5)}</span><div class="heatmap-bar" style="height:${pct}%"></div><small>${label}</small></div>`;
    }).join('');
  }

  function init() {
    const active = getActiveCard();
    if (active) tickUI(active);
  }

  window.STACK = window.STACK || ({} as STACK);
  (window.STACK as any).timetrack = { start, stop, getTotalForCard, formatDuration, getWeeklyData, isActive, getActiveCard, renderHeatmap, init };
})();
