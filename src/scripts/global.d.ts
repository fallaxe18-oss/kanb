/**
 * src/scripts/global.d.ts — ambient declarations for the window.STACK namespace.
 * Every module writes to window.STACK; typing it as one bag stops us from
 * duplicating the surface in a `.d.ts` per file.
 */
export {};

declare global {
  interface STACK {
    // — utils —
    $: <T extends Element = Element>(sel: string, root?: ParentNode) => T | null;
    $$: <T extends Element = Element>(sel: string, root?: ParentNode) => T[];
    el: (tag: string, attrs?: Record<string, unknown>, ...children: unknown[]) => HTMLElement;
    escape: (s?: string) => string;
    fmtDate: (d: number | string | Date) => string;
    fmtRelative: (d: number | string | Date) => string;
    uid: (prefix?: string) => string;
    initials: (name?: string) => string;
    debounce: <F extends (...a: unknown[]) => void>(fn: F, ms?: number) => F;
    on: (node: ParentNode, ev: string, sel: string, fn: (e: Event, target: HTMLElement) => void) => void;
    toast: (msg: string, kind?: 'default' | 'success' | 'accent' | 'error', ms?: number) => void;
    colorFor: (s: string) => string;
    reset?: () => Promise<void>;

    // — store —
    store: {
      get: (key: string) => Promise<unknown>;
      set: (key: string, value: unknown) => Promise<unknown>;
      clear: (key: string) => Promise<void>;
      info: () => { backend: 'indexeddb' | 'localstorage' | 'memory' | 'pending'; lastError: string | null };
    };

    // — state —
    state: {
      load: () => Promise<AppState>;
      get: () => AppState;
      subscribe: (fn: (s: AppState) => void) => () => void;
      persist: () => Promise<void>;
      reset: () => Promise<AppState>;
      addCard: (listId: string, partial?: Partial<Card>) => Card;
      updateCard: (id: string, patch: Partial<Card>) => void;
      deleteCard: (id: string) => void;
      moveCard: (cardId: string, toListId: string, toIndex?: number) => void;
      addList: (title: string) => void;
      renameList: (id: string, title: string) => void;
      updateList: (id: string, patch: Partial<List>) => void;
      deleteList: (id: string) => void;
      addComment: (cardId: string, text: string) => void;
      toggleChecklist: (cardId: string, idx: number) => void;
      addChecklistItem: (cardId: string, text: string) => void;
      deleteChecklistItem: (cardId: string, idx: number) => void;
      reorderChecklist: (cardId: string, fromIdx: number, toIdx: number) => void;
    };

    // — modules —
    theme?: { init?: () => void };
    board: { init: (s: AppState) => void; render: (s: AppState) => void; updateCounts: (s: AppState) => void; renderAvatars: (s: AppState) => void; openInviteModal: () => void };
    cmdk: { init: () => void; open: () => void; close: () => void };
    shortcuts: { init: () => void; vimMode: () => boolean };
    a11y: { init: () => void; setInitialFocus: (panel: HTMLElement, opts?: { initialFocus?: string }) => void; trapFocus: (container: HTMLElement, e: KeyboardEvent) => void; announce: (msg: string, priority?: 'polite' | 'assertive') => void };
    realtime: { init: () => void; broadcast: (msg: unknown) => void; destroy: () => void; getClients: () => number; alive: () => boolean };
    ai: { summarize: (card: Card, state: AppState) => { summary: string; suggestions: string[] } };
    pomo: { start: (cardId: string) => void; stop: () => void; isActive: (cardId: string) => boolean; resume: () => void };
    share: { board: () => string; card: (id: string) => string; copy: (text: string) => void };
    modal: { open: (cardId: string) => void; close: () => void };
    focus: { open: (cardId: string) => void; close: () => void };
    export_: { csv: () => void; json: () => void; importJSON: (file: File) => void };
    swimlanes: { getSwimlanes: (state: AppState) => Array<{ id: string; name: string; color: string; cards: Card[] }>; setMode: (mode: 'none' | 'label' | 'assignee' | 'due') => void; getMode: () => string };
    touch: { init: () => void };
    auth?: {
      init: () => void;
      getCurrentUser: () => { id: string; name: string; initials: string; color: string } | null;
      logout: () => void;
      register: (username: string, password: string, name: string, initials: string, color: string, email: string) => { success: boolean; user?: any; message?: string };
      login: (username: string, password: string) => { success: boolean; user?: any; message?: string };
    };

    // — gamification —
    gamification: {
      load: () => GamState;
      getState: () => GamState;
      getLevelInfo: () => { level: number; name: string; progress: number; xpForNext: number };
      getAchievements: () => AchievementView[];
      onCardCompleted: () => void;
      onChecklistItem: () => void;
      onComment: () => void;
      onPomodoro: () => void;
      onSession: () => void;
      hookState: () => void;
    };

    // — onboarding —
    onboarding: {
      start: () => void;
      end: () => void;
      hasSeen: () => boolean;
    };

    // — stats/dashboard —
    stats: { open: () => void };

    // — sync (offline queue) —
    sync: { enqueue: (op: { method: string; path: string; body?: any }) => void; init: () => void; pending: () => number; process: () => void };

    // — time tracking —
    timetrack: {
      start: (cardId: string) => void;
      stop: (cardId?: string) => void;
      getTotalForCard: (cardId: string) => number;
      formatDuration: (ms: number) => string;
      getWeeklyData: () => { day: string; total: number }[];
      isActive: (cardId: string) => boolean;
      getActiveCard: () => string | null;
      renderHeatmap: () => string;
      init: () => void;
    };

    // — user-defined templates —
    templates: {
      create: (template: { name: string; description: string; icon: string; group: string; preset: any }) => any;
      update: (id: string, patch: any) => boolean;
      remove: (id: string) => boolean;
      getAll: () => any[];
    };
  }

  interface Window { STACK: STACK; __popoverCleanup?: (() => void) | null; }
}

// — Domain types —
export interface Member { id: string; name: string; initials: string; }
export interface Label  { id: string; name: string; color: string; }
export interface List   { id: string; title: string; color: string; wipLimit?: number; }
export interface ChecklistItem { t: string; d: boolean; }
export interface Comment { id: string; who: string; t: number; text: string; reactions?: Record<string, string[]>; edited?: boolean; }
export interface Activity { t: number; who: string; text: string; }
export interface Attachment { id: string; name: string; url: string; type: string; size: number; addedAt: number; }
export type Cover = 'graph' | 'wave' | 'stripes' | 'ocean' | 'sunset' | 'marble' | null;

export interface Card {
  id: string;
  listId: string;
  title: string;
  labels: string[];
  assignees: string[];
  due: number | null;
  cover: Cover;
  checklist: ChecklistItem[];
  description: string;
  comments: Comment[];
  activity: Activity[];
  attachments?: Attachment[];
}

export interface AppState {
  board: { title: string; team: string };
  members: Member[];
  lists: List[];
  labels: Record<string, Label>;
  cards: Card[];
  filters: { text: string; filter: string };
  pomo: { activeCardId: string | null; endsAt: number | null; mode: 'work' | 'break' };
}

export interface GamState {
  xp: number;
  level: number;
  streak: number;
  longestStreak: number;
  lastActiveDate: string;
  cardsCompleted: number;
  checklistsCompleted: number;
  commentsWritten: number;
  pomodorosDone: number;
  achievements: string[];
  totalSessions: number;
}

export interface AchievementView {
  id: string;
  name: string;
  desc: string;
  icon: string;
  unlocked: boolean;
}
