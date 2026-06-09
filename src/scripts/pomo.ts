/**
 * pomo.ts — Pomodoro timer with per-card tracking, integrated with state.
 *
 * Bug fix vs. the original:
 *   - `isActive()` used to mutate a classList. It now correctly only
 *     reports boolean state. The visual badge attachment is a render
 *     concern handled by board.renderCard().
 */
import type { AppState } from './global.ts';

(function () {
  const WORK = 25 * 60;        // seconds
  const BREAK = 5 * 60;
  let timer: ReturnType<typeof setInterval> | null = null;
  let state: AppState | null = null;
  let endedAt = 0;

  function isActive(cardId: string): boolean {
    return state?.pomo.activeCardId === cardId && Date.now() < endedAt;
  }

  function updateUI(): void {
    const el = document.getElementById('pomo-timer');
    const clock = document.getElementById('pomo-clock');
    const modeEl = document.getElementById('pomo-mode');
    if (!el || !clock || !modeEl || !state) return;
    const left = Math.max(0, Math.ceil((endedAt - Date.now()) / 1000));
    const m = String(Math.floor(left / 60)).padStart(2, '0');
    const s = String(left % 60).padStart(2, '0');
    clock.textContent = `${m}:${s}`;
    modeEl.textContent = state.pomo.mode === 'work' ? 'Focus' : 'Break';
    el.style.display = 'flex';
    if (left <= 0) el.style.display = 'none';
  }

  function start(cardId: string): void {
    const s = window.STACK.state.get();
    state = s;
    s.pomo.activeCardId = cardId;
    s.pomo.mode = 'work';
    endedAt = Date.now() + WORK * 1000;
    persist();
    tick();
    updateUI();
    window.STACK.toast('🍅 Pomodoro started — 25 min of focus', 'accent');
  }

  function stop(): void {
    if (timer) { clearInterval(timer); timer = null; }
    const el = document.getElementById('pomo-timer');
    if (el) el.style.display = 'none';
    if (state) {
      state.pomo.activeCardId = null;
      state.pomo.endsAt = null;
      void window.STACK.state.persist();
    }
  }

  function persist(): void {
    if (state) {
      state.pomo.endsAt = endedAt;
      void window.STACK.state.persist();
    }
  }

  function tick(): void {
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      if (!state) return;
      updateUI();
      const left = endedAt - Date.now();
      if (left <= 0) {
        if (state.pomo.mode === 'work') {
          window.STACK.toast('☕ Break time — stand up, look at something 20 feet away', 'success');
          state.pomo.mode = 'break';
          endedAt = Date.now() + BREAK * 1000;
          persist();
          updateUI();
        } else {
          window.STACK.toast('🍅 Back to work!', 'accent');
          state.pomo.mode = 'work';
          endedAt = Date.now() + WORK * 1000;
          persist();
          updateUI();
        }
      }
    }, 1000);
  }

  // Auto-resume from saved endsAt (page reload while a pomo is running)
  function resume(): void {
    const s = window.STACK.state.get();
    if (s.pomo?.endsAt && s.pomo.endsAt > Date.now()) {
      state = s;
      endedAt = s.pomo.endsAt;
      tick();
      updateUI();
    }
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { pomo: { start, stop, isActive, resume } });
})();
