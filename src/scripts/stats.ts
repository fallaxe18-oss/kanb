(function () {
  function openStatsPanel() {
    const existing = document.querySelector('[data-stats-panel]');
    if (existing) { existing.remove(); return; }

    const state = window.STACK.state.get();
    const gam = window.STACK.gamification.getState();
    const levelInfo = window.STACK.gamification.getLevelInfo();
    const achievements = window.STACK.gamification.getAchievements();

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekAgoStr = weekAgo.toISOString().slice(0, 10);

    const totalCards = state.cards.length;
    const completedCards = state.cards.filter(c => c.checklist?.length > 0 && c.checklist.every(i => i.d)).length;
    const completionRate = totalCards > 0 ? Math.round(completedCards / totalCards * 100) : 0;
    const overdueCards = state.cards.filter(c => c.due && c.due < Date.now() && !(c.checklist?.length > 0 && c.checklist.every(i => i.d))).length;

    const dueThisWeek = state.cards.filter(c => c.due && c.due > Date.now() && c.due < Date.now() + 7 * 86400000).length;

    const labelsDist: Record<string, number> = {};
    state.cards.forEach(c => c.labels?.forEach(lid => { labelsDist[lid] = (labelsDist[lid] || 0) + 1; }));

    const wrap = document.createElement('div');
    wrap.setAttribute('data-stats-panel', '1');
    wrap.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:400px;max-width:100vw;background:var(--color-canvas,#fff);border-left:1px solid var(--color-hairline,#e8e8e8);z-index:100;display:flex;flex-direction:column;box-shadow:-8px 0 32px rgba(0,0,0,0.12);animation:panel-slide 320ms cubic-bezier(0.22,1,0.36,1);overflow:hidden;font-family:system-ui,sans-serif';

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--color-hairline,#e8e8e8);flex-shrink:0';
    head.innerHTML = '<h3 style="font-size:0.9375rem;font-weight:600;margin:0;display:flex;align-items:center;gap:8px">📊 Dashboard & Stats</h3>';
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    closeBtn.style.cssText = 'width:28px;height:28px;border-radius:6px;border:1px solid var(--color-hairline);background:transparent;color:var(--color-body);cursor:pointer;display:grid;place-items:center';
    closeBtn.addEventListener('click', () => wrap.remove());
    head.append(closeBtn);
    wrap.append(head);

    const body = document.createElement('div');
    body.style.cssText = 'flex:1;overflow-y:auto;padding:16px';
    wrap.append(body);

    const addSection = (title: string) => {
      const sec = document.createElement('div');
      sec.style.cssText = 'margin-bottom:20px';
      const h = document.createElement('h4');
      h.textContent = title;
      h.style.cssText = 'font-size:0.6875rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--color-mute,#999);margin:0 0 10px;font-weight:600';
      sec.append(h);
      body.append(sec);
      return sec;
    };

    const addRow = (parent: HTMLElement, label: string, value: string, accent = false) => {
      const r = document.createElement('div');
      r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px 0;font-size:0.8125rem';
      const l = document.createElement('span');
      l.textContent = label;
      l.style.cssText = 'color:var(--color-body,#555)';
      const v = document.createElement('span');
      v.textContent = value;
      v.style.cssText = `font-weight:600;font-family:var(--font-mono,monospace);${accent ? 'color:var(--color-link,#0070f3)' : 'color:var(--color-ink,#111)'}`;
      r.append(l, v);
      parent.append(r);
    };

    const addBadge = (label: string, color: string) => {
      const b = document.createElement('span');
      b.textContent = label;
      b.style.cssText = `display:inline-block;padding:2px 8px;border-radius:4px;font-size:0.6875rem;font-weight:500;background:${color}20;color:${color};margin:2px`;
      return b;
    };

    // Level & XP Card
    const lvlSec = addSection('🏅 Your Progress');
    const lvlCard = document.createElement('div');
    lvlCard.style.cssText = 'background:linear-gradient(135deg,var(--color-canvas-soft,#f5f5f5),var(--color-canvas,#fff));border:1px solid var(--color-hairline,#e8e8e8);border-radius:12px;padding:16px;margin-bottom:12px';

    const lvlRow = document.createElement('div');
    lvlRow.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:10px';
    const lvlNum = document.createElement('div');
    lvlNum.textContent = String(levelInfo.level);
    lvlNum.style.cssText = 'width:40px;height:40px;border-radius:50%;background:var(--color-link,#0070f3);color:#fff;display:grid;place-items:center;font-size:1.125rem;font-weight:700;flex-shrink:0';
    const lvlInfo = document.createElement('div');
    lvlInfo.style.cssText = 'flex:1';
    const lvlName = document.createElement('div');
    lvlName.textContent = levelInfo.name;
    lvlName.style.cssText = 'font-weight:600;font-size:0.9375rem;color:var(--color-ink,#111)';
    const lvlXP = document.createElement('div');
    lvlXP.textContent = `${gam.xp} XP`;
    lvlXP.style.cssText = 'font-size:0.75rem;color:var(--color-mute,#999)';
    lvlInfo.append(lvlName, lvlXP);
    lvlRow.append(lvlNum, lvlInfo);
    lvlCard.append(lvlRow);

    if (levelInfo.xpForNext > 0) {
      const barWrap = document.createElement('div');
      barWrap.style.cssText = 'height:4px;background:var(--color-hairline-strong,#ddd);border-radius:2px;overflow:hidden';
      const bar = document.createElement('div');
      bar.style.cssText = `height:100%;width:${Math.round(levelInfo.progress * 100)}%;background:var(--color-link,#0070f3);border-radius:2px;transition:width 400ms ease`;
      barWrap.append(bar);
      lvlCard.append(barWrap);
      const nextLabel = document.createElement('div');
      nextLabel.textContent = `${levelInfo.xpForNext} XP to next level`;
      nextLabel.style.cssText = 'font-size:0.6875rem;color:var(--color-mute,#999);margin-top:4px;text-align:right';
      lvlCard.append(nextLabel);
    }
    lvlSec.append(lvlCard);

    // Streak
    const streakCard = document.createElement('div');
    streakCard.style.cssText = 'background:linear-gradient(135deg,color-mix(in oklab,var(--color-vermillion-2,#f60) 10%,transparent),transparent);border:1px solid var(--color-hairline,#e8e8e8);border-radius:12px;padding:16px;display:flex;align-items:center;gap:14px';
    const streakIcon = document.createElement('div');
    streakIcon.textContent = gam.streak > 0 ? '🔥' : '❄️';
    streakIcon.style.cssText = 'font-size:1.75rem';
    const streakInfo = document.createElement('div');
    const streakDays = document.createElement('div');
    streakDays.textContent = `${gam.streak} day streak`;
    streakDays.style.cssText = 'font-weight:600;font-size:0.9375rem;color:var(--color-ink,#111)';
    const streakLong = document.createElement('div');
    streakLong.textContent = `Best: ${gam.longestStreak} days`;
    streakLong.style.cssText = 'font-size:0.75rem;color:var(--color-mute,#999)';
    streakInfo.append(streakDays, streakLong);
    streakCard.append(streakIcon, streakInfo);
    lvlSec.append(streakCard);

    // Board Stats
    const boardSec = addSection('📋 Board Overview');
    addRow(boardSec, 'Total cards', String(totalCards));
    addRow(boardSec, 'Completed', `${completedCards} (${completionRate}%)`, true);
    addRow(boardSec, 'Overdue', String(overdueCards), overdueCards > 0);
    addRow(boardSec, 'Due this week', String(dueThisWeek), dueThisWeek > 0);
    addRow(boardSec, 'Lists', String(state.lists.length));
    addRow(boardSec, 'Members', String(state.members.length));

    // Labels Distribution
    if (Object.keys(labelsDist).length > 0) {
      const labelSec = addSection('🏷️ Categories Distribution');
      const labelWrap = document.createElement('div');
      labelWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px';
      Object.entries(labelsDist).forEach(([lid, count]) => {
        const l = state.labels[lid];
        if (l) {
          const chip = document.createElement('span');
          chip.style.cssText = `display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:6px;font-size:0.75rem;background:${l.color}20;color:${l.color};font-weight:500`;
          const dot = document.createElement('span');
          dot.style.cssText = `width:6px;height:6px;border-radius:50%;background:${l.color};flex-shrink:0`;
          chip.append(dot, `${l.name} (${count})`);
          labelWrap.append(chip);
        }
      });
      labelSec.append(labelWrap);
    }

    // Achievements
    const achSec = addSection('🏅 Achievements');
    const achGrid = document.createElement('div');
    achGrid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px';
    const unlocked = achievements.filter(a => a.unlocked);
    const locked = achievements.filter(a => !a.unlocked);
    [...unlocked, ...locked].forEach(a => {
      const card = document.createElement('div');
      card.style.cssText = `display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--color-hairline,#e8e8e8);${a.unlocked ? '' : 'opacity:0.45'}`;
      const icon = document.createElement('span');
      icon.textContent = a.unlocked ? a.icon : '🔒';
      icon.style.cssText = 'font-size:1.125rem;flex-shrink:0';
      const info = document.createElement('div');
      const nm = document.createElement('div');
      nm.textContent = a.name;
      nm.style.cssText = `font-size:0.75rem;font-weight:500;${a.unlocked ? 'color:var(--color-ink,#111)' : 'color:var(--color-mute,#999)'}`;
      const ds = document.createElement('div');
      ds.textContent = a.unlocked ? a.desc : '???';
      ds.style.cssText = 'font-size:0.625rem;color:var(--color-mute,#999)';
      info.append(nm, ds);
      card.append(icon, info);
      achGrid.append(card);
    });
    achSec.append(achGrid);

    // Time Tracking Heatmap
    if (window.STACK.timetrack) {
      const ttSec = addSection('⏱ Time Tracking (This Week)');
      const heatmap = window.STACK.timetrack.renderHeatmap();
      const heatRow = document.createElement('div');
      heatRow.style.cssText = 'display:flex;gap:4px;justify-content:center;margin:12px 0;flex-wrap:wrap';
      const week = window.STACK.timetrack.getWeeklyData();
      const max = Math.max(...week.map(d => d.total), 1);
      week.forEach(d => {
        const pct = Math.round((d.total / max) * 100);
        const label = d.total > 0 ? window.STACK.timetrack.formatDuration(d.total) : '0m';
        const cell = document.createElement('div');
        cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;min-width:40px';
        const bar = document.createElement('div');
        bar.style.cssText = `width:100%;height:60px;background:var(--color-hairline-soft,#eee);border-radius:6px;position:relative;overflow:hidden`;
        const fill = document.createElement('div');
        fill.style.cssText = `position:absolute;bottom:0;left:0;right:0;height:${pct}%;background:linear-gradient(0deg,var(--color-link,#0070f3),color-mix(in oklab,var(--color-link,#0070f3) 60%,transparent));border-radius:6px;transition:height 400ms ease`;
        bar.append(fill);
        const dayLabel = document.createElement('span');
        dayLabel.textContent = d.day.slice(5);
        dayLabel.style.cssText = 'font-size:0.625rem;color:var(--color-mute,#999)';
        const timeLabel = document.createElement('span');
        timeLabel.textContent = label;
        timeLabel.style.cssText = 'font-size:0.5625rem;color:var(--color-mute,#999);font-variant-numeric:tabular-nums';
        cell.append(bar, dayLabel, timeLabel);
        heatRow.append(cell);
      });
      ttSec.append(heatRow);
    }

    document.body.append(wrap);
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, {
    stats: { open: openStatsPanel }
  });
})();
