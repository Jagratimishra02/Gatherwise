'use strict';

/* ---------------------------------------------------------------
   Gatherwise – tiny single-page UI (no build step).
   Talks to the ASP.NET Core API under /api using a JWT.
---------------------------------------------------------------- */

const state = { token: null, user: null, managed: [] };
const view = document.getElementById('view');

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmt = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const toLocalInput = (iso) => {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

const isOrganiserOrAdmin = () => state.user && (state.user.role === 'Organiser' || state.user.role === 'SuperAdmin');
const isAdmin = () => state.user && state.user.role === 'SuperAdmin';
const isParticipant = () => state.user && state.user.role === 'Participant';

function loadSession() {
  try {
    state.token = localStorage.getItem('token');
    state.user = JSON.parse(localStorage.getItem('user') || 'null');
  } catch { /* storage unavailable: stay logged out */ }
}

function saveSession(token, user) {
  state.token = token;
  state.user = user;
  try {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
  } catch { /* ignore */ }
}

function logout(silent) {
  state.token = null;
  state.user = null;
  try { localStorage.removeItem('token'); localStorage.removeItem('user'); } catch { /* ignore */ }
  if (!silent) toast('Logged out');
  location.hash = '#/login';
  route();
}

let toastTimer;
function toast(message, isError) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

async function api(path, opts = {}) {
  const headers = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (state.token) headers.Authorization = 'Bearer ' + state.token;

  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (res.ok && opts.blob) return res.blob();

  let data = null;
  if (res.status !== 204) {
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  }

  if (!res.ok) {
    if (res.status === 401 && state.token) {
      logout(true);
      throw new Error('Session expired. Please log in again.');
    }
    if (res.status === 403 && !data) throw new Error('You do not have permission to do that.');
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data;
}

const guard = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { toast(e.message, true); }
};

// ---------- modal ----------
function openModal(html, wide) {
  const card = document.getElementById('modal-card');
  card.className = 'modal-card' + (wide ? ' wide' : '');
  card.innerHTML = html;
  document.getElementById('modal').classList.remove('hidden');
}
function closeModal() {
  document.getElementById('modal').classList.add('hidden');
}

// ---------- navigation ----------
function renderNav() {
  const here = location.hash || '#/events';
  const link = (href, label) => `<a href="${href}" class="${here === href ? 'active' : ''}">${label}</a>`;
  let html = link('#/events', 'Events');

  if (!state.user) {
    html += link('#/login', 'Login') + link('#/register', 'Register');
  } else {
    if (isParticipant()) html += link('#/my-bookings', 'My Bookings');
    if (isOrganiserOrAdmin()) html += link('#/manage', 'Manage Events') + link('#/reports', 'Reports');
    if (isAdmin()) html += link('#/users', 'Users');
    html += `<span class="user-chip">${esc(state.user.name)} · ${esc(state.user.role)}</span>`;
    html += `<button class="link" data-action="logout">Logout</button>`;
  }
  document.getElementById('nav').innerHTML = html;
}

const routes = {
  '/events': { render: viewEvents },
  '/login': { render: viewLogin },
  '/register': { render: viewRegister },
  '/my-bookings': { render: viewMyBookings, allow: isParticipant },
  '/manage': { render: viewManage, allow: isOrganiserOrAdmin },
  '/reports': { render: viewReports, allow: isOrganiserOrAdmin },
  '/users': { render: viewUsers, allow: isAdmin },
};

async function route() {
  const path = (location.hash || '#/events').slice(1);
  const r = routes[path] || routes['/events'];

  if (r.allow && !r.allow()) {
    location.hash = state.user ? '#/events' : '#/login';
    return;
  }
  renderNav();
  try {
    await r.render();
  } catch (e) {
    view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
}

// ---------- views ----------
function viewLogin() {
  view.innerHTML = `
    <div class="card auth-card">
      <h1>Welcome back</h1>
      <p class="subtitle">Log in to book events or manage them.</p>
      <form id="login-form">
        <label for="email">Email</label>
        <input id="email" type="email" required autocomplete="username">
        <label for="password">Password</label>
        <input id="password" type="password" required autocomplete="current-password">
        <p><button class="btn" type="submit" style="width:100%">Log in</button></p>
      </form>
      <div class="hint">
        <strong>Demo accounts</strong><br>
        Admin: <code>admin@gatherwise.com</code> / <code>Admin@123</code><br>
        Organiser: <code>organiser@gatherwise.com</code> / <code>Org@123</code><br>
        Participant: <code>participant@gatherwise.com</code> / <code>Part@123</code>
      </div>
    </div>`;
}

function viewRegister() {
  view.innerHTML = `
    <div class="card auth-card">
      <h1>Create account</h1>
      <p class="subtitle">Join as a participant, or as an organiser to host events.</p>
      <form id="register-form">
        <label for="name">Full name</label>
        <input id="name" required minlength="2" maxlength="100">
        <label for="email">Email</label>
        <input id="email" type="email" required autocomplete="username">
        <label for="password">Password (min 6 characters)</label>
        <input id="password" type="password" required minlength="6" autocomplete="new-password">
        <label for="role">I want to</label>
        <select id="role">
          <option value="Participant">Attend events (Participant)</option>
          <option value="Organiser">Host events (Organiser)</option>
        </select>
        <p><button class="btn" type="submit" style="width:100%">Register</button></p>
      </form>
    </div>`;
}

async function viewEvents() {
  view.innerHTML = `
    <div class="row between">
      <div>
        <h1>Upcoming events</h1>
        <p class="subtitle">Pick an event and reserve your seat.</p>
      </div>
      <input id="search" placeholder="Search title or venue…" style="max-width:260px">
    </div>
    <div id="event-grid"></div>`;

  let timer;
  document.getElementById('search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(guard(() => loadEventGrid(e.target.value)), 300);
  });
  await loadEventGrid('');
}

async function loadEventGrid(search) {
  const grid = document.getElementById('event-grid');
  const q = search ? `?search=${encodeURIComponent(search)}` : '';
  const events = await api('/events' + q);

  // Which events has this participant already booked?
  const booked = new Set();
  if (isParticipant()) {
    const mine = await api('/bookings/my');
    mine.filter((b) => b.status === 'Confirmed').forEach((b) => booked.add(b.eventId));
  }

  if (!events.length) {
    grid.innerHTML = '<div class="card empty">No upcoming events found.</div>';
    return;
  }

  grid.className = 'grid';
  grid.innerHTML = events.map((e) => {
    const pct = Math.min(100, Math.round((100 * e.confirmedCount) / e.capacity));
    const full = e.seatsLeft === 0;
    let action;
    if (!state.user) action = `<a class="btn" href="#/login">Log in to book</a>`;
    else if (!isParticipant()) action = '';
    else if (booked.has(e.id)) action = `<button class="btn secondary" disabled>✓ Registered</button>`;
    else if (full) action = `<button class="btn" disabled>Sold out</button>`;
    else action = `<button class="btn" data-action="book" data-id="${e.id}">Book seat</button>`;

    return `
      <div class="card event-card">
        <div class="row between"><h3>${esc(e.title)}</h3></div>
        <div class="meta">📅 ${esc(fmt(e.startDate))}<br>📍 ${esc(e.venue)}<br>👤 ${esc(e.organiserName)}</div>
        <div class="desc">${esc(e.description)}</div>
        <div>
          <div class="bar ${full ? 'full' : ''}"><div style="width:${pct}%"></div></div>
          <div class="meta">${full ? 'No seats left' : `${e.seatsLeft} of ${e.capacity} seats left`}</div>
        </div>
        <div>${action}</div>
      </div>`;
  }).join('');
}

async function viewMyBookings() {
  const bookings = await api('/bookings/my');
  const now = Date.now();
  view.innerHTML = `
    <h1>My bookings</h1>
    <p class="subtitle">Your registration history.</p>
    ${bookings.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Event</th><th>When</th><th>Venue</th><th>Status</th><th>Booked on</th><th></th></tr></thead>
      <tbody>
      ${bookings.map((b) => {
        const canCancel = b.status === 'Confirmed' && new Date(b.eventStart).getTime() > now;
        return `<tr>
          <td><strong>${esc(b.eventTitle)}</strong>${b.eventStatus === 'Cancelled' ? ' <span class="badge Cancelled">Event cancelled</span>' : ''}</td>
          <td>${esc(fmt(b.eventStart))}</td>
          <td>${esc(b.venue)}</td>
          <td><span class="badge ${esc(b.status)}">${esc(b.status)}</span></td>
          <td>${esc(fmt(b.bookedAt))}</td>
          <td>${canCancel ? `<button class="btn danger small" data-action="cancel-booking" data-id="${b.id}">Cancel</button>` : ''}</td>
        </tr>`;
      }).join('')}
      </tbody></table></div>` : '<div class="card empty">You have not booked anything yet. <a href="#/events">Browse events</a></div>'}`;
}

async function viewManage() {
  const events = await api('/events/manage');
  state.managed = events;
  view.innerHTML = `
    <div class="row between">
      <div>
        <h1>${isAdmin() ? 'All events' : 'My events'}</h1>
        <p class="subtitle">Create events, publish them, and see who registered.</p>
      </div>
      <button class="btn" data-action="new-event">+ New event</button>
    </div>
    ${events.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Event</th><th>When</th><th>Status</th><th>Seats</th>${isAdmin() ? '<th>Organiser</th>' : ''}<th>Actions</th></tr></thead>
      <tbody>
      ${events.map((e) => `<tr>
        <td><strong>${esc(e.title)}</strong><div class="meta">${esc(e.venue)}</div></td>
        <td>${esc(fmt(e.startDate))}</td>
        <td><span class="badge ${esc(e.status)}">${esc(e.status)}</span></td>
        <td>${e.confirmedCount} / ${e.capacity}</td>
        ${isAdmin() ? `<td>${esc(e.organiserName)}</td>` : ''}
        <td><div class="actions">
          ${e.status !== 'Cancelled' ? `<button class="btn secondary small" data-action="edit-event" data-id="${e.id}">Edit</button>` : ''}
          ${e.status === 'Draft' ? `<button class="btn small" data-action="publish" data-id="${e.id}">Publish</button>` : ''}
          <button class="btn secondary small" data-action="participants" data-id="${e.id}">Participants</button>
          ${e.status !== 'Cancelled' ? `<button class="btn danger small" data-action="cancel-event" data-id="${e.id}">Cancel event</button>` : ''}
          ${e.confirmedCount === 0 && e.status !== 'Published' ? `<button class="btn danger small" data-action="delete-event" data-id="${e.id}">Delete</button>` : ''}
        </div></td>
      </tr>`).join('')}
      </tbody></table></div>` : '<div class="card empty">No events yet. Click “New event” to create your first one.</div>'}`;
}

async function viewReports() {
  const r = await api('/reports/summary');
  const tiles = [
    ['Total events', r.totalEvents],
    ['Published', r.publishedEvents],
    ['Drafts', r.draftEvents],
    ['Cancelled events', r.cancelledEvents],
    ['Confirmed bookings', r.totalConfirmedBookings],
    ['Cancelled bookings', r.totalCancelledBookings],
  ];
  if (r.totalUsers != null) tiles.push(['Registered users', r.totalUsers]);

  view.innerHTML = `
    <h1>Reports</h1>
    <p class="subtitle">${isAdmin() ? 'Across all events.' : 'For your events.'}</p>
    <div class="stats">
      ${tiles.map(([l, n]) => `<div class="stat"><div class="num">${n}</div><div class="lbl">${l}</div></div>`).join('')}
    </div>
    <div class="card ai-card">
      <div class="row between"><h2 style="margin:0">✨ AI insights</h2>
        <button class="btn small" data-action="ai-insights">Generate</button></div>
      <p id="ai-insights-text" class="meta" style="white-space:pre-line;margin-top:10px">Get a plain-English summary of how your events are performing.</p>
    </div>
    <h2>Seat usage per event</h2>
    ${r.events.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Event</th><th>Status</th><th>Confirmed</th><th>Cancelled</th><th>Seats left</th><th style="width:200px">Filled</th></tr></thead>
      <tbody>
      ${r.events.map((e) => `<tr>
        <td><strong>${esc(e.title)}</strong><div class="meta">${esc(fmt(e.startDate))}</div></td>
        <td><span class="badge ${esc(e.status)}">${esc(e.status)}</span></td>
        <td>${e.confirmed} / ${e.capacity}</td>
        <td>${e.cancelled}</td>
        <td>${e.seatsLeft}</td>
        <td><div class="bar ${e.fillPercent >= 100 ? 'full' : ''}"><div style="width:${Math.min(100, e.fillPercent)}%"></div></div>
            <div class="meta">${e.fillPercent}%</div></td>
      </tr>`).join('')}
      </tbody></table></div>` : '<div class="card empty">No data yet.</div>'}`;
}

async function viewUsers() {
  const users = await api('/users');
  view.innerHTML = `
    <h1>Users</h1>
    <p class="subtitle">Change roles or disable accounts.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
      <tbody>
      ${users.map((u) => {
        const me = u.id === state.user.id;
        return `<tr>
          <td>${esc(u.name)}${me ? ' <span class="meta">(you)</span>' : ''}</td>
          <td>${esc(u.email)}</td>
          <td><select data-action="change-role" data-id="${u.id}" ${me ? 'disabled' : ''}>
            ${['Participant', 'Organiser', 'SuperAdmin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}
          </select></td>
          <td><span class="badge ${u.isActive ? 'Confirmed' : 'Cancelled'}">${u.isActive ? 'Active' : 'Disabled'}</span></td>
          <td>${me ? '' : `<button class="btn secondary small" data-action="toggle-active" data-id="${u.id}" data-active="${u.isActive}">${u.isActive ? 'Disable' : 'Enable'}</button>`}</td>
        </tr>`;
      }).join('')}
      </tbody></table></div>`;
}

// ---------- modals ----------
function openEventForm(ev) {
  const start = ev ? toLocalInput(ev.startDate) : toLocalInput(new Date(Date.now() + 24 * 3600 * 1000).setHours(10, 0, 0, 0));
  const end = ev ? toLocalInput(ev.endDate) : toLocalInput(new Date(Date.now() + 24 * 3600 * 1000).setHours(12, 0, 0, 0));
  openModal(`
    <h2>${ev ? 'Edit event' : 'New event'}</h2>
    <form id="event-form" data-id="${ev ? ev.id : ''}">
      <label for="f-title">Title</label>
      <input id="f-title" required maxlength="200" value="${esc(ev?.title)}">
      <div class="row between"><label for="f-desc" style="margin-bottom:0">Description</label>
        <button type="button" class="btn secondary small" data-action="ai-describe">✨ Write with AI</button></div>
      <textarea id="f-desc" maxlength="2000">${esc(ev?.description)}</textarea>
      <label for="f-venue">Venue</label>
      <input id="f-venue" required maxlength="200" value="${esc(ev?.venue)}">
      <div class="two">
        <div><label for="f-start">Starts</label><input id="f-start" type="datetime-local" required value="${start}"></div>
        <div><label for="f-end">Ends</label><input id="f-end" type="datetime-local" required value="${end}"></div>
      </div>
      <label for="f-cap">Capacity (seats)</label>
      <input id="f-cap" type="number" min="1" max="100000" required value="${ev ? ev.capacity : 50}">
      <div class="row" style="margin-top:18px;justify-content:flex-end">
        <button type="button" class="btn secondary" data-action="close-modal">Close</button>
        <button type="submit" class="btn">${ev ? 'Save changes' : 'Create draft'}</button>
      </div>
    </form>`);
}

async function openParticipants(id) {
  const ev = state.managed.find((e) => e.id === id);
  const list = await api(`/reports/events/${id}/participants`);
  openModal(`
    <div class="row between">
      <h2>Participants – ${esc(ev ? ev.title : '')}</h2>
      <button class="btn secondary small" data-action="export" data-id="${id}">Download CSV</button>
    </div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Booked</th></tr></thead>
      <tbody>${list.map((p) => `<tr>
        <td>${esc(p.name)}</td><td>${esc(p.email)}</td>
        <td><span class="badge ${esc(p.status)}">${esc(p.status)}</span></td><td>${esc(fmt(p.bookedAt))}</td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="empty">No registrations yet.</div>'}
    <div class="row" style="margin-top:16px;justify-content:flex-end">
      <button class="btn secondary" data-action="close-modal">Close</button>
    </div>`, true);
}

// ---------- click actions ----------
const actions = {
  logout: () => logout(false),
  'close-modal': closeModal,

  book: guard(async (id) => {
    await api('/bookings', { method: 'POST', body: { eventId: id } });
    toast('Seat booked! See it under My Bookings.');
    await route();
  }),

  'cancel-booking': guard(async (id) => {
    if (!confirm('Cancel this booking?')) return;
    await api(`/bookings/${id}`, { method: 'DELETE' });
    toast('Booking cancelled');
    await route();
  }),

  'new-event': () => openEventForm(null),
  'edit-event': (id) => openEventForm(state.managed.find((e) => e.id === id)),

  publish: guard(async (id) => {
    await api(`/events/${id}/publish`, { method: 'POST' });
    toast('Event published');
    await route();
  }),

  'cancel-event': guard(async (id) => {
    if (!confirm('Cancel this event? All confirmed bookings will be cancelled.')) return;
    await api(`/events/${id}/cancel`, { method: 'POST' });
    toast('Event cancelled');
    await route();
  }),

  'delete-event': guard(async (id) => {
    if (!confirm('Delete this event permanently?')) return;
    await api(`/events/${id}`, { method: 'DELETE' });
    toast('Event deleted');
    await route();
  }),

  participants: guard(openParticipants),

  'ai-describe': guard(async (id, el) => {
    const title = document.getElementById('f-title').value.trim();
    if (!title) { toast('Enter a title first', true); return; }
    el.disabled = true;
    el.textContent = 'Writing…';
    try {
      const res = await api('/ai/describe', {
        method: 'POST',
        body: { title, venue: document.getElementById('f-venue').value.trim() || null },
      });
      document.getElementById('f-desc').value = res.text;
      toast(res.source === 'gemini' ? 'Description written by AI' : 'Draft created (offline mode)');
    } finally {
      el.disabled = false;
      el.textContent = '✨ Write with AI';
    }
  }),

  'ai-insights': guard(async (id, el) => {
    el.disabled = true;
    const box = document.getElementById('ai-insights-text');
    box.textContent = 'Analysing your numbers…';
    try {
      const res = await api('/ai/insights');
      box.textContent = res.text;
    } catch (e) {
      box.textContent = 'Could not generate insights right now.';
      throw e;
    } finally {
      el.disabled = false;
    }
  }),

  'chat-toggle': () => {
    document.getElementById('chat-panel').classList.toggle('hidden');
    document.getElementById('chat-input').focus();
  },

  export: guard(async (id) => {
    const blob = await api(`/reports/events/${id}/participants/export`, { blob: true });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `event-${id}-participants.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }),

  'toggle-active': guard(async (id, el) => {
    const active = el.dataset.active === 'true';
    await api(`/users/${id}/active`, { method: 'PUT', body: { isActive: !active } });
    toast(active ? 'User disabled' : 'User enabled');
    await route();
  }),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'SELECT') return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  const id = el.dataset.id ? Number(el.dataset.id) : undefined;
  fn(id, el);
});

document.getElementById('modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') closeModal();
});

document.addEventListener('change', guard(async (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.action === 'change-role') {
    await api(`/users/${el.dataset.id}/role`, { method: 'PUT', body: { role: el.value } });
    toast('Role updated');
    await route();
  }
}));

// ---------- form submits ----------
document.addEventListener('submit', guard(async (e) => {
  const form = e.target;
  e.preventDefault();

  if (form.id === 'login-form') {
    const res = await api('/auth/login', {
      method: 'POST',
      body: { email: form.querySelector('#email').value, password: form.querySelector('#password').value },
    });
    saveSession(res.token, res.user);
    toast(`Welcome, ${res.user.name}`);
    location.hash = res.user.role === 'Participant' ? '#/events' : '#/manage';
    await route();
  }

  if (form.id === 'register-form') {
    const res = await api('/auth/register', {
      method: 'POST',
      body: {
        name: form.querySelector('#name').value,
        email: form.querySelector('#email').value,
        password: form.querySelector('#password').value,
        role: form.querySelector('#role').value,
      },
    });
    saveSession(res.token, res.user);
    toast('Account created');
    location.hash = res.user.role === 'Participant' ? '#/events' : '#/manage';
    await route();
  }

  if (form.id === 'event-form') {
    const id = form.dataset.id;
    const body = {
      title: form.querySelector('#f-title').value,
      description: form.querySelector('#f-desc').value,
      venue: form.querySelector('#f-venue').value,
      startDate: new Date(form.querySelector('#f-start').value).toISOString(),
      endDate: new Date(form.querySelector('#f-end').value).toISOString(),
      capacity: Number(form.querySelector('#f-cap').value),
    };
    await api(id ? `/events/${id}` : '/events', { method: id ? 'PUT' : 'POST', body });
    closeModal();
    toast(id ? 'Event updated' : 'Draft created. Publish it when ready.');
    await route();
  }
}));

// ---------- start ----------
window.addEventListener('hashchange', route);
loadSession();
route();


// ---------- Gatherwise AI chat assistant ----------
const chatHistory = [];

function addChatBubble(role, text) {
  const log = document.getElementById('chat-log');
  const div = document.createElement('div');
  div.className = 'bubble ' + role;
  div.textContent = text;          // textContent: model output is never rendered as HTML
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

function initChat() {
  const box = document.createElement('div');
  box.innerHTML = `
    <button class="chat-fab" data-action="chat-toggle" aria-label="Open Gatherwise AI assistant">✨ Ask Gatherwise AI</button>
    <div id="chat-panel" class="chat-panel hidden">
      <div class="chat-head"><strong>Gatherwise AI</strong><button class="link" data-action="chat-toggle" style="color:#fff">✕</button></div>
      <div id="chat-log" class="chat-log"></div>
      <form id="chat-form" class="chat-form">
        <input id="chat-input" maxlength="500" placeholder="Ask about events, seats, venues…" autocomplete="off">
        <button class="btn small" type="submit">Send</button>
      </form>
    </div>`;
  document.body.appendChild(box);
  addChatBubble('assistant', 'Hi! I am Gatherwise AI. Ask me about upcoming events, seats left or what to attend.');

  document.getElementById('chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const input = document.getElementById('chat-input');
    const message = input.value.trim();
    if (!message) return;
    input.value = '';
    addChatBubble('user', message);
    const pending = addChatBubble('assistant', '…');
    try {
      const res = await api('/ai/chat', { method: 'POST', body: { message, history: chatHistory.slice(-6) } });
      pending.textContent = res.text;
      chatHistory.push({ role: 'user', text: message }, { role: 'assistant', text: res.text });
    } catch (err) {
      pending.textContent = err.message || 'Sorry, something went wrong.';
    }
  });
}
initChat();
