/**
 * admin.ts — workspace settings panel.
 * Manage members, roles, invites, boards, share links, and workspace settings.
 */
import * as wsApi from './api/workspaces';
import * as boardApi from './api/boards';


(function () {
  const { el } = window.STACK;

  let panel: HTMLElement | null = null;
  let workspaceId: string = '';
  let currentRole: string = '';
  let currentBoardId: string = '';

  async function open() {
    if (panel) return;
    try {
      const workspaces = await wsApi.listWorkspaces();
      if (!workspaces.workspaces.length) return;
      const ws = workspaces.workspaces[0];
      workspaceId = ws.id;
      currentRole = ws.role || 'member';
      currentBoardId = (() => { try { return localStorage.getItem('stack.current_board_id') || ''; } catch { return ''; } })();
      render(ws);
    } catch (e: any) {
      window.STACK.toast('Failed to load workspace: ' + e.message, 'error');
    }
  }

  function close() {
    if (panel) { panel.remove(); panel = null; }
  }

  async function renderShareLinks(pane: HTMLElement) {
    if (!currentBoardId) return;
    try {
      const data = await boardApi.listShareTokens(currentBoardId);
      const section = el('div', { class: 'admin-section' });
      const titleRow = el('div', { class: 'admin-section-title-row' });
      titleRow.innerHTML = `<div class="admin-section-title">Share Links (${data.tokens.length})</div>`;
      const genBtn = el('button', { class: 'btn btn--sm btn--primary', type: 'button' }, '+ New Link');
      genBtn.addEventListener('click', async () => {
        try {
          const linkData = await boardApi.generateShareToken(currentBoardId);
          const link = `${window.location.origin}/app?join=${encodeURIComponent(linkData.token)}`;
          try { await navigator.clipboard.writeText(link); } catch {}
          window.STACK.toast('New invite link created and copied!', 'success');
          renderShareLinks(pane);
        } catch (e: any) {
          window.STACK.toast('Failed to generate link: ' + e.message, 'error');
        }
      });
      titleRow.append(genBtn);
      section.append(titleRow);

      if (data.tokens.length === 0) {
        section.append(el('p', { style: 'font-size:0.8125rem;color:var(--color-mute);padding:8px 12px' }, 'No active share links. Create one to invite people.'));
      } else {
        const list = el('div', { class: 'admin-members-list' });
        for (const t of data.tokens) {
          const row = el('div', { class: 'admin-member-row', style: 'flex-wrap:wrap' });
          const linkUrl = `${window.location.origin}/app?join=${encodeURIComponent(t.token)}`;
          const linkEl = el('a', { href: linkUrl, target: '_blank', style: 'flex:1;font-size:0.75rem;color:var(--color-link);overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, linkUrl);
          const meta = el('span', { style: 'font-size:0.6875rem;color:var(--color-mute);width:100%' }, `Created by ${esc(t.created_by_name)}`);
          const revokeBtn = el('button', { class: 'btn btn--sm btn--ghost', type: 'button', style: 'color:var(--color-error);flex-shrink:0' }, 'Revoke');
          revokeBtn.addEventListener('click', async () => {
            if (!confirm('Revoke this invite link? It will stop working immediately.')) return;
            try {
              await boardApi.revokeShareToken(currentBoardId);
              window.STACK.toast('Invite link revoked', 'success');
              renderShareLinks(pane);
            } catch (e: any) { window.STACK.toast(e.message, 'error'); }
          });
          row.append(linkEl, revokeBtn, meta);
          list.append(row);
        }
        section.append(list);
      }
      pane.append(section);
    } catch (e: any) {
      if (!String(e.message).includes('not found')) {
        console.warn('[admin] share tokens not available:', e.message);
      }
    }
  }

  async function render(ws: any) {
    const data = await wsApi.getWorkspace(workspaceId);
    panel = el('div', { class: 'admin-overlay' });
    const backdrop = el('div', { class: 'admin-backdrop' });
    backdrop.addEventListener('click', close);
    const pane = el('div', { class: 'admin-panel' });
    pane.addEventListener('click', (e) => e.stopPropagation());
    const canManage = currentRole === 'owner' || currentRole === 'admin';

    const head = el('div', { class: 'admin-head' });
    const title = el('h2', { class: 'admin-title' }, 'Workspace Settings');
    const closeBtn = el('button', { class: 'admin-close', 'aria-label': 'Close' }, '✕');
    closeBtn.addEventListener('click', close);
    head.append(title, closeBtn);

    const infoSection = el('div', { class: 'admin-section' });
    infoSection.innerHTML = `
      <div class="admin-section-title">Workspace</div>
      <div class="admin-info-row"><span class="admin-label">Name</span><span class="admin-value">${esc(ws.name)}</span></div>
      <div class="admin-info-row"><span class="admin-label">Slug</span><span class="admin-value">${esc(ws.slug)}</span></div>
      <div class="admin-info-row"><span class="admin-label">Plan</span><span class="admin-value">${esc(ws.plan)}</span></div>
    `;

    const membersSection = el('div', { class: 'admin-section' });
    const membersTitleRow = el('div', { class: 'admin-section-title-row' });
    membersTitleRow.innerHTML = `<div class="admin-section-title">Members (${data.members.length})</div>`;
    if (canManage) {
      const inviteBtn = el('button', { class: 'btn btn--sm btn--primary', type: 'button' }, '+ Invite');
      inviteBtn.addEventListener('click', () => showInviteForm(membersSection));
      membersTitleRow.append(inviteBtn);
    }
    membersSection.append(membersTitleRow);
    const membersList = el('div', { class: 'admin-members-list' });
    for (const m of data.members as any[]) {
      const row = el('div', { class: 'admin-member-row' });
      const avatar = el('span', { class: 'admin-member-avatar', style: `background:${m.color || '#6c5ce7'}` }, m.initials || m.name.slice(0, 2).toUpperCase());
      const info = el('div', { class: 'admin-member-info' });
      info.innerHTML = `<div class="admin-member-name">${esc(m.name)}</div><div class="admin-member-email">${esc(m.email)}</div>`;
      const roleEl = el('span', { class: `admin-member-role admin-role--${m.role}` }, m.role);
      if (canManage && m.role !== 'owner') {
        const actions = el('div', { class: 'admin-member-actions' });
        const roleSelect = el('select', { class: 'admin-select' }) as HTMLSelectElement;
        ['admin', 'member', 'viewer'].forEach((r) => {
          const opt = el('option', { value: r }, r) as HTMLOptionElement;
          if (r === m.role) opt.selected = true;
          roleSelect.append(opt);
        });
        roleSelect.addEventListener('change', async () => {
          try {
            await wsApi.changeRole(workspaceId, m.id, roleSelect.value);
            roleEl.textContent = roleSelect.value;
            roleEl.className = `admin-member-role admin-role--${roleSelect.value}`;
            window.STACK.toast(`Updated ${m.name}'s role`, 'success');
          } catch (e: any) { window.STACK.toast(e.message, 'error'); roleSelect.value = m.role; }
        });
        actions.append(roleSelect);
        const removeBtn = el('button', { class: 'btn btn--sm btn--ghost', type: 'button', style: 'color:var(--color-error)' }, 'Remove');
        removeBtn.addEventListener('click', async () => {
          if (!confirm(`Remove ${m.name} from workspace?`)) return;
          try { await wsApi.removeMember(workspaceId, m.id); row.remove(); window.STACK.toast(`Removed ${m.name}`, 'success'); }
          catch (e: any) { window.STACK.toast(e.message, 'error'); }
        });
        actions.append(removeBtn);
        info.append(actions);
      }
      row.append(avatar, info, roleEl);
      membersList.append(row);
    }
    membersSection.append(membersList);

    if (data.boards?.length) {
      const boardsSection = el('div', { class: 'admin-section' });
      boardsSection.innerHTML = `<div class="admin-section-title">Boards</div>`;
      const boardsList = el('div', { class: 'admin-boards-list' });
      for (const b of data.boards as any[]) {
        boardsList.innerHTML += `<div class="admin-board-row"><span class="admin-board-title">${esc(b.title)}</span><span class="admin-board-team">${esc(b.team || 'No team')}</span></div>`;
      }
      boardsSection.append(boardsList);
      pane.append(boardsSection);
    }

    // Share links section
    await renderShareLinks(pane);

    if (currentRole === 'owner') {
      const dangerSection = el('div', { class: 'admin-section admin-section--danger' });
      dangerSection.innerHTML = `<div class="admin-section-title">Danger Zone</div>`;
      const deleteBtn = el('button', { class: 'btn btn--sm', type: 'button', style: 'background:var(--color-error);color:white;border-color:transparent' }, 'Delete Workspace');
      deleteBtn.addEventListener('click', async () => {
        if (!confirm('Permanently delete this workspace and all its boards? This cannot be undone.')) return;
        try { await wsApi.deleteWorkspace(workspaceId); window.STACK.toast('Workspace deleted', 'success'); close(); location.reload(); }
        catch (e: any) { window.STACK.toast(e.message, 'error'); }
      });
      dangerSection.append(deleteBtn);
      pane.append(dangerSection);
    }

    pane.prepend(head);
    pane.append(infoSection, membersSection);
    panel.append(backdrop, pane);
    document.body.append(panel);
  }

  function showInviteForm(section: HTMLElement) {
    const form = el('div', { class: 'admin-invite-form' });
    const emailInput = el('input', { type: 'email', class: 'admin-input', placeholder: 'Email address to invite…' }) as HTMLInputElement;
    const roleSelect = el('select', { class: 'admin-select' }) as HTMLSelectElement;
    ['member', 'admin', 'viewer'].forEach((r) => {
      const opt = el('option', { value: r }, r) as HTMLOptionElement;
      roleSelect.append(opt);
    });
    const sendBtn = el('button', { class: 'btn btn--sm btn--primary', type: 'button' }, 'Send Invite');
    const cancelBtn = el('button', { class: 'btn btn--sm btn--ghost', type: 'button' }, 'Cancel');
    sendBtn.addEventListener('click', async () => {
      const email = emailInput.value.trim();
      if (!email) return;
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending…';
      try { await wsApi.inviteMember(workspaceId, email, roleSelect.value); window.STACK.toast(`Invite sent to ${email}`, 'success'); form.remove(); }
      catch (e: any) { window.STACK.toast(e.message, 'error'); sendBtn.disabled = false; sendBtn.textContent = 'Send Invite'; }
    });
    cancelBtn.addEventListener('click', () => form.remove());
    emailInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendBtn.click(); });
    form.append(emailInput, roleSelect, sendBtn, cancelBtn);
    section.append(form);
    emailInput.focus();
  }

  function esc(s: string): string {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel) close(); });

  window.STACK = window.STACK || ({} as STACK);
  (window.STACK as any).admin = { open, close };
})();
