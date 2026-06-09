/**
 * export.ts — Export board data as CSV or JSON.
 */
import type { AppState, Card } from './global.ts';

(function () {
  function toCSV(state: AppState): string {
    const headers = ['Title', 'List', 'Labels', 'Assignees', 'Due', 'Description', 'Checklist', 'Status'];
    const rows: string[][] = [];

    state.cards.forEach((card) => {
      const list = state.lists.find((l) => l.id === card.listId);
      const labels = card.labels.map((lid) => state.labels[lid]?.name || lid).join(', ');
      const assignees = card.assignees.map((uid) => {
        const m = state.members.find((u) => u.id === uid);
        return m?.name || uid;
      }).join(', ');
      const due = card.due ? new Date(card.due).toISOString().slice(0, 10) : '';
      const checklist = card.checklist?.map((i) => `${i.d ? '✓' : '○'} ${i.t}`).join('; ') || '';
      const status = list?.title || '';

      rows.push([card.title, status, labels, assignees, due, card.description || '', checklist]);
    });

    const escape = (s: string) => `"${s.replace(/"/g, '""')}"`;
    return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  }

  function toJSON(state: AppState): string {
    return JSON.stringify({
      board: state.board,
      exportedAt: new Date().toISOString(),
      lists: state.lists,
      cards: state.cards.map((c) => ({
        ...c,
        labels: c.labels.map((lid) => state.labels[lid]?.name || lid),
        assignees: c.assignees.map((uid) => {
          const m = state.members.find((u) => u.id === uid);
          return m?.name || uid;
        }),
      })),
    }, null, 2);
  }

  function download(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportCSV(): void {
    const state = window.STACK.state.get();
    const csv = toCSV(state);
    const name = state.board.title.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    download(csv, `${name}-export.csv`, 'text/csv;charset=utf-8');
    window.STACK.toast('CSV exported — check your downloads', 'success');
  }

  function exportJSON(): void {
    const state = window.STACK.state.get();
    const json = toJSON(state);
    const name = state.board.title.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    download(json, `${name}-export.json`, 'application/json');
    window.STACK.toast('JSON exported — check your downloads', 'success');
  }

  function importJSON(file: File): void {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result as string);
        if (data.lists && data.cards) {
          const state = window.STACK.state.get();
          state.lists = data.lists;
          state.cards = data.cards;
          state.board = data.board || state.board;
          await window.STACK.state.persist();
          window.STACK.toast(`Imported ${data.cards.length} cards from ${file.name}`, 'success');
        } else {
          window.STACK.toast('Invalid file format — expected lists and cards', 'error');
        }
      } catch {
        window.STACK.toast('Failed to parse import file', 'error');
      }
    };
    reader.readAsText(file);
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { export_: { csv: exportCSV, json: exportJSON, importJSON } });
})();
