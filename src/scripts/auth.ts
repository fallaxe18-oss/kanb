/**
 * auth.ts — API-backed authentication system.
 * Calls the Cloudflare Worker API for login/register/session management.
 */
import { apiPost, apiGet, setToken, getTokenValue } from './api/client';

(function () {
  const { el } = window.STACK;

  interface AuthUser {
    id: string;
    username: string;
    email: string;
    name: string;
    initials: string;
    color: string;
  }

  let currentUser: AuthUser | null = null;

  function getCurrentUser(): AuthUser | null {
    return currentUser;
  }

  async function login(username: string, password: string) {
    try {
      const data = await apiPost<{ token: string; user: AuthUser; boards: Array<{ id: string; title: string; team: string }> }>('/auth/login', { username, password });
      setToken(data.token);
      currentUser = data.user;
      // Save boards to localStorage for the sidebar
      if (data.boards?.length) {
        const existing = JSON.parse(localStorage.getItem('stack.boards') || '[]');
        const merged = [...existing];
        for (const b of data.boards) {
          if (!merged.find((x: any) => x.id === b.id)) {
            merged.push({ id: b.id, title: b.title, team: b.team, color: '#6c5ce7' });
          }
        }
        localStorage.setItem('stack.boards', JSON.stringify(merged));
        if (!localStorage.getItem('stack.current_board_id')) {
          localStorage.setItem('stack.current_board_id', data.boards[0].id);
        }
      }
      return { success: true, user: data.user } as const;
    } catch (e: any) {
      return { success: false, message: e.message || 'Invalid username or password' } as const;
    }
  }

  async function register(username: string, password: string, name: string, initials: string, color: string, email: string) {
    try {
      const data = await apiPost<{ token: string; user: AuthUser; workspace: { id: string; name: string }; boardId: string }>('/auth/register', {
        username, password, name, email,
        initials: initials || undefined, color: color || undefined,
      });
      setToken(data.token);
      currentUser = data.user;
      // Save board ID and workspace name so the sidebar and state loader can find them
      if (data.boardId) {
        localStorage.setItem('stack.current_board_id', data.boardId);
        // Also add to the boards list for sidebar rendering
        const boards = JSON.parse(localStorage.getItem('stack.boards') || '[]');
        if (!boards.find((b: any) => b.id === data.boardId)) {
          boards.push({ id: data.boardId, title: 'My Board', team: 'My Team', color: '#6c5ce7' });
          localStorage.setItem('stack.boards', JSON.stringify(boards));
        }
      }
      if (data.workspace) {
        if (data.workspace.name) localStorage.setItem('stack.workspace_name', data.workspace.name);
        if (data.workspace.id) localStorage.setItem('stack.workspace_id', data.workspace.id);
      }
      return { success: true, user: data.user } as const;
    } catch (e: any) {
      return { success: false, message: e.message || 'Registration failed' } as const;
    }
  }

  async function logout(): Promise<void> {
    try { await apiPost('/auth/logout'); } catch {}
    setToken(null);
    currentUser = null;
    location.reload();
  }

  let overlay: HTMLElement | null = null;

  function renderAuthScreen(): void {
    if (overlay) return;
    overlay = el('div', { class: 'auth-overlay' });
    const card = el('div', { class: 'auth-card' });
    overlay.append(card);
    document.body.append(overlay);
    showLoginView(card);
  }

  function showLoginView(card: HTMLElement): void {
    card.innerHTML = '';
    const logo = el('div', { class: 'auth-logo' }, 's');
    const title = el('h2', { class: 'auth-title' }, 'Welcome back.');
    const subtitle = el('p', { class: 'auth-subtitle' }, 'Enter your credentials to access your workspaces.');
    const errorContainer = el('div', { class: 'auth-error', style: 'display:none;' }) as HTMLElement;
    const usernameInput = el('input', { type: 'text', class: 'auth-input', placeholder: 'Username or email', required: true }) as HTMLInputElement;
    const passwordInput = el('input', { type: 'password', class: 'auth-input', placeholder: 'Password', required: true }) as HTMLInputElement;
    const btnSubmit = el('button', { class: 'btn btn--primary auth-btn', type: 'button' }, 'Sign In');
    const footerText = el('p', { class: 'auth-footer' }, "Don't have an account? ");
    const signupLink = el('a', { href: '#', class: 'auth-link' }, 'Create one');
    footerText.append(signupLink);
    card.append(logo, title, subtitle, errorContainer, usernameInput, passwordInput, btnSubmit, footerText);
    usernameInput.focus();

    const handleLogin = async () => {
      const u = usernameInput.value.trim();
      const p = passwordInput.value;
      if (!u || !p) {
        errorContainer.textContent = 'Please fill out all fields.';
        errorContainer.style.display = 'block';
        return;
      }
      btnSubmit.disabled = true;
      btnSubmit.textContent = 'Signing in…';
      const res = await login(u, p);
      btnSubmit.disabled = false;
      btnSubmit.textContent = 'Sign In';
      if (res.success) {
        overlay?.remove();
        overlay = null;
        location.reload();
      } else {
        errorContainer.textContent = res.message || 'Error logging in.';
        errorContainer.style.display = 'block';
      }
    };

    btnSubmit.addEventListener('click', handleLogin);
    usernameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') passwordInput.focus(); });
    passwordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLogin(); });
    signupLink.addEventListener('click', (e) => { e.preventDefault(); showRegisterView(card); });
  }

  function showRegisterView(card: HTMLElement): void {
    card.innerHTML = '';
    const logo = el('div', { class: 'auth-logo' }, 's');
    const title = el('h2', { class: 'auth-title' }, 'Get started.');
    const subtitle = el('p', { class: 'auth-subtitle' }, 'Create an account to start managing your projects.');
    const errorContainer = el('div', { class: 'auth-error', style: 'display:none;' }) as HTMLElement;
    const nameInput = el('input', { type: 'text', class: 'auth-input', placeholder: 'Full Name (e.g. Taylor Swift)', required: true }) as HTMLInputElement;
    const emailInput = el('input', { type: 'email', class: 'auth-input', placeholder: 'Email address', required: true }) as HTMLInputElement;
    const usernameInput = el('input', { type: 'text', class: 'auth-input', placeholder: 'Username', required: true }) as HTMLInputElement;
    const passwordInput = el('input', { type: 'password', class: 'auth-input', placeholder: 'Password (min 4 chars)', required: true }) as HTMLInputElement;
    const initialsInput = el('input', { type: 'text', class: 'auth-input', placeholder: 'Initials (e.g. TS)', maxLength: '3' }) as HTMLInputElement;
    const colors = ['#6c5ce7', '#2b4a8c', '#00d4aa', '#ff5e7e', '#ffb547', '#5a6075'];
    let selectedColor = colors[0];
    const colorLabel = el('p', { class: 'auth-color-label' }, 'Choose profile color:');
    const colorPicker = el('div', { class: 'auth-color-picker' });
    colors.forEach((c) => {
      const dot = el('button', { class: 'auth-color-dot' + (c === selectedColor ? ' is-active' : ''), style: `background: ${c}`, type: 'button' });
      dot.addEventListener('click', () => {
        card.querySelectorAll('.auth-color-dot').forEach((d) => d.classList.remove('is-active'));
        dot.classList.add('is-active');
        selectedColor = c;
      });
      colorPicker.append(dot);
    });
    const btnSubmit = el('button', { class: 'btn btn--primary auth-btn', type: 'button' }, 'Create Account');
    const footerText = el('p', { class: 'auth-footer' }, 'Already have an account? ');
    const loginLink = el('a', { href: '#', class: 'auth-link' }, 'Sign in');
    footerText.append(loginLink);
    card.append(logo, title, subtitle, errorContainer, nameInput, emailInput, usernameInput, passwordInput, initialsInput, colorLabel, colorPicker, btnSubmit, footerText);
    nameInput.focus();
    nameInput.addEventListener('input', () => {
      const parts = nameInput.value.trim().split(' ');
      if (parts.length >= 2) initialsInput.value = (parts[0][0] + parts[1][0]).toUpperCase();
      else if (parts.length === 1 && parts[0].length > 0) initialsInput.value = parts[0].slice(0, 2).toUpperCase();
    });

    const handleRegister = async () => {
      const n = nameInput.value.trim();
      const e = emailInput.value.trim();
      const u = usernameInput.value.trim();
      const p = passwordInput.value;
      const ini = initialsInput.value.trim() || (n ? n.slice(0, 2) : u.slice(0, 2));
      if (!n || !e || !u || !p) {
        errorContainer.textContent = 'Please fill out all required fields.';
        errorContainer.style.display = 'block';
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
        errorContainer.textContent = 'Please enter a valid email address.';
        errorContainer.style.display = 'block';
        return;
      }
      if (p.length < 4) {
        errorContainer.textContent = 'Password must be at least 4 characters long.';
        errorContainer.style.display = 'block';
        return;
      }
      btnSubmit.disabled = true;
      btnSubmit.textContent = 'Creating…';
      const res = await register(u, p, n, ini, selectedColor, e);
      btnSubmit.disabled = false;
      btnSubmit.textContent = 'Create Account';
      if (res.success) {
        overlay?.remove();
        overlay = null;
        location.reload();
      } else {
        errorContainer.textContent = res.message || 'Registration failed.';
        errorContainer.style.display = 'block';
      }
    };

    btnSubmit.addEventListener('click', handleRegister);
    loginLink.addEventListener('click', (e) => { e.preventDefault(); showLoginView(card); });
  }

  async function init(): Promise<void> {
    const token = getTokenValue();
    if (!token) {
      const appDiv = document.querySelector('.app-layout') as HTMLElement | null;
      if (appDiv) appDiv.style.display = 'none';
      renderAuthScreen();
      return;
    }
    // Validate token with the server
    try {
      const data = await apiGet<{ user: AuthUser; boards: Array<{ id: string; title: string; team: string }> }>('/auth/me');
      currentUser = data.user;
      // Load boards for sidebar if not already loaded
      if (data.boards?.length) {
        const existing = JSON.parse(localStorage.getItem('stack.boards') || '[]');
        const merged = [...existing];
        for (const b of data.boards) {
          if (!merged.find((x: any) => x.id === b.id)) {
            merged.push({ id: b.id, title: b.title, team: b.team, color: '#6c5ce7' });
          }
        }
        localStorage.setItem('stack.boards', JSON.stringify(merged));
        if (!localStorage.getItem('stack.current_board_id')) {
          localStorage.setItem('stack.current_board_id', data.boards[0].id);
        }
        // Notify sidebar to re-render with updated boards
        document.dispatchEvent(new CustomEvent('auth:boards-loaded'));
      }
    } catch {
      setToken(null);
      const appDiv = document.querySelector('.app-layout') as HTMLElement | null;
      if (appDiv) appDiv.style.display = 'none';
      renderAuthScreen();
    }
  }

  window.STACK = window.STACK || ({} as STACK);
  Object.assign(window.STACK, { auth: { init, getCurrentUser, logout, register, login } });
})();
