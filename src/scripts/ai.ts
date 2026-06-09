/**
 * ai.ts — small rule-based "AI" for card summaries and suggestions.
 * (A real implementation would call an LLM; this is the deterministic,
 *  transparent stand-in that demonstrates the UX without external API.)
 */
import type { AppState, Card } from './global.ts';

(function () {
  function summarize(card: Card, state: AppState): { summary: string; suggestions: string[] } {
    const parts: string[] = [];
    const last = card.comments?.slice(-1)[0];
    const overdue = !!card.due && card.due < Date.now()
      && (card.checklist?.filter((i) => i.d).length ?? 0) < (card.checklist?.length || 0);

    if (card.title.length > 60) {
      parts.push(`"${card.title.slice(0, 60)}…" is a longer-than-typical task — consider breaking it into 2–3 sub-cards.`);
    } else if (card.title.length < 12) {
      parts.push('Short title — add a verb and a measurable outcome (e.g. "Migrate billing to Stripe v2" not "Stripe").');
    } else {
      parts.push('Title is concise. Clear.');
    }

    if (overdue) parts.push('Heads up: this card is past its due date.');
    if (card.labels?.includes('lbl_blocked')) parts.push('Marked Blocked — surface the dependency in standup.');
    if ((card.checklist?.length || 0) > 6) {
      parts.push(`${card.checklist.length}-item checklist — consider grouping by phase.`);
    }
    if (last) {
      const u = state.members.find((m) => m.id === last.who);
      if (u) {
        const snippet = last.text.length > 60 ? last.text.slice(0, 60) + '…' : last.text;
        parts.push(`Last comment by ${u.name}: "${snippet}"`);
      }
    } else {
      parts.push('No discussion yet — kick off a thread to clarify scope.');
    }

    const suggestions: string[] = [];
    if (!card.due) suggestions.push('Set a due date');
    if (!card.assignees?.length) suggestions.push('Assign an owner');
    if ((card.checklist?.length || 0) === 0) suggestions.push('Add a 3-step checklist');
    if (!card.description) suggestions.push('Write a 2-sentence description');
    if (!card.labels?.length) suggestions.push('Add a label');

    return { summary: parts.join(' '), suggestions: suggestions.slice(0, 3) };
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { ai: { summarize } });
})();
