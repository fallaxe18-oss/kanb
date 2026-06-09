// test-bug.mjs — focused test for the two reported failures.
import jsdomPkg from 'jsdom';
const { JSDOM } = jsdomPkg;

const ROOT = 'http://localhost:9876';
const html = await fetch(`${ROOT}/app/`).then((r) => r.text());
const scriptRegex = /\/(stack|kbf)\/([A-Za-z0-9_.-]+\.js)/g;
const matches = [...html.matchAll(scriptRegex)];
if (matches.length === 0) throw new Error('Could not find bundle filenames in app HTML');

const dom = new JSDOM(await (await fetch(`${ROOT}/app/`)).text(), {
  url: ROOT + '/app/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
dom.window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
dom.window.BroadcastChannel = class { constructor() {} postMessage() {} close() {} };
dom.window.IntersectionObserver = class { observe() {} };

// Seed localStorage for the API-backed auth system
dom.window.localStorage.setItem('stack.api_token', 'mock-token');
dom.window.localStorage.setItem('stack.current_board_id', 'b1');
dom.window.localStorage.setItem('stack.current_user', JSON.stringify({
  id: 'u4', username: 'you', password: 'password', name: 'You', initials: 'YO', color: '#6c5ce7'
}));

// Mock fetch in jsdom
dom.window.fetch = async (url, options) => {
  const path = String(url).replace(/https?:\/\/[^\/]+/, '');
  if (path.includes('/api/auth/me')) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'u4', username: 'you', name: 'You', initials: 'YO', color: '#6c5ce7', email: 'you@kanban.app' },
        boards: [{ id: 'b1', title: 'Getting Started', team: 'Personal' }]
      })
    };
  }
  if (path.includes('/api/boards/')) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        board: { title: 'Getting Started', team: 'Personal' },
        members: [{ id: 'u4', name: 'You', initials: 'YO' }],
        lists: [
          { id: 'l1', title: 'To Do', color: '#97866c', wip_limit: 0 },
          { id: 'l2', title: 'Done', color: '#4a6932', wip_limit: 0 }
        ],
        labels: [
          { id: 'lbl_urgent', name: 'Urgent', color: '#e00' },
          { id: 'lbl_blocked', name: 'Blocked', color: '#888' },
          { id: 'lbl_content', name: 'Content', color: '#0070f3' },
          { id: 'lbl_design', name: 'Design', color: '#7928ca' }
        ],
        cards: [
          { id: 'c1', list_id: 'l1', title: 'Welcome to your board', description: '', due: null, cover: null, checklist: [], assignees: [], comments: [], activity: [] },
          { id: 'c2', list_id: 'l2', title: 'Setup complete', description: '', due: null, cover: null, checklist: [], assignees: [], comments: [], activity: [] }
        ]
      })
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, card: { id: 'new-card-id' } })
  };
};

for (const match of matches) {
  const url = `${ROOT}/${match[1]}/${match[2]}`;
  const bundleRes = await fetch(url);
  const bundleSrc = await bundleRes.text();
  const stripped = bundleSrc
    .replace(/^import\s+["'][^"']*\.css["'];?$/gm, '')
    .replace(/^import\s+["'][^"']*\.ts["'];?$/gm, '')
    .replace(/^export\s*\{[^}]*\};?$/gm, '');
  dom.window.eval(stripped);
}
await new Promise((r) => setTimeout(r, 1200));

const win = dom.window;
const doc = win.document;
const STACK = win.STACK;

console.log('=== Targeted bug verification ===\n');

// — Test 1: lane__add button dimensions —
console.log('1. Add-card button size');
const addBtns = doc.querySelectorAll('.lane__add');
addBtns.forEach((b, i) => {
  const r = b.getBoundingClientRect();
  const lane = b.closest('.lane');
  const laneR = lane?.getBoundingClientRect();
  console.log(`  button #${i}: ${r.width.toFixed(0)}×${r.height.toFixed(0)}px (lane is ${laneR?.width.toFixed(0)}px wide)`);
  if (r.width > 200) {
    console.log(`  ✗ FAIL: button takes ${r.width.toFixed(0)}px (should be small)`);
  } else {
    console.log(`  ✓ OK`);
  }
});

// — Test 2: click add button, see if menu opens, click an item, see if state changes —
console.log('\n2. Open add menu and click "Blank card"');
const firstAdd = addBtns[0];
firstAdd.click();
await new Promise((r) => setTimeout(r, 100));
const menu = doc.querySelector('.add-modal');
console.log(`  add-modal present: ${!!menu}`);
if (menu) {
  const items = menu.querySelectorAll('.add-modal__card');
  console.log(`  items: ${items.length}`);
  console.log(`  items[0]: ${items[0]?.textContent?.trim()}`);
  console.log(`  items[0].onclick: ${typeof items[0]?.onclick}`);
  console.log(`  items[0] has addEventListener: ${!!items[0]?.addEventListener}`);
  const before = STACK.state.get().cards.length;
  console.log(`  cards before: ${before}`);
  // Try to click the first item
  try {
    items[0].click();
    await new Promise((r) => setTimeout(r, 200));
  } catch (e) {
    console.log(`  click error: ${e.message}`);
  }

  // Did an inline form open? (the "Blank card" action just opens a form)
  const form = doc.querySelector('.card-edit');
  console.log(`  inline form opened: ${!!form}`);
  if (form) {
    // Type into the textarea and submit
    const ta = form.querySelector('textarea');
    ta.value = 'TEST CARD';
    const addBtn = form.querySelector('.btn--primary');
    addBtn.click();
    await new Promise((r) => setTimeout(r, 200));
  }
  const after = STACK.state.get().cards.length;
  console.log(`  cards after: ${after}`);
  if (after > before) {
    console.log(`  ✓ OK: card was added`);
  } else {
    console.log(`  ✗ FAIL: card was NOT added`);
  }
}

dom.window.close();
