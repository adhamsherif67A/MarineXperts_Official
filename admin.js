import {
  CONTENT_PATH,
  SECTIONS,
  IMAGE_PRESETS,
  readContent,
  normalizeContent,
  validateContent,
  moveInOrder,
  assetPathFor,
  formatBytes,
  clampCropRect,
  describeApiError,
  buildCommitMessage,
  readBoardMembers,
  readCardGalleries,
  addCardPhoto,
  removeCardPhoto,
  moveCardPhoto,
  CARD_LIMITS,
  replaceCardImage,
  readGalleryTiles,
  replaceMosaicTile,
  addBehindPhotoCard,
  countBehindPhotoCards,
  replaceCommunityTile,
  leadPhotoFromGallery,
  setHeroMedia,
  NAV_LINKS,
  normalizeNav,
  validateNavHref,
  parseYouTubeId,
  youtubeEmbedUrl,
  videoAssetPathFor,
  replaceHeroVideo,
  addVideoCard,
  bumpServiceWorkerCache,
  VIDEO_LIMITS,
  ANNOUNCEMENTS_PATH,
  ANNOUNCEMENT_LIMITS,
  announcementKind,
  announcementAssetPath,
  normalizeAnnouncements,
  announcementJson,
  newAnnouncementId,
  fileExtension
} from './assets/site-content-core.mjs';

const OWNER = 'adhamsherif67A';
const REPO = 'MarineXperts_Official';
const TOKEN_KEY = 'mx-board-studio-token';

// The token lives in this tab only: it survives a reload and is gone when the
// tab closes. Anything an older build left in localStorage is dropped on load.
function readStoredToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch (error) {
    return '';
  }
}

function storeToken(token) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch (error) {
    // A blocked storage API only costs the user a re-paste next reload.
  }
}

function clearStoredToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    // Nothing to do.
  }
}

const state = {
  token: '',
  user: null,
  branch: 'main',
  canWrite: false,
  indexHtml: '',
  live: null,
  saved: null,
  working: null,
  assetPaths: [],
  members: [],
  galleries: [],
  schoolsHtml: '',
  behindHtml: '',
  behindPhotoCount: 0,
  swSource: '',
  photo: null,
  photoBlob: null,
  photoExt: 'webp',
  galleryTarget: '',
  galleryCard: 0,
  galleryQueue: [],
  gallerySaving: false,
  galleryHtml: null,
  video: null,
  announcements: [],
  announcementFile: null
};

const NAV_SLOTS = {
  mission: 'Left · first',
  vehicles: 'Left · second',
  campaign: 'Right · first',
  board: 'Right · second',
  portal: 'Right · third'
};

const $ = id => document.getElementById(id);

// ---------- helpers ----------

function encodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function decodeText(base64) {
  const binary = atob(String(base64 || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

// The message stays plain text; anything richer is passed as nodes so the
// status never prints markup at the reader.
function setStatus(element, message, kind = '', extras = []) {
  if (!element) return;
  element.className = `studio-status${kind ? ` is-${kind}` : ''}`;
  element.replaceChildren();
  if (message) element.append(document.createTextNode(message));
  extras.forEach(item => {
    element.append(typeof item === 'string' ? document.createTextNode(item) : item);
  });
}

function commitLink(sha) {
  const link = document.createElement('a');
  link.href = `https://github.com/${OWNER}/${REPO}/commit/${sha}`;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'See the commit';
  return link;
}

class ApiError extends Error {
  constructor(status, context, detail = '') {
    super(detail ? `${describeApiError(status, context)} (GitHub said: ${detail})` : describeApiError(status, context));
    this.status = status;
  }
}

// GitHub explains refusals in the body; keep the sentence so the studio can show
// it instead of guessing between permission, rate limit and scope.
async function apiDetail(response) {
  try {
    const body = await response.clone().json();
    return body && body.message ? String(body.message) : '';
  } catch (error) {
    return '';
  }
}

// A refused token is not a save failure: the session is gone, so go back to the
// gate and ask for the token again rather than leaving him staring at GitHub's
// wording.
function sessionEnded(error) {
  if (!(error instanceof ApiError) || error.status !== 401) return false;
  signOut();
  setStatus($('studio-signin-status'), 'Your session ended. Paste the token again.', 'error');
  return true;
}

async function api(path, init = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${state.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers || {})
  };
  return fetch(`https://api.github.com${path}`, { ...init, headers });
}

// ---------- sign in ----------

async function signIn(rawToken) {
  const token = String(rawToken || '').trim();
  const status = $('studio-signin-status');
  if (!token) {
    setStatus(status, 'Paste a GitHub token first.', 'error');
    return;
  }
  setStatus(status, 'Checking the token with GitHub…');
  state.token = token;

  const userResponse = await api('/user');
  if (!userResponse.ok) {
    state.token = '';
    setStatus(status, describeApiError(userResponse.status, 'sign-in'), 'error');
    return;
  }
  state.user = await userResponse.json();

  const repoResponse = await api(`/repos/${OWNER}/${REPO}`);
  if (!repoResponse.ok) {
    state.token = '';
    setStatus(status, describeApiError(repoResponse.status, 'sign-in'), 'error');
    return;
  }
  const repo = await repoResponse.json();
  state.branch = repo.default_branch || 'main';
  state.canWrite = Boolean(repo.permissions && repo.permissions.push);

  storeToken(token);
  await openStudio();
}

async function openStudio() {
  $('studio-gate').hidden = true;
  $('studio-app').hidden = false;
  $('studio-user').hidden = false;
  $('studio-avatar').src = state.user?.avatar_url || '';
  $('studio-avatar').alt = '';
  $('studio-login').textContent = `Signed in as ${state.user?.login || 'unknown'}`;

  const notice = $('studio-notice');
  if (!state.canWrite) {
    notice.hidden = false;
    notice.textContent = `This token can read ${OWNER}/${REPO} but cannot write to it. Ask Adham to add your GitHub account as a collaborator, or create a token with Contents: Read and write for this repository.`;
  } else {
    notice.hidden = true;
  }

  await loadRepoState();
}

async function loadRepoState() {
  const status = $('studio-content-status');
  setStatus(status, 'Loading the live page…');
  try {
    const [pageResponse, schoolsResponse, behindResponse, swResponse, assetResponse, contentResponse, announcementsResponse] = await Promise.all([
      fetch(`index.html?_=${Date.now()}`, { cache: 'no-store' }),
      fetch(`schools.html?_=${Date.now()}`, { cache: 'no-store' }),
      fetch(`behind-the-waves.html?_=${Date.now()}`, { cache: 'no-store' }),
      fetch(`sw.js?_=${Date.now()}`, { cache: 'no-store' }),
      api(`/repos/${OWNER}/${REPO}/contents/assets?ref=${state.branch}`),
      api(`/repos/${OWNER}/${REPO}/contents/${CONTENT_PATH}?ref=${state.branch}`),
      api(`/repos/${OWNER}/${REPO}/contents/${ANNOUNCEMENTS_PATH}?ref=${state.branch}`)
    ]);

    state.indexHtml = await pageResponse.text();
    state.schoolsHtml = await schoolsResponse.text();
    state.behindHtml = await behindResponse.text();
    state.swSource = await swResponse.text();
    const doc = new DOMParser().parseFromString(state.indexHtml, 'text/html');
    state.live = readContent(doc);
    state.members = readBoardMembers(doc);
    state.galleries = readGalleryTiles(new DOMParser().parseFromString(state.schoolsHtml, 'text/html'));
    state.behindPhotoCount = countBehindPhotoCards(state.behindHtml);

    if (assetResponse.ok) {
      const listing = await assetResponse.json();
      state.assetPaths = Array.isArray(listing) ? listing.map(item => item.path) : [];
    }

    if (contentResponse.ok) {
      const file = await contentResponse.json();
      try {
        state.saved = normalizeContent(JSON.parse(decodeText(file.content)));
      } catch (error) {
        state.saved = null;
      }
    } else if (contentResponse.status !== 404) {
      throw new ApiError(contentResponse.status, 'load', await apiDetail(contentResponse));
    }

    if (announcementsResponse.ok) {
      const file = await announcementsResponse.json();
      try {
        state.announcements = normalizeAnnouncements(JSON.parse(decodeText(file.content)));
      } catch (error) {
        state.announcements = [];
      }
    } else if (announcementsResponse.status === 404) {
      state.announcements = [];
    } else {
      throw new ApiError(announcementsResponse.status, 'load', await apiDetail(announcementsResponse));
    }

    state.working = mergeContent(state.live, state.saved);
    state.galleryHtml = null;
    state.galleryQueue = [];
    renderEditor();
    renderNav();
    renderPhotoForm();
    renderGalleryManager();
    updateVideoUi();
    renderAnnouncements();
    setStatus(status, '');
  } catch (error) {
    const message = error instanceof ApiError ? error.message : 'The live page could not be loaded. Reload to try again.';
    setStatus(status, message, 'error');
    // The content status lives inside one tab, so an empty Header or Videos tab
    // would say nothing at all. Say it at the top of the studio too.
    const notice = $('studio-notice');
    notice.hidden = false;
    notice.textContent = message;
    sessionEnded(error);
  }
}

function mergeContent(live, saved) {
  const base = normalizeContent(live);
  if (!saved) return base;
  const merged = normalizeContent(base);
  Object.entries(saved.sections || {}).forEach(([key, value]) => {
    merged.sections[key] = { ...(merged.sections[key] || {}), ...value };
  });
  if (saved.order && saved.order.length) {
    const known = new Set(SECTIONS.map(section => section.key));
    const order = saved.order.filter(key => known.has(key));
    merged.order.forEach(key => { if (!order.includes(key)) order.push(key); });
    merged.order = order;
  }
  merged.media = { ...(base.media || {}), ...(saved.media || {}) };
  merged.nav = saved.nav && saved.nav.length ? normalizeNav(saved.nav) : normalizeNav(base.nav || NAV_LINKS);
  return merged;
}

function signOut() {
  clearStoredToken();
  state.token = '';
  state.user = null;
  state.canWrite = false;
  state.working = null;
  state.saved = null;
  state.photo = null;
  $('studio-app').hidden = true;
  $('studio-user').hidden = true;
  $('studio-gate').hidden = false;
  $('studio-token').value = '';
  setStatus($('studio-signin-status'), 'Signed out. The token was removed from this browser.');
}

// ---------- content editor ----------

function sectionMeta(key) {
  return SECTIONS.find(section => section.key === key) || { key, label: key };
}

function renderEditor() {
  const list = $('studio-section-list');
  list.replaceChildren();
  const order = state.working.order.length ? state.working.order : SECTIONS.map(section => section.key);
  order.forEach((key, index) => {
    const meta = sectionMeta(key);
    const values = state.working.sections[key] || {};

    const card = document.createElement('article');
    card.className = 'studio-section-card';
    card.dataset.key = key;

    const head = document.createElement('div');
    head.className = 'studio-section-head';

    const number = document.createElement('span');
    number.className = 'studio-section-index';
    number.textContent = String(index + 1).padStart(2, '0');

    const name = document.createElement('span');
    name.className = 'studio-section-name';
    name.textContent = meta.label;

    const move = document.createElement('div');
    move.className = 'studio-section-move';
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'studio-move-button';
    up.textContent = '↑';
    up.title = 'Move up';
    up.disabled = index === 0;
    up.addEventListener('click', () => reorder(key, -1));
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'studio-move-button';
    down.textContent = '↓';
    down.title = 'Move down';
    down.disabled = index === order.length - 1;
    down.addEventListener('click', () => reorder(key, 1));
    move.append(up, down);

    head.append(number, name, move);

    const grid = document.createElement('div');
    grid.className = 'studio-field-grid';

    const headingField = document.createElement('label');
    headingField.innerHTML = '<span class="studio-inline-label">Heading</span>';
    const headingInput = document.createElement('textarea');
    headingInput.className = 'studio-input studio-input-compact';
    headingInput.rows = 2;
    headingInput.value = values.text || '';
    headingInput.addEventListener('input', () => updateField(key, 'text', headingInput.value));
    headingField.append(headingInput);

    const accentField = document.createElement('label');
    accentField.innerHTML = '<span class="studio-inline-label">Highlighted word</span>';
    const accentInput = document.createElement('input');
    accentInput.className = 'studio-input';
    accentInput.type = 'text';
    accentInput.value = values.accent || '';
    accentInput.addEventListener('input', () => updateField(key, 'accent', accentInput.value));
    accentField.append(accentInput);

    grid.append(headingField, accentField);

    if (meta.body) {
      const bodyField = document.createElement('label');
      bodyField.className = 'studio-full';
      bodyField.innerHTML = '<span class="studio-inline-label">Intro paragraph</span>';
      const bodyInput = document.createElement('textarea');
      bodyInput.className = 'studio-input';
      bodyInput.value = values.body || '';
      bodyInput.addEventListener('input', () => updateField(key, 'body', bodyInput.value));
      bodyField.append(bodyInput);
      grid.append(bodyField);
    }

    card.append(head, grid);
    list.append(card);
  });
}

function updateField(key, field, value) {
  const entry = state.working.sections[key] || (state.working.sections[key] = {});
  entry[field] = value;
  if (field === 'text' || field === 'accent') {
    const liveEntry = state.live?.sections?.[key];
    if (liveEntry && typeof liveEntry.breakBeforeAccent === 'boolean' && typeof entry.breakBeforeAccent !== 'boolean') {
      entry.breakBeforeAccent = liveEntry.breakBeforeAccent;
    }
  }
  setStatus($('studio-content-status'), 'Unsaved changes.');
}

function reorder(key, delta) {
  state.working.order = moveInOrder(state.working.order, key, delta);
  renderEditor();
  setStatus($('studio-content-status'), 'Unsaved changes.');
}

async function saveContent() {
  const status = $('studio-content-status');
  const button = $('studio-save-content');
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be saved.', 'error');
    return;
  }
  const payload = normalizeContent(state.working);
  const check = validateContent(payload);
  if (!check.ok) {
    setStatus(status, check.errors.join(' '), 'error');
    return;
  }
  button.disabled = true;
  setStatus(status, 'Saving to GitHub…');
  try {
    const json = JSON.stringify(payload, null, 2) + '\n';
    const result = await commitFiles([{ path: CONTENT_PATH, base64: encodeText(json) }], buildCommitMessage('content'));
    state.saved = payload;
    setStatus(status, 'Saved. ', 'good', [commitLink(result.sha), ' The live site updates in about a minute, once GitHub Pages finishes its build.']);
  } catch (error) {
    setStatus(status, error instanceof ApiError ? error.message : `The save failed: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

// One commit for every file in the change, through the Git data API.
// A file marked { delete: true } is removed from the tree in the same commit.
async function commitFiles(files, message) {
  const blobs = [];
  for (const file of files) {
    if (file.delete) {
      blobs.push({ path: file.path, mode: '100644', type: 'blob', sha: null });
      continue;
    }
    const response = await api(`/repos/${OWNER}/${REPO}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: file.base64, encoding: 'base64' })
    });
    if (!response.ok) throw new ApiError(response.status, 'save');
    const blob = await response.json();
    blobs.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const refResponse = await api(`/repos/${OWNER}/${REPO}/git/ref/heads/${state.branch}`);
  if (!refResponse.ok) throw new ApiError(refResponse.status, 'save');
  const ref = await refResponse.json();
  const parentSha = ref.object.sha;

  const parentResponse = await api(`/repos/${OWNER}/${REPO}/git/commits/${parentSha}`);
  if (!parentResponse.ok) throw new ApiError(parentResponse.status, 'save');
  const parent = await parentResponse.json();

  const treeResponse = await api(`/repos/${OWNER}/${REPO}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: parent.tree.sha, tree: blobs })
  });
  if (!treeResponse.ok) throw new ApiError(treeResponse.status, 'save');
  const tree = await treeResponse.json();

  const commitResponse = await api(`/repos/${OWNER}/${REPO}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] })
  });
  if (!commitResponse.ok) throw new ApiError(commitResponse.status, 'save');
  const commit = await commitResponse.json();

  const updateResponse = await api(`/repos/${OWNER}/${REPO}/git/refs/heads/${state.branch}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: commit.sha, force: false })
  });
  if (!updateResponse.ok) throw new ApiError(updateResponse.status, 'save');

  return { sha: commit.sha, html_url: commit.html_url };
}

// ---------- photos ----------

function renderPhotoForm() {
  const presetSelect = $('studio-photo-preset');
  presetSelect.replaceChildren();
  Object.values(IMAGE_PRESETS).forEach(preset => {
    const option = document.createElement('option');
    option.value = preset.key;
    option.textContent = `${preset.label} · ${preset.width} × ${preset.height}`;
    presetSelect.append(option);
  });
  presetSelect.addEventListener('change', () => {
    updatePresetNote();
    renderPreview();
  });

  const placeSelect = $('studio-photo-place');
  placeSelect.replaceChildren();
  const keep = document.createElement('option');
  keep.value = '';
  keep.textContent = 'Just save the file to assets/';
  placeSelect.append(keep);

  if (state.members.length) {
    const boardGroup = document.createElement('optgroup');
    boardGroup.label = 'Board photos on the home page';
    state.members.forEach(member => {
      const option = document.createElement('option');
      option.value = `board:${member.name}`;
      option.textContent = `${member.name}${member.role ? ` · ${member.role}` : ''}`;
      boardGroup.append(option);
    });
    placeSelect.append(boardGroup);
  }

  // The gallery slots still update the home teaser when a school photo changes,
  // so they stay; the multi-drop guard above stops them losing photos silently.
  state.galleries.filter(gallery => gallery.tiles.length).forEach(gallery => {
    const group = document.createElement('optgroup');
    group.label = `School gallery · ${gallery.title}`;
    gallery.tiles.forEach(tile => {
      const option = document.createElement('option');
      option.value = `gallery:${gallery.id}:${tile.index}`;
      option.dataset.caption = tile.caption;
      option.textContent = `${tile.label}${tile.caption ? ` · ${tile.caption}` : ''}${tile.hasPhoto ? ' (replace)' : ''}`;
      group.append(option);
    });
    placeSelect.append(group);
  });

  const behindGroup = document.createElement('optgroup');
  behindGroup.label = 'Behind the Waves gallery';
  const behindOption = document.createElement('option');
  behindOption.value = 'behind:new';
  behindOption.textContent = state.behindPhotoCount
    ? `New card in the mosaic · ${state.behindPhotoCount} photo card${state.behindPhotoCount === 1 ? '' : 's'} there now`
    : 'New card in the mosaic · no photos there yet';
  behindGroup.append(behindOption);
  placeSelect.append(behindGroup);

  const teaserGroup = document.createElement('optgroup');
  teaserGroup.label = 'Home page gallery teaser';
  const fieldNotesOption = document.createElement('option');
  fieldNotesOption.value = 'community:field-notes';
  fieldNotesOption.textContent = 'Field notes tile · the big one reading "Photo gallery"';
  teaserGroup.append(fieldNotesOption);
  placeSelect.append(teaserGroup);

  const heroGroup = document.createElement('optgroup');
  heroGroup.label = 'Schools page';
  const heroOption = document.createElement('option');
  heroOption.value = 'hero:schools';
  heroOption.textContent = 'Hero photo · behind the heading on the schools page';
  heroGroup.append(heroOption);
  placeSelect.append(heroGroup);

  placeSelect.addEventListener('change', () => {
    const value = placeSelect.value;
    const presetSelect = $('studio-photo-preset');
    if (value === 'behind:new') {
      presetSelect.value = 'behind';
      updatePresetNote();
      if (!$('studio-photo-alt').value.trim() && $('studio-photo-name').value.trim()) {
        $('studio-photo-alt').value = $('studio-photo-name').value.trim();
      }
    } else if (value.startsWith('gallery:')) {
      presetSelect.value = 'wide';
      updatePresetNote();
      const option = placeSelect.selectedOptions[0];
      if (option && option.dataset.caption && !$('studio-photo-alt').value.trim()) {
        $('studio-photo-alt').value = option.dataset.caption;
      }
    } else if (value.startsWith('community:') || value === 'hero:schools') {
      presetSelect.value = 'wide';
      updatePresetNote();
    } else if (value.startsWith('board:')) {
      presetSelect.value = 'board';
      updatePresetNote();
      const name = value.slice('board:'.length);
      if (!$('studio-photo-alt').value.trim()) $('studio-photo-alt').value = name;
    }
    renderPreview();
  });

  updatePresetNote();
  updatePathHint();
}

function currentPreset() {
  const key = $('studio-photo-preset').value || 'board';
  return IMAGE_PRESETS[key] || IMAGE_PRESETS.board;
}

function updatePresetNote() {
  const preset = currentPreset();
  $('studio-preset-note').textContent = preset.note;
}

function updatePathHint() {
  const preset = currentPreset();
  const name = $('studio-photo-name').value || 'photo';
  const path = assetPathFor(preset.key, name, state.assetPaths, state.photoExt);
  $('studio-path-hint').textContent = path;
  $('studio-fact-path').textContent = path;
  return path;
}

// iPhones hand the studio HEIC photos, and createImageBitmap refuses those in
// Safari. Anything the browser can display can still be drawn through an <img>,
// so fall back to that rather than refusing the file.
// iPhone photos are HEIC. Safari can draw those straight into a canvas, but
// Chrome, Edge and Android cannot read the format at all, so a HEIC picked there
// fails. Decode it ourselves in that case and hand back the same shape, so the
// photo is cropped and saved as a normal webp like every other one.
const HEIC_FILE = /\.(heic|heif)$/i;
const IMAGE_FILE = /\.(jpe?g|png|webp|heic|heif|avif|gif)$/i;
// A phone does not always label a file: a HEIC dragged off Windows can arrive
// with no type at all, so fall back to the name.
function isImageFile(file) {
  if (!file) return false;
  if ((file.type || '').startsWith('image/')) return true;
  return IMAGE_FILE.test(file.name || '');
}

async function decodeHeicBitmap(file) {
  const module = await import('./assets/libheif-bundle.mjs');
  const createLibheif = module.default || module;
  let libheif = createLibheif();
  if (libheif && typeof libheif.then === 'function') libheif = await libheif;
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(new Uint8Array(await file.arrayBuffer()));
  if (!images.length) throw new Error('there was no photo inside that HEIC');
  const image = images[0];
  const width = image.get_width();
  const height = image.get_height();
  if (!width || !height) throw new Error('that HEIC has no picture in it');
  const frame = await new Promise((resolve, reject) => {
    image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, result => (
      result ? resolve(result) : reject(new Error('that HEIC could not be decoded'))
    ));
  });
  return createImageBitmap(new ImageData(frame.data, width, height));
}

async function loadPhotoSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (context, ...args) => context.drawImage(bitmap, ...args),
        close: () => { if (bitmap.close) bitmap.close(); }
      };
    } catch (error) {
      // Fall through to the element path: HEIC and a few phone formats only
      // decode inside an <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('the file could not be read'));
      element.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('the file could not be read');
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: (context, ...args) => context.drawImage(image, ...args),
      close: () => URL.revokeObjectURL(url)
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (!HEIC_FILE.test(file.name || '') && !/hei[cf]/i.test(file.type || '')) throw error;
    const bitmap = await decodeHeicBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (context, ...args) => context.drawImage(bitmap, ...args),
      close: () => { if (bitmap.close) bitmap.close(); }
    };
  }
}

async function loadPhotoFile(file) {
  const status = $('studio-photo-status');
  if (!file) return;
  if (!isImageFile(file)) {
    setStatus(status, 'That file is not an image. JPG, PNG, HEIC or webp please.', 'error');
    return;
  }
  setStatus(status, 'Reading the photo…');
  try {
    const source = await loadPhotoSource(file);
    state.photo = { source, file };
    if (!$('studio-photo-name').value) {
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      $('studio-photo-name').value = base;
    }
    await renderPreview();
    setStatus(status, 'Photo ready. Check the crop, then save it.');
  } catch (error) {
    state.photo = null;
    setStatus(status, 'That image could not be read in this browser. Try a JPG or PNG version of it.', 'error');
  }
}

async function renderPreview() {
  const frame = $('studio-preview-frame');
  const canvas = $('studio-preview-canvas');
  if (!state.photo) {
    frame.classList.remove('has-image');
    $('studio-fact-size').textContent = '—';
    $('studio-fact-bytes').textContent = '—';
    state.photoBlob = null;
    state.photoExt = 'webp';
    $('studio-photo-submit').disabled = true;
    return;
  }
  const preset = currentPreset();
  const { source } = state.photo;
  const rect = clampCropRect({
    srcWidth: source.width,
    srcHeight: source.height,
    ratio: preset.ratio,
    focusY: preset.focusY
  });
  canvas.width = preset.width;
  canvas.height = preset.height;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  source.draw(context, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
  frame.classList.add('has-image');
  $('studio-fact-size').textContent = `${preset.width} × ${preset.height}`;
  const encoded = await canvasToBlob(canvas, preset.quality);
  state.photoBlob = encoded ? encoded.blob : null;
  state.photoExt = encoded ? encoded.ext : 'webp';
  $('studio-fact-bytes').textContent = encoded ? `${formatBytes(encoded.blob.size)} (${encoded.ext})` : '—';
  updatePathHint();
  $('studio-photo-submit').disabled = !state.canWrite || !encoded;
}

// Safari, on iPad and Mac alike, cannot encode webp from a canvas: it quietly
// hands back a jpeg or png whatever you ask for. So ask for the formats in turn
// and keep whichever one the browser really produced, rather than refusing to
// save at all.
const PHOTO_FORMATS = [
  ['image/webp', 'webp'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png']
];

function canvasToBlob(canvas, quality) {
  return new Promise(resolve => {
    const attempt = index => {
      if (index >= PHOTO_FORMATS.length) {
        resolve(null);
        return;
      }
      const [type, ext] = PHOTO_FORMATS[index];
      canvas.toBlob(blob => {
        if (blob && blob.type === type) {
          resolve({ blob, ext });
          return;
        }
        attempt(index + 1);
      }, type, quality);
    };
    attempt(0);
  });
}

async function uploadPhoto(event) {
  event.preventDefault();
  const status = $('studio-photo-status');
  const button = $('studio-photo-submit');
  if (!state.photo) {
    setStatus(status, 'Pick a photo first.', 'error');
    return;
  }
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be saved.', 'error');
    return;
  }
  const preset = currentPreset();
  const alt = $('studio-photo-alt').value.trim() || $('studio-photo-name').value.trim();
  const caption = $('studio-photo-caption').value.trim();
  const target = $('studio-photo-place').value;

  button.disabled = true;
  setStatus(status, 'Saving to GitHub…');
  try {
    const canvas = $('studio-preview-canvas');
    const encoded = state.photoBlob
      ? { blob: state.photoBlob, ext: state.photoExt }
      : await canvasToBlob(canvas, preset.quality);
    if (!encoded) throw new Error('This browser could not encode the photo.');
    const blob = encoded.blob;
    const path = assetPathFor(preset.key, $('studio-photo-name').value || 'photo', state.assetPaths, encoded.ext);
    const buffer = await blob.arrayBuffer();
    const files = [{ path, base64: encodeBytes(buffer) }];
    const messages = [`Add ${path.split('/').pop()} to the site`];

    let pageChanged = false;
    if (target.startsWith('board:')) {
      const member = target.slice('board:'.length);
      const swap = replaceCardImage(state.indexHtml, member, { path, alt });
      if (!swap.changed) throw new Error(swap.reason || 'That board card could not be updated.');
      state.indexHtml = swap.html;
      files.push({ path: 'index.html', base64: encodeText(swap.html) });
      messages.push(`use it for ${member}`);
      pageChanged = true;
    } else if (target === 'behind:new') {
      const added = addBehindPhotoCard(state.behindHtml, { path, alt, caption });
      if (!added.changed) throw new Error(added.reason || 'The Behind the Waves gallery could not be updated.');
      state.behindHtml = added.html;
      files.push({ path: 'behind-the-waves.html', base64: encodeText(added.html) });
      messages.push('add a photo to the Behind the Waves gallery');
      pageChanged = true;
    } else if (target.startsWith('gallery:')) {
      const [, galleryId, tileIndex] = target.split(':');
      const swap = replaceMosaicTile(state.schoolsHtml, { galleryId, index: Number(tileIndex) }, { path, alt });
      if (!swap.changed) throw new Error(swap.reason || 'That gallery slot could not be updated.');
      state.schoolsHtml = swap.html;
      files.push({ path: 'schools.html', base64: encodeText(swap.html) });
      messages.push(`add it to the ${galleryId.toUpperCase()} gallery`);
      pageChanged = true;
      // The home page teaser shows the first photo of each school gallery, so a
      // gallery save fills its tile in the same commit.
      const lead = leadPhotoFromGallery(new DOMParser().parseFromString(swap.html, 'text/html'), galleryId);
      if (lead && lead.path) {
        const teaser = replaceCommunityTile(state.indexHtml, galleryId, lead);
        if (teaser.changed) {
          state.indexHtml = teaser.html;
          files.push({ path: 'index.html', base64: encodeText(teaser.html) });
          messages.push(`show it on the home page teaser`);
        }
      }
    } else if (target.startsWith('community:')) {
      const key = target.slice('community:'.length);
      const swap = replaceCommunityTile(state.indexHtml, key, { path, alt });
      if (!swap.changed) throw new Error(swap.reason || 'That teaser tile could not be updated.');
      state.indexHtml = swap.html;
      files.push({ path: 'index.html', base64: encodeText(swap.html) });
      messages.push('fill the field notes tile on the home page');
      pageChanged = true;
    } else if (target === 'hero:schools') {
      const swap = setHeroMedia(state.schoolsHtml, { kind: 'photo', path, alt });
      if (!swap.changed) throw new Error(swap.reason || 'The schools page hero could not be updated.');
      state.schoolsHtml = swap.html;
      files.push({ path: 'schools.html', base64: encodeText(swap.html) });
      messages.push('set the photo in the schools page hero');
      pageChanged = true;
    }

    if (alt || caption) {
      const payload = normalizeContent(state.working);
      payload.media = payload.media || {};
      payload.media[path] = { alt, ...(caption ? { caption } : {}) };
      files.push({ path: CONTENT_PATH, base64: encodeText(JSON.stringify(payload, null, 2) + '\n') });
      state.working = payload;
    }

    if (pageChanged) {
      const bump = bumpServiceWorkerCache(state.swSource);
      if (bump.changed) {
        state.swSource = bump.source;
        files.push({ path: 'sw.js', base64: encodeText(bump.source) });
      }
    }

    const result = await commitFiles(files, `Update the site from Board Studio: ${messages.join(', ')}`);
    state.assetPaths.push(path);
    setStatus(status, `Saved as ${path}. `, 'good', [commitLink(result.sha), ' The live site updates in about a minute.']);
    state.photo = null;
    $('studio-photo-file').value = '';
    $('studio-photo-name').value = '';
    $('studio-photo-alt').value = '';
    $('studio-photo-caption').value = '';
    $('studio-photo-place').value = '';
    $('studio-preview-frame').classList.remove('has-image');
    $('studio-fact-size').textContent = '—';
    $('studio-fact-bytes').textContent = '—';
    $('studio-photo-submit').disabled = true;
    state.photoBlob = null;
    state.photoExt = 'webp';
    await loadRepoState();
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The photo was not saved: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

// ---------- header links ----------

function renderNav() {
  const list = $('studio-nav-list');
  if (!list) return;
  list.replaceChildren();
  if (!state.working) return;
  if (!Array.isArray(state.working.nav) || !state.working.nav.length) {
    state.working.nav = normalizeNav(NAV_LINKS);
  }
  state.working.nav.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'studio-nav-row';

    const slot = document.createElement('span');
    slot.className = 'studio-nav-slot';
    slot.textContent = `${String(index + 1).padStart(2, '0')} · ${NAV_SLOTS[item.key] || 'Link'}`;
    row.append(slot);

    const grid = document.createElement('div');
    grid.className = 'studio-field-grid';

    const labelField = document.createElement('label');
    labelField.innerHTML = '<span class="studio-inline-label">Label</span>';
    const labelInput = document.createElement('input');
    labelInput.className = 'studio-input';
    labelInput.type = 'text';
    labelInput.maxLength = 40;
    labelInput.value = item.label;
    labelInput.addEventListener('input', () => {
      state.working.nav[index] = { ...state.working.nav[index], label: labelInput.value };
      setStatus($('studio-header-status'), 'Unsaved changes.');
    });
    labelField.append(labelInput);

    const targetField = document.createElement('label');
    targetField.innerHTML = '<span class="studio-inline-label">Goes to</span>';
    const targetInput = document.createElement('input');
    targetInput.className = 'studio-input';
    targetInput.type = 'text';
    targetInput.spellcheck = false;
    targetInput.value = item.href;
    targetInput.addEventListener('input', () => {
      state.working.nav[index] = { ...state.working.nav[index], href: targetInput.value };
      setStatus($('studio-header-status'), 'Unsaved changes.');
    });
    targetField.append(targetInput);

    grid.append(labelField, targetField);
    row.append(grid);
    list.append(row);
  });
}

async function saveHeader() {
  const status = $('studio-header-status');
  const button = $('studio-save-header');
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be saved.', 'error');
    return;
  }
  const nav = normalizeNav(state.working && state.working.nav ? state.working.nav : []);
  const badTarget = nav.find(item => !validateNavHref(item.href));
  if (badTarget) {
    setStatus(status, `That target is not allowed: ${badTarget.href}. Use #section, a page name, or an https link.`, 'error');
    return;
  }
  const badLabel = nav.find(item => !item.label.trim());
  if (badLabel) {
    setStatus(status, 'Every link needs a label.', 'error');
    return;
  }
  button.disabled = true;
  setStatus(status, 'Saving to GitHub…');
  try {
    const payload = normalizeContent(state.working);
    payload.nav = nav;
    const check = validateContent(payload);
    if (!check.ok) throw new Error(check.errors.join(' '));
    const json = JSON.stringify(payload, null, 2) + '\n';
    const result = await commitFiles([{ path: CONTENT_PATH, base64: encodeText(json) }], buildCommitMessage('header'));
    state.working = payload;
    state.saved = payload;
    setStatus(status, 'Saved. ', 'good', [commitLink(result.sha), ' The header updates on every page in about a minute.']);
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The header was not saved: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

// ---------- card galleries ----------

// Every card container on the site, with the page it lives in. Each card inside
// is its own gallery.
const CARD_COLLECTIONS = [
  { page: 'behind-the-waves.html', id: 'behind-cards', label: 'Behind the Waves' }
];

function cardCollections() {
  const list = [...CARD_COLLECTIONS];
  (state.galleries || []).forEach(gallery => {
    list.push({ page: 'schools.html', id: `${gallery.id}-cards`, label: `Schools · ${gallery.title}` });
  });
  return list;
}

const selectedCollection = () => cardCollections().find(item => `${item.page}#${item.id}` === state.galleryTarget) || null;

const pageSource = page => (page === 'index.html' ? state.indexHtml : page === 'schools.html' ? state.schoolsHtml : state.behindHtml) || '';

const galleryHtml = () => {
  if (state.galleryHtml) return state.galleryHtml;
  const collection = selectedCollection();
  return collection ? pageSource(collection.page) : '';
};

function renderGalleryManager() {
  const sectionSelect = $('studio-gallery-target');
  const cardSelect = $('studio-gallery-card');
  const list = $('studio-gallery-list');
  const note = $('studio-gallery-note');
  if (!sectionSelect || !cardSelect || !list) return;

  const collections = cardCollections();
  if (sectionSelect.dataset.built !== String(collections.length)) {
    sectionSelect.replaceChildren();
    collections.forEach(item => {
      const option = document.createElement('option');
      option.value = `${item.page}#${item.id}`;
      option.textContent = item.label;
      sectionSelect.append(option);
    });
    sectionSelect.dataset.built = String(collections.length);
  }
  if (!state.galleryTarget) state.galleryTarget = sectionSelect.value || '';
  sectionSelect.value = state.galleryTarget;
  const collection = selectedCollection();
  if (!collection) {
    list.replaceChildren();
    if (note) note.textContent = 'Pick a section to see its cards.';
    return;
  }

  const cards = readCardGalleries(galleryHtml(), collection.id);
  cardSelect.replaceChildren();
  cards.forEach((card, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `${card.label} · ${card.caption || 'card'} (${card.photos.length})`;
    cardSelect.append(option);
  });
  if (!cards.length) {
    list.replaceChildren();
    if (note) note.textContent = 'This section has no cards yet.';
    return;
  }
  if (state.galleryCard >= cards.length) state.galleryCard = 0;
  cardSelect.value = String(state.galleryCard);
  const card = cards[state.galleryCard];
  const room = Math.max(0, CARD_LIMITS.maxPhotos - card.photos.length);

  releaseStalePreviewUrls();
  list.replaceChildren();
  state.galleryQueue.forEach((file, index) => {
    const fits = index < room;
    const row = document.createElement('div');
    row.className = 'studio-gallery-row is-queued' + (fits ? '' : ' is-over');
    const slot = document.createElement('span');
    slot.className = 'studio-gallery-slot';
    slot.textContent = 'New';
    row.append(slot);
    const image = document.createElement('img');
    image.src = queuePreviewUrl(file);
    image.alt = '';
    row.append(image);
    const name = document.createElement('span');
    name.className = 'studio-gallery-name';
    const preview = galleryPreviewUrls.get(file);
    const reading = preview === undefined ? ' · reading the photo…' : '';
    const unreadable = preview === '' ? ' · this one cannot be read' : '';
    name.textContent = `${file.name} · ${formatBytes(file.size)}${reading}${unreadable}${fits ? '' : ' · no room on this card'}`;
    row.append(name);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `Remove ${file.name} from this batch`);
    remove.addEventListener('click', () => {
      state.galleryQueue = state.galleryQueue.filter(item => item !== file);
      renderGalleryManager();
    });
    row.append(remove);
    list.append(row);
  });

  card.photos.forEach((photo, index) => {
    const row = document.createElement('div');
    row.className = 'studio-gallery-row';
    const slot = document.createElement('span');
    slot.className = 'studio-gallery-slot';
    slot.textContent = String(index + 1).padStart(2, '0');
    row.append(slot);
    const image = document.createElement('img');
    image.src = photo.path;
    image.alt = '';
    row.append(image);
    const name = document.createElement('span');
    name.className = 'studio-gallery-name';
    name.textContent = `${photo.alt || card.caption} · ${photo.path.split('/').pop()}`;
    row.append(name);

    const up = document.createElement('button');
    up.type = 'button';
    up.textContent = '↑';
    up.setAttribute('aria-label', 'Show this photo earlier');
    up.disabled = index === 0;
    up.addEventListener('click', () => {
      const moved = moveCardPhoto(galleryHtml(), collection.id, state.galleryCard, index, index - 1);
      if (moved.changed) { state.galleryHtml = moved.html; renderGalleryManager(); }
    });
    const down = document.createElement('button');
    down.type = 'button';
    down.textContent = '↓';
    down.setAttribute('aria-label', 'Show this photo later');
    down.disabled = index === card.photos.length - 1;
    down.addEventListener('click', () => {
      const moved = moveCardPhoto(galleryHtml(), collection.id, state.galleryCard, index, index + 1);
      if (moved.changed) { state.galleryHtml = moved.html; renderGalleryManager(); }
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', 'Remove this photo');
    remove.addEventListener('click', () => {
      const gone = removeCardPhoto(galleryHtml(), collection.id, state.galleryCard, index);
      if (gone.changed) { state.galleryHtml = gone.html; renderGalleryManager(); }
    });
    row.append(up, down, remove);
    list.append(row);
  });

  if (note) {
    const queued = state.galleryQueue.length;
    const over = Math.max(0, queued - room);
    if (over > 0) {
      note.textContent = `${queued} photos picked, but this card has room for ${room} more. Take ${over} out of the batch, or pick another card, before saving.`;
    } else if (queued) {
      note.textContent = `${queued} photo${queued === 1 ? '' : 's'} ready to add to "${card.caption || card.label}". ${card.photos.length} there now, room for ${room} more. Check the previews above, then press Save gallery.`;
    } else {
      note.textContent = `${collection.label} · ${card.label} "${card.caption || 'card'}" holds ${card.photos.length} of ${CARD_LIMITS.maxPhotos} photos. They change one at a time on the page and open together when someone taps the card.`;
    }
    const saveButton = $('studio-gallery-save');
    if (saveButton && !state.gallerySaving) saveButton.disabled = over > 0;
  }
}

async function cropPhotoForGallery(file, preset) {
  const source = await loadPhotoSource(file);
  try {
    const rect = clampCropRect({ srcWidth: source.width, srcHeight: source.height, ratio: preset.ratio, focusY: preset.focusY });
    const canvas = document.createElement('canvas');
    canvas.width = preset.width;
    canvas.height = preset.height;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    source.draw(context, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas, preset.quality);
  } finally {
    source.close();
  }
}

// Thumbnails for the photos waiting to be saved, so every one of them can be
// seen before anything is committed.
const galleryPreviewUrls = new Map();
const galleryPreviewBusy = new Set();

// A HEIC cannot be shown by any browser but Safari, so the thumbnail for one is
// drawn from the decoded photo instead of the raw file.
async function makeHeicThumbnail(file) {
  const source = await loadPhotoSource(file);
  try {
    const width = 320;
    const height = 240;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    const scale = Math.max(width / source.width, height / source.height);
    const drawWidth = source.width * scale;
    const drawHeight = source.height * scale;
    source.draw(context, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    const encoded = await canvasToBlob(canvas, 0.8);
    if (encoded) return URL.createObjectURL(encoded.blob);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return png ? URL.createObjectURL(png) : '';
  } finally {
    source.close();
  }
}

function queuePreviewUrl(file) {
  if (galleryPreviewUrls.has(file)) return galleryPreviewUrls.get(file);
  if (HEIC_FILE.test(file.name || '') || /hei[cf]/i.test(file.type || '')) {
    if (!galleryPreviewBusy.has(file)) {
      galleryPreviewBusy.add(file);
      makeHeicThumbnail(file)
        .then(url => { galleryPreviewUrls.set(file, url); renderGalleryManager(); })
        .catch(() => { galleryPreviewUrls.set(file, ''); renderGalleryManager(); });
    }
    return '';
  }
  const url = URL.createObjectURL(file);
  galleryPreviewUrls.set(file, url);
  return url;
}
function releaseStalePreviewUrls() {
  galleryPreviewUrls.forEach((url, file) => {
    if (!state.galleryQueue.includes(file)) {
      if (url) URL.revokeObjectURL(url);
      galleryPreviewUrls.delete(file);
    }
  });
}

async function saveGallery() {
  const status = $('studio-gallery-status');
  const button = $('studio-gallery-save');
  const collection = selectedCollection();
  if (!collection) {
    setStatus(status, 'Pick a section first.', 'error');
    return;
  }
  const changedHtml = galleryHtml() !== pageSource(collection.page);
  if (!state.galleryQueue.length && !changedHtml) {
    setStatus(status, 'Nothing to save yet: add photos, or reorder and remove the ones there.', 'error');
    return;
  }
  const cards = readCardGalleries(galleryHtml(), collection.id);
  const chosen = cards[state.galleryCard];
  const room = chosen ? Math.max(0, CARD_LIMITS.maxPhotos - chosen.photos.length) : 0;
  if (state.galleryQueue.length > room) {
    setStatus(status, `This card has room for ${room} more photo${room === 1 ? '' : 's'} and ${state.galleryQueue.length} are waiting. Take some out of the batch first.`, 'error');
    return;
  }
  button.disabled = true;
  state.gallerySaving = true;
  setStatus(status, 'Saving to GitHub…');
  try {
    const preset = IMAGE_PRESETS.wide;
    let html = galleryHtml();
    const files = [];
    const added = [];
    const failed = [];
    const batch = state.galleryQueue.slice();
    let step = 0;
    for (const file of batch) {
      step += 1;
      setStatus(status, `Preparing photo ${step} of ${batch.length}: ${file.name}…`);
      try {
        if (!isImageFile(file)) throw new Error('that file is not an image');
        const encoded = await cropPhotoForGallery(file, preset);
        if (!encoded) throw new Error('this browser could not encode it');
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'photo';
        const path = assetPathFor('wide', name, state.assetPaths.concat(added), encoded.ext);
        const result = addCardPhoto(html, collection.id, state.galleryCard, { path, alt: name });
        if (!result.changed) throw new Error(result.reason || 'that card is full');
        html = result.html;
        files.push({ path, base64: encodeBytes(await encoded.blob.arrayBuffer()) });
        added.push(path);
      } catch (error) {
        failed.push(`${file.name} (${error.message})`);
      }
    }
    if (batch.length && !added.length) {
      const why = failed.length ? `Nothing was added. ${failed.join(', ')}.` : 'Nothing was added.';
      setStatus(status, why, 'error');
      return;
    }
    files.push({ path: collection.page, base64: encodeText(html) });
    const bump = bumpServiceWorkerCache(state.swSource);
    if (bump.changed) files.push({ path: 'sw.js', base64: encodeText(bump.source) });
    const photos = added.length;
    const summary = photos
      ? `${photos} photo${photos === 1 ? '' : 's'} on ${collection.label}`
      : `Photo order on ${collection.label}`;
    const result = await commitFiles(files, buildCommitMessage(summary));
    const skipped = failed.length ? ` ${failed.length} left out: ${failed.join(', ')}.` : '';
    setStatus(status, photos
      ? `Saved. ${photos} photo${photos === 1 ? '' : 's'} added.${skipped} `
      : `Saved. The new photo order is live.${skipped} `, failed.length ? 'error' : 'good', [commitLink(result.sha), ' The live site updates in about a minute.']);
    state.galleryQueue = [];
    $('studio-gallery-files').value = '';
    await loadRepoState();
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The gallery was not saved: ${error.message}`, 'error');
  } finally {
    state.gallerySaving = false;
    button.disabled = false;
    renderGalleryManager();
  }
}

// ---------- videos ----------

const videoWhere = () => $('studio-video-where').value;
const videoSource = () => $('studio-video-source').value;

const VIDEO_PAGE = {
  hero: 'index.html',
  gallery: 'behind-the-waves.html',
  'schools-hero': 'schools.html'
};

function videoPageName() {
  return VIDEO_PAGE[videoWhere()] || 'behind-the-waves.html';
}

function videoTargetPath() {
  const scope = videoWhere() === 'hero' ? 'hero' : 'gallery';
  return videoAssetPathFor(scope, $('studio-video-name').value || 'clip', state.assetPaths);
}

function updateVideoUi() {
  const source = videoSource();
  $('studio-video-file-row').hidden = source !== 'file';
  $('studio-video-url-row').hidden = source !== 'youtube';
  const path = videoTargetPath();
  const where = videoWhere();
  $('studio-video-path-hint').textContent = source === 'youtube'
    ? `No file is saved. The link goes into ${videoPageName()}.`
    : path;
  $('studio-fact-video-path').textContent = source === 'youtube'
    ? `${videoPageName()} · YouTube link`
    : path;
  const ready = source === 'youtube'
    ? Boolean(parseYouTubeId($('studio-video-url').value))
    : Boolean(state.video && state.video.file);
  $('studio-video-submit').disabled = !state.canWrite || !ready;
}

function renderVideoPreview() {
  const frame = $('studio-video-preview');
  const empty = $('studio-video-empty');
  frame.querySelectorAll('video, iframe').forEach(node => node.remove());
  $('studio-fact-video-length').textContent = '—';
  $('studio-fact-video-bytes').textContent = '—';

  if (videoSource() === 'youtube') {
    const id = parseYouTubeId($('studio-video-url').value);
    $('studio-video-url-hint').textContent = id
      ? `YouTube video ${id} recognised.`
      : 'Any normal YouTube link works. It plays muted and looped, without controls.';
    if (!id) {
      empty.hidden = false;
      frame.classList.remove('has-image');
      updateVideoUi();
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.src = youtubeEmbedUrl(id);
    iframe.title = 'YouTube preview';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.setAttribute('allowfullscreen', '');
    frame.append(iframe);
    empty.hidden = true;
    frame.classList.add('has-image');
    $('studio-fact-video-length').textContent = 'from YouTube';
    $('studio-fact-video-bytes').textContent = 'no file saved';
    updateVideoUi();
    return;
  }

  if (!state.video || !state.video.file) {
    empty.hidden = false;
    frame.classList.remove('has-image');
    updateVideoUi();
    return;
  }
  const video = document.createElement('video');
  video.src = state.video.url;
  video.muted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.controls = true;
  video.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(video.duration)) {
      $('studio-fact-video-length').textContent = `${Math.round(video.duration)}s`;
    }
  });
  frame.append(video);
  empty.hidden = true;
  frame.classList.add('has-image');
  $('studio-fact-video-bytes').textContent = formatBytes(state.video.file.size);
  updateVideoUi();
}

function loadVideoFile(file) {
  const status = $('studio-video-status');
  if (!file) return;
  if (!VIDEO_LIMITS.types.includes(file.type)) {
    setStatus(status, 'That file is not an mp4 or webm. Export it as mp4 and try again.', 'error');
    return;
  }
  if (file.size > VIDEO_LIMITS.maxBytes) {
    setStatus(status, `That video is ${formatBytes(file.size)}. Keep it under ${formatBytes(VIDEO_LIMITS.maxBytes)} so the save stays reliable.`, 'error');
    return;
  }
  if (state.video && state.video.url) URL.revokeObjectURL(state.video.url);
  state.video = { file, url: URL.createObjectURL(file) };
  if (!$('studio-video-name').value) {
    $('studio-video-name').value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  }
  setStatus(status, 'Video ready. Check it, then save it.');
  renderVideoPreview();
}

function resetVideoForm() {
  if (state.video && state.video.url) URL.revokeObjectURL(state.video.url);
  state.video = null;
  $('studio-video-file').value = '';
  $('studio-video-url').value = '';
  $('studio-video-name').value = '';
  $('studio-video-alt').value = '';
  renderVideoPreview();
}

async function saveVideo(event) {
  event.preventDefault();
  const status = $('studio-video-status');
  const button = $('studio-video-submit');
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be saved.', 'error');
    return;
  }
  const where = videoWhere();
  const source = videoSource();
  const alt = $('studio-video-alt').value.trim() || $('studio-video-name').value.trim() || 'MarineXperts video';
  const files = [];
  const messages = [];
  let path = null;
  let youtubeId = null;

  if (source === 'youtube') {
    youtubeId = parseYouTubeId($('studio-video-url').value);
    if (!youtubeId) {
      setStatus(status, 'That is not a YouTube link I recognise. Paste the full link from the address bar.', 'error');
      return;
    }
  } else {
    if (!state.video || !state.video.file) {
      setStatus(status, 'Pick an mp4 first.', 'error');
      return;
    }
    path = videoTargetPath();
    const buffer = await state.video.file.arrayBuffer();
    files.push({ path, base64: encodeBytes(buffer) });
    messages.push(`add ${path.split('/').pop()}`);
  }

  button.disabled = true;
  setStatus(status, 'Saving to GitHub…');
  try {
    if (where === 'hero') {
      const swap = replaceHeroVideo(state.indexHtml, { kind: youtubeId ? 'youtube' : 'file', path, youtubeId, alt });
      if (!swap.changed) throw new Error(swap.reason || 'The welcome video could not be updated.');
      state.indexHtml = swap.html;
      files.push({ path: 'index.html', base64: encodeText(swap.html) });
      messages.push(youtubeId ? 'use a YouTube link as the welcome video' : 'use it as the welcome video');
    } else if (where === 'schools-hero') {
      const swap = setHeroMedia(state.schoolsHtml, { kind: youtubeId ? 'youtube' : 'file', path, youtubeId, alt });
      if (!swap.changed) throw new Error(swap.reason || 'The schools page hero could not be updated.');
      state.schoolsHtml = swap.html;
      files.push({ path: 'schools.html', base64: encodeText(swap.html) });
      messages.push('set the video in the schools page hero');
    } else {
      const added = addVideoCard(state.behindHtml, { kind: youtubeId ? 'youtube' : 'file', path, youtubeId, alt, name: $('studio-video-name').value.trim() });
      if (!added.changed) throw new Error(added.reason || 'The gallery could not be updated.');
      state.behindHtml = added.html;
      files.push({ path: 'behind-the-waves.html', base64: encodeText(added.html) });
      messages.push(youtubeId ? 'add a YouTube video to the gallery' : 'add it to the video gallery');
    }

    const bump = bumpServiceWorkerCache(state.swSource);
    if (bump.changed) {
      state.swSource = bump.source;
      files.push({ path: 'sw.js', base64: encodeText(bump.source) });
    }

    const result = await commitFiles(files, `Update the site from Board Studio: ${messages.join(', ')}`);
    if (path) state.assetPaths.push(path);
    setStatus(status, where === 'hero' ? 'Saved. ' : 'Added. ', 'good', [commitLink(result.sha), ' The live site updates in about a minute.']);
    resetVideoForm();
    await loadRepoState();
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The video was not saved: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

// ---------- announcements ----------

function formatAnnouncementDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'undated';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function loadAnnouncementFile(file) {
  const note = $('studio-announcement-file-note');
  state.announcementFile = file || null;
  if (!file) {
    note.textContent = 'Nothing attached yet.';
    return;
  }
  const kind = announcementKind(file);
  note.textContent = `${file.name} · ${formatBytes(file.size)} · saves as ${kind}`;
}

// Photos go through the same canvas path as the rest of the studio: HEIC from an
// iPhone is decoded, everything is drawn down to 1600px wide and encoded to webp
// (or jpeg where the browser refuses webp).
async function prepareAnnouncementPhoto(file) {
  const source = await loadPhotoSource(file);
  const scale = Math.min(1, ANNOUNCEMENT_LIMITS.imageWidth / Math.max(1, source.width));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  source.draw(context, 0, 0, source.width, source.height, 0, 0, width, height);
  source.close();
  const encoded = await canvasToBlob(canvas, ANNOUNCEMENT_LIMITS.imageQuality);
  if (!encoded) throw new Error('this browser could not convert the photo. Try a JPG version of it');
  return encoded;
}

function resetAnnouncementForm() {
  state.announcementFile = null;
  $('studio-announcement-title').value = '';
  $('studio-announcement-body').value = '';
  $('studio-announcement-caption').value = '';
  $('studio-announcement-file').value = '';
  $('studio-announcement-file-note').textContent = 'Nothing attached yet.';
}

function renderAnnouncements() {
  const list = $('studio-announcement-list');
  const count = $('studio-announcement-count');
  if (!list || !count) return;
  list.replaceChildren();
  if (!state.announcements.length) {
    count.textContent = 'Nothing published yet. The members portal shows an empty state until the first one goes up.';
    return;
  }
  count.textContent = `${state.announcements.length} published. The newest sits at the top of the members portal.`;
  state.announcements.forEach(entry => {
    const row = document.createElement('article');
    row.className = 'studio-announcement-row';

    const head = document.createElement('div');
    head.className = 'studio-announcement-head';
    const title = document.createElement('strong');
    title.textContent = entry.title;
    const date = document.createElement('span');
    date.textContent = formatAnnouncementDate(entry.date);
    head.append(title, date);

    const body = document.createElement('p');
    body.className = 'studio-announcement-body';
    body.textContent = entry.body;

    row.append(head, body);

    const media = entry.media || [];
    if (media.length) {
      const note = document.createElement('p');
      note.className = 'studio-announcement-media';
      note.textContent = media.map(item => `${item.type} · ${item.name || String(item.path).split('/').pop()}`).join('  ·  ');
      row.append(note);
    }

    const actions = document.createElement('div');
    actions.className = 'studio-announcement-actions';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'studio-button studio-button-quiet';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => deleteAnnouncement(entry.id));
    actions.append(remove);
    row.append(actions);

    list.append(row);
  });
}

async function saveAnnouncement(event) {
  event.preventDefault();
  const status = $('studio-announcement-status');
  const button = $('studio-announcement-submit');
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be published.', 'error');
    return;
  }
  const title = $('studio-announcement-title').value.trim();
  const body = $('studio-announcement-body').value.trim();
  const caption = $('studio-announcement-caption').value.trim();
  if (!title) {
    setStatus(status, 'Give the announcement a title.', 'error');
    return;
  }
  if (!body) {
    setStatus(status, 'Write the message members will read.', 'error');
    return;
  }

  const file = state.announcementFile;
  button.disabled = true;
  setStatus(status, file ? 'Preparing the attachment…' : 'Publishing…');

  try {
    const files = [];
    const media = [];
    if (file) {
      const kind = announcementKind(file);
      if (kind === 'photo') {
        const prepared = await prepareAnnouncementPhoto(file);
        const path = announcementAssetPath(title, file.name, prepared.ext, state.assetPaths);
        files.push({ path, base64: encodeBytes(await prepared.blob.arrayBuffer()) });
        media.push({ type: 'photo', path, caption, name: file.name });
      } else {
        const limit = kind === 'video' ? ANNOUNCEMENT_LIMITS.videoBytes : ANNOUNCEMENT_LIMITS.fileBytes;
        if (file.size > limit) {
          throw new Error(`that attachment is ${formatBytes(file.size)}. Keep it under ${formatBytes(limit)} so the save stays reliable.`);
        }
        if (kind === 'video' && !VIDEO_LIMITS.types.includes(file.type)) {
          throw new Error('that video is not an mp4 or webm. Export it as mp4 and try again.');
        }
        const path = announcementAssetPath(title, file.name, fileExtension(file), state.assetPaths);
        files.push({ path, base64: encodeBytes(await file.arrayBuffer()) });
        media.push({ type: kind, path, caption, name: file.name, bytes: file.size, mime: file.type || '' });
      }
    }

    const entry = {
      id: newAnnouncementId(),
      title,
      body,
      date: new Date().toISOString(),
      media,
      notifiedAt: null
    };
    const next = [entry, ...state.announcements];
    files.push({ path: ANNOUNCEMENTS_PATH, base64: encodeText(announcementJson(next)) });

    setStatus(status, 'Publishing to GitHub…');
    const result = await commitFiles(files, `Publish an announcement from Board Studio: ${title}`);
    state.announcements = normalizeAnnouncements(next);
    media.forEach(item => state.assetPaths.push(item.path));
    renderAnnouncements();
    resetAnnouncementForm();
    setStatus(status, 'Published. ', 'good', [commitLink(result.sha), ' The members portal picks it up on the next load. The live site updates in about a minute.']);
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The announcement was not published: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

async function deleteAnnouncement(id) {
  const entry = state.announcements.find(item => item.id === id);
  const status = $('studio-announcement-status');
  if (!entry) return;
  if (!state.canWrite) {
    setStatus(status, 'This token cannot write to the repository, so nothing can be deleted.', 'error');
    return;
  }
  if (!window.confirm(`Delete “${entry.title}”? It disappears from the members portal.`)) return;

  const next = state.announcements.filter(item => item.id !== id);
  const files = [{ path: ANNOUNCEMENTS_PATH, base64: encodeText(announcementJson(next)) }];
  // Take the attachment with it, unless another announcement still points at it.
  const stillUsed = new Set(next.flatMap(item => (item.media || []).map(media => media.path)));
  (entry.media || []).forEach(media => {
    if (media.path && !stillUsed.has(media.path)) files.push({ path: media.path, delete: true });
  });

  setStatus(status, 'Deleting…');
  try {
    const result = await commitFiles(files, `Delete an announcement from Board Studio: ${entry.title}`);
    state.announcements = normalizeAnnouncements(next);
    renderAnnouncements();
    setStatus(status, 'Deleted. ', 'good', [commitLink(result.sha), ' The members portal drops it on the next load.']);
  } catch (error) {
    if (sessionEnded(error)) return;
    setStatus(status, error instanceof ApiError ? error.message : `The announcement was not deleted: ${error.message}`, 'error');
  }
}

// ---------- wiring ----------

function wire() {
  $('studio-signin-form').addEventListener('submit', event => {
    event.preventDefault();
    signIn($('studio-token').value).catch(error => {
      setStatus($('studio-signin-status'), `Sign-in failed: ${error.message}`, 'error');
    });
  });

  $('studio-signout').addEventListener('click', signOut);

  document.querySelectorAll('.studio-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.studio-tab').forEach(other => other.classList.toggle('is-active', other === tab));
      document.querySelectorAll('.studio-panel').forEach(panel => {
        panel.hidden = panel.id !== `panel-${tab.dataset.panel}`;
      });
      if (tab.dataset.panel === 'videos') renderVideoPreview();
      if (tab.dataset.panel === 'announcements') renderAnnouncements();
      // On a phone the tab strip scrolls sideways; bring the chosen tab into view.
      if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });

  $('studio-save-content').addEventListener('click', saveContent);
  $('studio-save-header').addEventListener('click', saveHeader);

  $('studio-video-where').addEventListener('change', () => { updateVideoUi(); renderVideoPreview(); });
  $('studio-video-source').addEventListener('change', () => { renderVideoPreview(); });
  $('studio-video-url').addEventListener('input', () => { renderVideoPreview(); });
  $('studio-video-name').addEventListener('input', updateVideoUi);
  $('studio-video-form').addEventListener('submit', saveVideo);

  const videoInput = $('studio-video-file');
  videoInput.addEventListener('change', () => loadVideoFile(videoInput.files && videoInput.files[0]));

  const videoDrop = $('studio-video-drop');
  ['dragenter', 'dragover'].forEach(type => videoDrop.addEventListener(type, event => {
    event.preventDefault();
    videoDrop.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(type => videoDrop.addEventListener(type, event => {
    event.preventDefault();
    videoDrop.classList.remove('is-over');
  }));
  videoDrop.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (file) loadVideoFile(file);
  });

  $('studio-announcement-form').addEventListener('submit', saveAnnouncement);

  const announcementInput = $('studio-announcement-file');
  announcementInput.addEventListener('change', () => {
    loadAnnouncementFile(announcementInput.files && announcementInput.files[0]);
  });

  const announcementDrop = $('studio-announcement-drop');
  ['dragenter', 'dragover'].forEach(type => announcementDrop.addEventListener(type, event => {
    event.preventDefault();
    announcementDrop.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(type => announcementDrop.addEventListener(type, event => {
    event.preventDefault();
    announcementDrop.classList.remove('is-over');
  }));
  announcementDrop.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (file) loadAnnouncementFile(file);
  });

  const fileInput = $('studio-photo-file');
  fileInput.addEventListener('change', () => {
    const picked = fileInput.files || [];
    // Never drop a multi-pick silently: say what happened and where several
    // photos at once belong.
    const note = picked.length > 1
      ? `That was ${picked.length} photos. This form saves one at a time, so it took the first. To put several on one card, use "Photos in a section" below.`
      : '';
    loadPhotoFile(picked[0]).then(() => {
      if (note) setStatus($('studio-photo-status'), note, 'error');
    });
  });

  const drop = $('studio-drop');
  ['dragenter', 'dragover'].forEach(type => drop.addEventListener(type, event => {
    event.preventDefault();
    drop.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(type => drop.addEventListener(type, event => {
    event.preventDefault();
    drop.classList.remove('is-over');
  }));
  drop.addEventListener('drop', event => {
    const dropped = event.dataTransfer?.files || [];
    const file = dropped[0];
    if (!file) return;
    // Dropping a handful of photos here used to keep the first and quietly throw
    // the rest away. Say so, and point at the form that takes several.
    const note = dropped.length > 1
      ? `You dropped ${dropped.length} photos. This form saves one, so it took the first. To put several on one card, use "Photos in a section" below.`
      : '';
    loadPhotoFile(file).then(() => {
      if (note) setStatus($('studio-photo-status'), note, 'error');
    });
  });

  $('studio-photo-name').addEventListener('input', updatePathHint);
  $('studio-photo-form').addEventListener('submit', uploadPhoto);

  $('studio-gallery-target').addEventListener('change', event => {
    state.galleryTarget = event.target.value;
    state.galleryCard = 0;
    state.galleryHtml = null;
    state.galleryQueue = [];
    $('studio-gallery-files').value = '';
    setStatus($('studio-gallery-status'), '');
    renderGalleryManager();
  });
  $('studio-gallery-card').addEventListener('change', event => {
    state.galleryCard = Number(event.target.value) || 0;
    state.galleryQueue = [];
    $('studio-gallery-files').value = '';
    setStatus($('studio-gallery-status'), '');
    renderGalleryManager();
  });
  const galleryInput = $('studio-gallery-files');
  const queueGalleryFiles = files => {
    const picked = [...files];
    const incoming = picked.filter(file => isImageFile(file));
    const rejected = picked.length - incoming.length;
    const seen = new Set(state.galleryQueue.map(file => `${file.name}|${file.size}|${file.lastModified}`));
    const fresh = incoming.filter(file => {
      const key = `${file.name}|${file.size}|${file.lastModified}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    state.galleryQueue = state.galleryQueue.concat(fresh);
    renderGalleryManager();
    const status = $('studio-gallery-status');
    const skipped = rejected
      ? ` ${rejected} file${rejected === 1 ? ' was' : 's were'} not an image and ${rejected === 1 ? 'was' : 'were'} left out.`
      : '';
    if (!state.galleryQueue.length) {
      setStatus(status, skipped.trim(), 'error');
      return;
    }
    if (!fresh.length) {
      setStatus(status, `Those photos are already in the batch. ${state.galleryQueue.length} waiting to save.${skipped}`, skipped ? 'error' : 'good');
      return;
    }
    setStatus(status, `${fresh.length} photo${fresh.length === 1 ? '' : 's'} added to the batch, ${state.galleryQueue.length} waiting to save.${skipped}`, skipped ? 'error' : 'good');
  };
  galleryInput.addEventListener('change', () => queueGalleryFiles(galleryInput.files || []));
  const galleryDrop = $('studio-gallery-drop');
  ['dragenter', 'dragover'].forEach(type => galleryDrop.addEventListener(type, event => {
    event.preventDefault();
    galleryDrop.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(type => galleryDrop.addEventListener(type, event => {
    event.preventDefault();
    galleryDrop.classList.remove('is-over');
  }));
  galleryDrop.addEventListener('drop', event => {
    const files = event.dataTransfer?.files;
    if (files && files.length) queueGalleryFiles(files);
  });
  $('studio-gallery-save').addEventListener('click', saveGallery);

  const stored = readStoredToken();
  if (stored) {
    state.token = stored;
    setStatus($('studio-signin-status'), 'Restoring your session…');
    signIn(stored).catch(() => {
      clearStoredToken();
      state.token = '';
      setStatus($('studio-signin-status'), 'The saved token is no longer valid. Paste a new one.', 'error');
    });
  }
}

wire();
