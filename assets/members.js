// The members portal reads the announcement feed the studio publishes, and is
// built so Google sign-in can be switched on by filling in one meta tag.
//
// Stage 1 (now): no client ID, so the page says plainly that sign-in is being
// connected and shows the feed to anyone who opens it.
// Stage 2: paste the client ID into members.html, add the members list and the
// email step. The places that change are marked STAGE 2 below.

import { normalizeAnnouncements } from './site-content-core.mjs';

const ANNOUNCEMENTS_PATH = 'assets/announcements.json';
const MEMBERS_PATH = 'assets/members.json';
const SESSION_KEY = 'mx-member-session';
const NEW_FOR_DAYS = 7;

const clientIdMeta = document.querySelector('meta[name="google-oauth-client-id"]');
const CLIENT_ID = (clientIdMeta && clientIdMeta.content ? clientIdMeta.content : '').trim();

const elements = {
  gate: document.getElementById('member-gate'),
  feed: document.getElementById('member-feed'),
  list: document.getElementById('member-list'),
  banner: document.getElementById('member-banner'),
  refresh: document.getElementById('member-refresh')
};

const state = {
  announcements: [],
  members: [],
  membersLoaded: false,
  member: null,
  loading: false,
  googleFailed: false
};

// ---------- session ----------

function readSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session || !session.email) return null;
    if (session.exp && session.exp * 1000 < Date.now()) return null;
    return session;
  } catch (error) {
    return null;
  }
}

function writeSession(session) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch (error) {
    // A blocked storage API only costs a re-sign-in on the next reload.
  }
}

function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch (error) {
    // Nothing to do.
  }
}

// A Google ID token is a JWT. Reading its payload tells the page who signed in;
// it does not prove the token is genuine, which is why STAGE 2 verifies it on a
// server before it counts for anything.
function decodeJwtPayload(token) {
  const part = String(token || '').split('.')[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const json = decodeURIComponent(Array.from(binary, character => (
      `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`
    )).join(''));
    return JSON.parse(json);
  } catch (error) {
    return null;
  }
}

function handleCredential(response) {
  const payload = decodeJwtPayload(response && response.credential);
  if (!payload || !payload.email) {
    renderGate('The Google sign-in came back without an email address. Try again.');
    return;
  }
  if (!isListedMember(payload.email)) {
    renderGate(`${payload.email} is not on the members list yet. Ask the board to add it.`);
    return;
  }
  const session = {
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture || '',
    exp: payload.exp || Math.floor(Date.now() / 1000) + 3600
  };
  writeSession(session);
  state.member = session;
  renderGate();
  loadAnnouncements();
}

function signOut() {
  clearSession();
  state.member = null;
  if (window.google && window.google.accounts && window.google.accounts.id) {
    window.google.accounts.id.disableAutoSelect();
  }
  renderGate();
}

