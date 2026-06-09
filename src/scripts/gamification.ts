(function () {
  const STORAGE_KEY = 'stack.gamification';

  interface AchievementDef {
    id: string;
    name: string;
    desc: string;
    icon: string;
    check: (data: GamState) => boolean;
  }

  interface GamState {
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

  const LEVELS = [
    { level: 1, name: 'Starter', xpNeeded: 0 },
    { level: 2, name: 'Apprentice', xpNeeded: 100 },
    { level: 3, name: 'Builder', xpNeeded: 300 },
    { level: 4, name: 'Strategist', xpNeeded: 600 },
    { level: 5, name: 'Master', xpNeeded: 1000 },
    { level: 6, name: 'Legend', xpNeeded: 2000 },
    { level: 7, name: 'Grandmaster', xpNeeded: 3500 },
    { level: 8, name: 'Titan', xpNeeded: 5000 },
  ];

  function getLevel(xp: number): { level: number; name: string; progress: number; xpForNext: number } {
    for (let i = LEVELS.length - 1; i >= 0; i--) {
      if (xp >= LEVELS[i].xpNeeded) {
        const current = LEVELS[i];
        const next = LEVELS[i + 1];
        if (!next) return { level: current.level, name: current.name, progress: 1, xpForNext: 0 };
        const xpInLevel = xp - current.xpNeeded;
        const xpRange = next.xpNeeded - current.xpNeeded;
        return { level: current.level, name: current.name, progress: xpInLevel / xpRange, xpForNext: next.xpNeeded - xp };
      }
    }
    return { level: 1, name: 'Starter', progress: 0, xpForNext: 100 };
  }

  const ACHIEVEMENTS: AchievementDef[] = [
    { id: 'first_card', name: 'First Step', desc: 'Complete your first card', icon: '🎯', check: (d) => d.cardsCompleted >= 1 },
    { id: 'ten_cards', name: 'Getting Things Done', desc: 'Complete 10 cards', icon: '📋', check: (d) => d.cardsCompleted >= 10 },
    { id: 'fifty_cards', name: 'Power User', desc: 'Complete 50 cards', icon: '⚡', check: (d) => d.cardsCompleted >= 50 },
    { id: 'hundred_cards', name: 'Centurion', desc: 'Complete 100 cards', icon: '💯', check: (d) => d.cardsCompleted >= 100 },
    { id: 'streak_3', name: 'Getting Consistent', desc: 'Maintain a 3-day streak', icon: '🔥', check: (d) => d.streak >= 3 },
    { id: 'streak_7', name: 'Week Warrior', desc: 'Maintain a 7-day streak', icon: '🔥', check: (d) => d.streak >= 7 },
    { id: 'streak_30', name: 'Unstoppable', desc: 'Maintain a 30-day streak', icon: '💪', check: (d) => d.streak >= 30 },
    { id: 'first_pomo', name: 'Deep Focus', desc: 'Complete your first Pomodoro session', icon: '🍅', check: (d) => d.pomodorosDone >= 1 },
    { id: 'ten_pomo', name: 'Time Wizard', desc: 'Complete 10 Pomodoro sessions', icon: '⏰', check: (d) => d.pomodorosDone >= 10 },
    { id: 'first_comment', name: 'Collaborator', desc: 'Write your first comment', icon: '💬', check: (d) => d.commentsWritten >= 1 },
    { id: 'level_5', name: 'Master Strategist', desc: 'Reach level 5 (Master)', icon: '👑', check: (d) => d.level >= 5 },
    { id: 'level_8', name: 'Titan Among Mortals', desc: 'Reach level 8 (Titan)', icon: '🏆', check: (d) => d.level >= 8 },
    { id: 'checklist_50', name: 'List Master', desc: 'Complete 50 checklist items', icon: '✅', check: (d) => d.checklistsCompleted >= 50 },
    { id: 'level_3', name: 'Builder', desc: 'Reach level 3', icon: '🔨', check: (d) => d.level >= 3 },
  ];

  let gamState: GamState;

  function load(): GamState {
    const today = new Date().toISOString().slice(0, 10);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GamState;
        // Check streak
        if (parsed.lastActiveDate) {
          const last = parsed.lastActiveDate;
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const yesterdayStr = yesterday.toISOString().slice(0, 10);
          if (last === today) {
            // Already active today, keep streak
          } else if (last === yesterdayStr) {
            parsed.streak++;
            if (parsed.streak > parsed.longestStreak) parsed.longestStreak = parsed.streak;
          } else if (last !== today) {
            parsed.streak = 0;
          }
        }
        parsed.lastActiveDate = today;
        gamState = parsed;
        save();
        updateAchievements();
        return gamState;
      }
    } catch {}
    // Fresh start
    gamState = { xp: 0, level: 1, streak: 1, longestStreak: 1, lastActiveDate: today, cardsCompleted: 0, checklistsCompleted: 0, commentsWritten: 0, pomodorosDone: 0, achievements: [], totalSessions: 0 };
    save();
    return gamState;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(gamState)); } catch {}
  }

  function addXP(amount: number, reason: string) {
    gamState.xp += amount;
    const oldLevel = gamState.level;
    const lvl = getLevel(gamState.xp);
    gamState.level = lvl.level;
    if (lvl.level > oldLevel) {
      const lvlDef = LEVELS.find(l => l.level === lvl.level);
      window.STACK.toast(`🎉 Level Up! You are now ${lvlDef?.name || 'Level ' + lvl.level}!`, 'success', 4000);
    }
    save();
    updateAchievements();
  }

  function updateAchievements() {
    const newAchievements: string[] = [];
    ACHIEVEMENTS.forEach(a => {
      if (!gamState.achievements.includes(a.id) && a.check(gamState)) {
        gamState.achievements.push(a.id);
        newAchievements.push(a.id);
      }
    });
    save();
    newAchievements.forEach(id => {
      const a = ACHIEVEMENTS.find(x => x.id === id);
      if (a) window.STACK.toast(`🏅 Achievement Unlocked: ${a.icon} ${a.name}!`, 'success', 5000);
    });
  }

  function getState(): GamState { return gamState; }
  function getLevelInfo() { return getLevel(gamState.xp); }
  function getAchievements() { return ACHIEVEMENTS.map(a => ({ ...a, unlocked: gamState.achievements.includes(a.id) })); }

  // These are called by other modules
  function onCardCompleted() { gamState.cardsCompleted++; addXP(25, 'Card completed'); save(); }
  function onChecklistItem() { gamState.checklistsCompleted++; addXP(5, 'Checklist done'); save(); }
  function onComment() { gamState.commentsWritten++; addXP(3, 'Comment added'); save(); }
  function onPomodoro() { gamState.pomodorosDone++; addXP(15, 'Pomodoro done'); save(); }
  function onSession() { gamState.totalSessions++; addXP(1, 'App session'); save(); }

  // Hook into board state changes to track card completion
  function hookState() {
    const origToggle = window.STACK.state.toggleChecklist;
    window.STACK.state.toggleChecklist = function (cardId: string, idx: number) {
      origToggle(cardId, idx);
      // Check if the checklist item was just checked (not unchecked)
      const state = window.STACK.state.get();
      const card = state.cards.find(c => c.id === cardId);
      if (card && card.checklist[idx]?.d) {
        onChecklistItem();
      }
    };

    const origDelete = window.STACK.state.deleteCard;
    window.STACK.state.deleteCard = function (id: string) {
      const state = window.STACK.state.get();
      const card = state.cards.find(c => c.id === id);
      if (card && card.checklist?.length > 0 && card.checklist.every(i => i.d)) {
        onCardCompleted();
      }
      origDelete(id);
    };
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    gamification: {
      load,
      getState,
      getLevelInfo,
      getAchievements,
      onCardCompleted,
      onChecklistItem,
      onComment,
      onPomodoro,
      onSession,
      hookState,
    }
  });
})();
