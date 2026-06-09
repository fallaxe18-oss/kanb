/**
 * swimlanes.ts — Group cards into swimlanes by label, assignee, or due status.
 */
import type { AppState, Card, List } from './global.ts';

(function () {
  let swimlaneMode: 'none' | 'label' | 'assignee' | 'due' = 'none';
  const swimlaneColors: Record<string, string> = {};

  function getSwimlanes(state: AppState): Array<{ id: string; name: string; color: string; cards: Card[] }> {
    if (swimlaneMode === 'none') return [];

    const lanes: Record<string, Card[]> = {};

    state.cards.forEach((card) => {
      let key = 'unassigned';

      if (swimlaneMode === 'label') {
        const firstLabel = card.labels[0];
        if (firstLabel) {
          const label = state.labels[firstLabel];
          key = label?.name || firstLabel;
          swimlaneColors[key] = label?.color || '#888';
        }
      } else if (swimlaneMode === 'assignee') {
        const firstAssignee = card.assignees[0];
        if (firstAssignee) {
          const member = state.members.find((m) => m.id === firstAssignee);
          key = member?.name || firstAssignee;
          swimlaneColors[key] = '#0070f3';
        }
      } else if (swimlaneMode === 'due') {
        if (card.due) {
          const now = Date.now();
          const day = 86_400_000;
          if (card.due < now) {
            key = 'Overdue';
            swimlaneColors[key] = '#ee0000';
          } else if (card.due < now + 7 * day) {
            key = 'Due this week';
            swimlaneColors[key] = '#f5a623';
          } else if (card.due < now + 30 * day) {
            key = 'Due this month';
            swimlaneColors[key] = '#0070f3';
          } else {
            key = 'Later';
            swimlaneColors[key] = '#888';
          }
        } else {
          key = 'No due date';
          swimlaneColors[key] = '#888';
        }
      }

      if (!lanes[key]) lanes[key] = [];
      lanes[key].push(card);
    });

    return Object.entries(lanes).map(([id, cards]) => ({
      id,
      name: id,
      color: swimlaneColors[id] || '#888',
      cards,
    }));
  }

  function setMode(mode: 'none' | 'label' | 'assignee' | 'due'): void {
    swimlaneMode = mode;
    window.STACK.board.render(window.STACK.state.get());
    if (mode === 'none') {
      window.STACK.toast('Swimlanes off', 'default');
    } else {
      window.STACK.toast(`Swimlanes by ${mode}`, 'accent');
    }
  }

  function getMode(): string {
    return swimlaneMode;
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { swimlanes: { getSwimlanes, setMode, getMode } });
})();