// ---------- members list ----------
//
// assets/members.json holds the emails the board has let in. This check runs in
// the page, and anyone can read or skip a check that runs in the page, so it is
// a convenience gate, not a lock. Only the server-side check in the
// notification step (a GitHub Action holding the email service key) can really
// keep someone out.
async function loadMembers() {
  try {
    const response = await fetch(`${MEMBERS_PATH}?fresh=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`members ${response.status}`);
    const data = await response.json();
    const list = Array.isArray(data) ? data : (Array.isArray(data.members) ? data.members : []);
    state.members = list
      .map(item => (typeof item === 'string' ? item : (item && item.email) || ''))
      .map(email => String(email).trim().toLowerCase())
      .filter(Boolean);
    state.membersLoaded = true;
  } catch (error) {
    state.members = [];
    state.membersLoaded = false;
  }
}

function isListedMember(email) {
  return state.members.includes(String(email || '').trim().toLowerCase());
}

// ---------- gate ----------

function gateMarkup() {
  if (!CLIENT_ID) {
    return {
      state: 'PREVIEW · NOT PRIVATE YET',
      title: 'Google sign-in is being connected',
      body: 'The member space will open with a team Google account. The Google client ID and the email service are not set up yet, so for now this page is open to anyone with the link and nothing on it is private.',
      note: 'Announcements published from the studio already show up below. When sign-in goes live this card is replaced by the real Google button and the feed moves behind it.',
      signedIn: false
    };
  }
  if (state.member) {
    return {
      state: 'SIGNED IN',
      title: `Welcome back, ${state.member.name.split(' ')[0] || 'member'}`,
      body: state.member.email,
      note: 'This email is on the members list. The list is checked in this page, not on a server, so it is a convenience gate and not a real lock yet.',
      signedIn: true
    };
  }
  return {
    state: 'MEMBERS ONLY',
    title: 'Sign in to continue',
    body: 'Use the Google account the board has on the members list.',
    note: '',
    signedIn: false
  };
}

function renderGate(message = '') {
  if (!elements.gate) return;
  const copy = gateMarkup();
  elements.gate.replaceChildren();

  const tag = document.createElement('span');
  tag.className = 'member-gate-state';
  tag.textContent = copy.state;

  const title = document.createElement('h2');
  title.textContent = copy.title;

  const body = document.createElement('p');
  body.textContent = copy.body;

  elements.gate.append(tag, title, body);

  if (copy.signedIn) {
    const row = document.createElement('div');
    row.className = 'member-gate-row';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'member-signout';
    button.textContent = 'Sign out';
    button.addEventListener('click', signOut);
    row.append(button);
    elements.gate.append(row);
  } else if (!CLIENT_ID) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'google-button';
    button.disabled = true;
    const mark = document.createElement('b');
    mark.textContent = 'G';
    button.append(mark, document.createTextNode(' Continue with Google'));
    elements.gate.append(button);
  } else if (state.googleFailed) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'google-button';
    button.disabled = true;
    const mark = document.createElement('b');
    mark.textContent = 'G';
    button.append(mark, document.createTextNode(' Sign-in could not load'));
    elements.gate.append(button);
  } else {
    const slot = document.createElement('div');
    slot.className = 'member-google-slot';
    slot.id = 'member-google-button';
    elements.gate.append(slot);
  }

  if (copy.note) {
    const note = document.createElement('p');
    note.className = 'member-gate-note';
    note.textContent = copy.note;
    elements.gate.append(note);
  }

  if (message) {
    const problem = document.createElement('p');
    problem.className = 'member-gate-problem';
    problem.textContent = message;
    elements.gate.append(problem);
  }

  // Nothing here is behind a sign-in while the client ID is missing, so say it
  // on the feed too rather than letting the page imply privacy it does not have.
  if (elements.banner) {
    elements.banner.hidden = Boolean(CLIENT_ID);
    if (!CLIENT_ID) {
      elements.banner.textContent = 'Preview: sign-in is not connected yet, so anyone with this link can read the feed.';
    }
  }
  if (elements.feed) elements.feed.hidden = Boolean(CLIENT_ID) && !state.member;

  if (CLIENT_ID && !state.member && !state.googleFailed) mountGoogleButton();
}

async function mountGoogleButton() {
  const slot = document.getElementById('member-google-button');
  if (!slot) return;
  try {
    if (!window.google || !window.google.accounts || !window.google.accounts.id) {
      await new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-google-identity]');
        if (existing) {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', () => reject(new Error('offline')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.googleIdentity = 'true';
        script.addEventListener('load', resolve, { once: true });
        script.addEventListener('error', () => reject(new Error('offline')), { once: true });
        document.head.append(script);
      });
    }
    window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: handleCredential, auto_select: false });
    window.google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', text: 'continue_with', width: 320 });
  } catch (error) {
    state.googleFailed = true;
    renderGate('Google sign-in could not load. Check the connection and reload the page.');
  }
}

// ---------- announcements ----------

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function isNew(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return Date.now() - date.getTime() < NEW_FOR_DAYS * 24 * 60 * 60 * 1000;
}

function fileLabel(path) {
  const name = String(path || '').split('/').pop() || '';
  const ext = name.includes('.') ? name.split('.').pop().toUpperCase() : 'FILE';
  return ext.slice(0, 4);
}

function mediaNode(media, title) {
  const kind = media.type || 'file';
  const caption = media.caption || '';
  if (kind === 'photo') {
    const figure = document.createElement('figure');
    figure.className = 'member-media member-media-photo';
    const image = document.createElement('img');
    image.src = media.path;
    image.alt = caption || title;
    image.loading = 'lazy';
    figure.append(image);
    if (caption) {
      const note = document.createElement('figcaption');
      note.textContent = caption;
      figure.append(note);
    }
    return figure;
  }
  if (kind === 'video') {
    const figure = document.createElement('figure');
    figure.className = 'member-media member-media-video';
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = media.path;
    figure.append(video);
    if (caption) {
      const note = document.createElement('figcaption');
      note.textContent = caption;
      figure.append(note);
    }
    return figure;
  }
  const link = document.createElement('a');
  link.className = 'member-file';
  link.href = media.path;
  link.setAttribute('download', '');
  const badge = document.createElement('span');
  badge.className = 'member-file-badge';
  badge.textContent = fileLabel(media.path);
  const text = document.createElement('span');
  text.className = 'member-file-text';
  const name = document.createElement('b');
  name.textContent = media.name || String(media.path || '').split('/').pop();
  const note = document.createElement('small');
  note.textContent = [kind === 'letter' ? 'Letter' : 'File', caption].filter(Boolean).join(' · ');
  text.append(name, note);
  link.append(badge, text);
  return link;
}

function announcementNode(entry) {
  const article = document.createElement('article');
  article.className = 'member-announcement';

  const meta = document.createElement('div');
  meta.className = 'member-announcement-meta';
  const date = document.createElement('time');
  date.dateTime = entry.date || '';
  date.textContent = formatDate(entry.date);
  meta.append(date);
  if (isNew(entry.date)) {
    const chip = document.createElement('span');
    chip.className = 'member-new';
    chip.textContent = 'NEW';
    meta.append(chip);
  }

  const title = document.createElement('h3');
  title.textContent = entry.title || 'Announcement';

  const body = document.createElement('p');
  body.className = 'member-announcement-body';
  body.textContent = entry.body || '';

  article.append(meta, title, body);

  const media = Array.isArray(entry.media) ? entry.media : [];
  media.filter(item => item && item.path).forEach(item => {
    article.append(mediaNode(item, entry.title || ''));
  });
  return article;
}

function renderFeed() {
  if (!elements.list) return;
  elements.list.replaceChildren();
  if (!state.announcements.length) {
    const empty = document.createElement('p');
    empty.className = 'member-empty';
    empty.textContent = 'Nothing published yet. Announcements from the board show up here the moment they go up.';
    elements.list.append(empty);
    return;
  }
  state.announcements.forEach(entry => elements.list.append(announcementNode(entry)));
}

async function loadAnnouncements() {
  if (state.loading) return;
  state.loading = true;
  if (elements.refresh) elements.refresh.disabled = true;
  try {
    // Always read the file fresh: a member must never see yesterday's list
    // because a cached copy answered first.
    const response = await fetch(`${ANNOUNCEMENTS_PATH}?fresh=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`announcements ${response.status}`);
    const data = await response.json();
    state.announcements = normalizeAnnouncements(data);
    renderFeed();
  } catch (error) {
    if (elements.list) {
      elements.list.replaceChildren();
      const problem = document.createElement('p');
      problem.className = 'member-empty';
      problem.textContent = 'The announcements could not be loaded. Check the connection and refresh.';
      elements.list.append(problem);
    }
  } finally {
    state.loading = false;
    if (elements.refresh) elements.refresh.disabled = false;
  }
}

// ---------- start ----------

async function start() {
  state.member = readSession();
  await loadMembers();
  if (state.member && state.membersLoaded && !isListedMember(state.member.email)) {
    clearSession();
    state.member = null;
  }
  renderGate();
  loadAnnouncements();
  if (elements.refresh) elements.refresh.addEventListener('click', loadAnnouncements);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}

