// Shared content model for the MarineXperts site.
// Used by site-content.js on the public pages and by the Board Studio dashboard.

export const CONTENT_PATH = 'assets/site-content.json';

// The editable set stays small on purpose: headings, intro paragraphs, order.
// Each entry names the section root and the elements that hold its text.
export const SECTIONS = [
  { key: 'hero', label: 'Hero', root: '#top', heading: 'h1', body: '.hero-lede', bodyMode: 'text' },
  { key: 'campaign', label: 'Current campaign', root: '.campaign-impact', heading: '#campaign-title', body: null },
  { key: 'intro', label: 'Who we are', root: '#mission', heading: '.intro-body > h2', body: '.intro-body > div > p', bodyMode: 'first-paragraph' },
  { key: 'journey', label: 'Our journey', root: '#journey', heading: '.journey-heading h2', body: '.journey-heading > p', bodyMode: 'text' },
  { key: 'vehicles', label: 'Our ROVs', root: '#vehicles', heading: '.section-head h2', body: '.section-head > p', bodyMode: 'keep-children' },
  { key: 'recognition', label: 'Recognition', root: '.recognition', heading: '.recognition-top h2', body: '.recognition-top > p', bodyMode: 'text' },
  { key: 'school-visits', label: 'School visits', root: '#school-visits', heading: '.school-teaser-copy h2', body: '.school-teaser-copy > p', bodyMode: 'text' },
  { key: 'behind-the-waves', label: 'Behind the Waves', root: '#behind-the-waves', heading: '.school-teaser-copy h2', body: '.school-teaser-copy > p', bodyMode: 'text' },
  { key: 'board', label: 'The board', root: '#team', heading: '.section-head h2', body: '.section-head > p', bodyMode: 'text' },
  { key: 'sponsors', label: 'Sponsors', root: '.sponsors', heading: '.section-head h2', body: '.section-head > p', bodyMode: 'text' },
  { key: 'closing', label: 'Closing', root: '.closing', heading: 'h2', body: null }
];

export const IMAGE_PRESETS = {
  board: {
    key: 'board',
    label: 'Board portrait',
    width: 800,
    height: 1067,
    ratio: 3 / 4,
    focusY: 0.36,
    quality: 0.84,
    prefix: 'board',
    note: 'Same crop as the other board portraits: 3:4, 800 x 1067, webp.'
  },
  wide: {
    key: 'wide',
    label: 'Wide photo',
    width: 1200,
    height: 900,
    ratio: 4 / 3,
    focusY: 0.5,
    quality: 0.82,
    prefix: 'photo',
    note: 'Landscape 4:3, 1200 x 900, webp. Use for galleries and section photos.'
  }
};

// ---------- text helpers ----------

export function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function assetPathFor(presetKey, name, existingPaths = []) {
  const preset = IMAGE_PRESETS[presetKey];
  if (!preset) throw new Error(`Unknown image preset: ${presetKey}`);
  const slug = slugify(name) || 'photo';
  const taken = new Set(existingPaths.map(item => String(item).toLowerCase()));
  let candidate = `assets/${preset.prefix}-${slug}.webp`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `assets/${preset.prefix}-${slug}-${counter}.webp`;
    counter += 1;
  }
  return candidate;
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

// Splits a heading element into editable parts. Line breaks become \n,
// the <em> becomes the accent word, and we remember whether the accent
// started on its own line so the saved heading renders the same way.
export function headingPartsFromElement(element) {
  if (!element) return { text: '', accent: '', breakBeforeAccent: false };
  let text = '';
  let accent = '';
  let lastWasBreak = false;
  let sawAccent = false;
  element.childNodes.forEach(node => {
    if (node.nodeType === 3) {
      if (sawAccent) return;
      text += node.nodeValue;
      if (node.nodeValue.trim()) lastWasBreak = false;
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName === 'BR') {
      if (!sawAccent) text += '\n';
      lastWasBreak = true;
      return;
    }
    if (node.tagName === 'EM') {
      accent += node.textContent;
      sawAccent = true;
      return;
    }
    if (!sawAccent) text += node.textContent;
  });
  return {
    text: text.replace(/\s+$/, ''),
    accent: accent.trim(),
    breakBeforeAccent: Boolean(accent) && lastWasBreak
  };
}

// Builds heading nodes from parts. Safe: everything is inserted as text.
export function buildHeadingNodes(doc, parts) {
  const nodes = [];
  const text = String(parts.text ?? '').replace(/\s+$/, '');
  const accent = String(parts.accent ?? '').trim();
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    if (index > 0) nodes.push(doc.createElement('br'));
    if (line) nodes.push(doc.createTextNode(line));
  });
  if (accent) {
    if (parts.breakBeforeAccent) nodes.push(doc.createElement('br'));
    else if (text) nodes.push(doc.createTextNode(' '));
    const em = doc.createElement('em');
    em.textContent = accent;
    nodes.push(em);
  }
  return nodes;
}

export function headingText(parts) {
  const text = String(parts.text ?? '').replace(/\n/g, ' ');
  const accent = String(parts.accent ?? '').trim();
  return [text, accent].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

// ---------- reading the live page ----------

function sectionRoot(doc, section) {
  try {
    return doc.querySelector(section.root);
  } catch (error) {
    return null;
  }
}

export function readContent(doc) {
  const sections = {};
  const order = [];
  SECTIONS.forEach(section => {
    const root = sectionRoot(doc, section);
    if (!root) return;
    order.push(section.key);
    const headingEl = doc.querySelector(`${section.root} ${section.heading}`);
    const parts = headingPartsFromElement(headingEl);
    const entry = { text: parts.text, accent: parts.accent, breakBeforeAccent: parts.breakBeforeAccent };
    if (section.body) {
      const bodyEl = doc.querySelector(`${section.root} ${section.body}`);
      entry.body = bodyEl ? bodyTextFromElement(bodyEl, section.bodyMode) : '';
    }
    sections[section.key] = entry;
  });
  return { version: 1, order, sections, media: {} };
}

export function bodyTextFromElement(element, mode = 'text') {
  if (!element) return '';
  if (mode === 'keep-children') {
    // Keep inline links intact: only the leading text before the first element.
    const first = element.firstChild;
    if (first && first.nodeType === 3) return first.nodeValue.trim();
    return '';
  }
  return element.textContent.trim();
}

// ---------- applying saved content ----------

export function applyContent(doc, content) {
  if (!content || typeof content !== 'object') return { applied: 0 };
  let applied = 0;
  const sections = content.sections && typeof content.sections === 'object' ? content.sections : {};
  SECTIONS.forEach(section => {
    const saved = sections[section.key];
    if (!saved || typeof saved !== 'object') return;
    const root = sectionRoot(doc, section);
    if (!root) return;
    const headingEl = doc.querySelector(`${section.root} ${section.heading}`);
    if (headingEl && (typeof saved.text === 'string' || typeof saved.accent === 'string')) {
      const nodes = buildHeadingNodes(doc, {
        text: saved.text || '',
        accent: saved.accent || '',
        breakBeforeAccent: Boolean(saved.breakBeforeAccent)
      });
      if (nodes.length) {
        headingEl.replaceChildren(...nodes);
        applied += 1;
      }
    }
    if (section.body && typeof saved.body === 'string' && saved.body.trim()) {
      const bodyEl = doc.querySelector(`${section.root} ${section.body}`);
      if (bodyEl && applyBodyText(bodyEl, saved.body.trim(), section.bodyMode)) applied += 1;
    }
  });
  applyOrder(doc, content.order);
  applyMedia(doc, content.media);
  return { applied };
}

export function applyBodyText(element, text, mode = 'text') {
  if (!element) return false;
  if (mode === 'keep-children') {
    const first = element.firstChild;
    if (first && first.nodeType === 3) {
      first.nodeValue = text;
      return true;
    }
    element.insertBefore(element.ownerDocument.createTextNode(text), element.firstChild);
    return true;
  }
  element.textContent = text;
  return true;
}

export function applyOrder(doc, order) {
  if (!Array.isArray(order) || !order.length) return false;
  const main = doc.querySelector('main');
  if (!main) return false;
  const byKey = new Map();
  SECTIONS.forEach(section => {
    const root = sectionRoot(doc, section);
    if (root && root.parentElement === main) byKey.set(section.key, root);
  });
  if (!byKey.size) return false;
  const wanted = order.filter(key => byKey.has(key));
  SECTIONS.forEach(section => {
    if (byKey.has(section.key) && !wanted.includes(section.key)) wanted.push(section.key);
  });
  wanted.forEach(key => main.appendChild(byKey.get(key)));
  return true;
}

export function applyMedia(doc, media) {
  if (!media || typeof media !== 'object') return 0;
  let applied = 0;
  Object.entries(media).forEach(([path, details]) => {
    if (!details || typeof details !== 'object') return;
    const file = String(path).split('/').pop();
    if (!file) return;
    const images = Array.from(doc.querySelectorAll('img')).filter(img => {
      const src = img.getAttribute('src') || '';
      return src === path || src.endsWith(`/${file}`);
    });
    images.forEach(img => {
      if (typeof details.alt === 'string' && details.alt.trim()) {
        img.setAttribute('alt', details.alt.trim());
        applied += 1;
      }
    });
  });
  return applied;
}

// ---------- editing helpers ----------

export function moveInOrder(order, key, delta) {
  const list = Array.isArray(order) ? order.slice() : [];
  const index = list.indexOf(key);
  if (index === -1) return list;
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  list.splice(index, 1);
  list.splice(target, 0, key);
  return list;
}

export function normalizeContent(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const sections = {};
  if (source.sections && typeof source.sections === 'object') {
    Object.entries(source.sections).forEach(([key, value]) => {
      if (!value || typeof value !== 'object') return;
      const entry = {};
      if (typeof value.text === 'string') entry.text = value.text;
      if (typeof value.accent === 'string') entry.accent = value.accent;
      if (typeof value.breakBeforeAccent === 'boolean') entry.breakBeforeAccent = value.breakBeforeAccent;
      if (typeof value.body === 'string') entry.body = value.body;
      if (Object.keys(entry).length) sections[key] = entry;
    });
  }
  const media = {};
  if (source.media && typeof source.media === 'object') {
    Object.entries(source.media).forEach(([path, value]) => {
      if (!value || typeof value !== 'object') return;
      const entry = {};
      if (typeof value.alt === 'string') entry.alt = value.alt;
      if (typeof value.caption === 'string') entry.caption = value.caption;
      if (Object.keys(entry).length) media[path] = entry;
    });
  }
  const known = new Set(SECTIONS.map(section => section.key));
  const order = Array.isArray(source.order) ? source.order.filter(key => known.has(key)) : [];
  return { version: 1, sections, order, media };
}

export function validateContent(content) {
  const errors = [];
  if (!content || typeof content !== 'object') errors.push('Content must be an object.');
  const known = new Set(SECTIONS.map(section => section.key));
  if (content && content.sections) {
    Object.keys(content.sections).forEach(key => {
      if (!known.has(key)) errors.push(`Unknown section: ${key}`);
    });
    Object.values(content.sections).forEach(value => {
      if (value && typeof value.body === 'string' && value.body.length > 1200) {
        errors.push('A paragraph is longer than 1200 characters.');
      }
    });
  }
  if (content && content.order && !Array.isArray(content.order)) errors.push('Order must be a list.');
  return { ok: errors.length === 0, errors };
}

export function buildCommitMessage(kind, detail) {
  if (kind === 'content') return 'Update site text and section order from Board Studio';
  if (kind === 'photo') return `Add ${detail || 'photo'} to assets from Board Studio`;
  return 'Update site from Board Studio';
}

// ---------- image geometry ----------

export function clampCropRect({ srcWidth, srcHeight, ratio, focusY = 0.5 }) {
  const width = Number(srcWidth) || 0;
  const height = Number(srcHeight) || 0;
  if (!width || !height || !ratio) return { sx: 0, sy: 0, sw: width, sh: height };
  let sw = width;
  let sh = Math.round(width / ratio);
  if (sh > height) {
    sh = height;
    sw = Math.round(height * ratio);
  }
  const sx = Math.round((width - sw) / 2);
  const maxSy = height - sh;
  const sy = Math.max(0, Math.min(maxSy, Math.round(maxSy * focusY)));
  return { sx, sy, sw, sh };
}

export function describeApiError(status, context = 'save') {
  if (status === 401) return 'GitHub did not accept this token. It may be expired or revoked. Sign out and paste a new one.';
  if (status === 403) return 'GitHub refused this action. The token is missing permission, or it hit a rate limit.';
  if (status === 404) return 'GitHub could not find the file or repository with this token. Check that the token has access to MarineXperts_Official.';
  if (status === 409) return 'The file changed while you were editing. Reload the dashboard and try again.';
  if (status === 422) return 'GitHub rejected the contents of this change.';
  if (status >= 500) return 'GitHub had a server error. Nothing was saved. Try again in a moment.';
  return `GitHub returned ${status}, so the ${context} did not go through.`;
}

// ---------- board cards ----------

export function readBoardMembers(doc) {
  const grid = doc.querySelector('.board-grid');
  if (!grid) return [];
  return Array.from(grid.querySelectorAll('.person-card')).map(card => {
    const name = card.querySelector('h3')?.textContent?.trim() || '';
    const role = card.querySelector('p')?.textContent?.trim() || '';
    const img = card.querySelector('img');
    return { name, role, src: img ? img.getAttribute('src') : null };
  }).filter(member => member.name);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Swaps one board member's photo inside the raw index.html text, leaving the
// rest of the file byte for byte as it was. Handles both a card that already
// has a photo and a card that still shows the placeholder.
export function replaceCardImage(html, memberName, { path, alt }) {
  const source = String(html || '');
  const name = String(memberName || '').trim();
  if (!name) return { html: source, changed: false, reason: 'No member name.' };
  const cardStart = source.indexOf('<article class="person-card">');
  if (cardStart === -1) return { html: source, changed: false, reason: 'No board cards found.' };
  const namePattern = new RegExp(`<h3>\\s*${escapeRegExp(name)}\\s*</h3>`);
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<article class="person-card">', cursor);
    if (start === -1) break;
    const end = source.indexOf('</article>', start);
    if (end === -1) break;
    const card = source.slice(start, end + '</article>'.length);
    if (namePattern.test(card)) {
      let updated = null;
      const imgPattern = /<img\s+src="[^"]*"\s+alt="[^"]*"\s*>/;
      const safeAlt = String(alt || name).replace(/"/g, '&quot;');
      const newTag = `<img src="${path}" alt="${safeAlt}">`;
      if (imgPattern.test(card)) {
        updated = card.replace(imgPattern, newTag);
      } else {
        const placeholder = /<div class="portrait portrait-placeholder">[\s\S]*?<\/div>/;
        if (!placeholder.test(card)) return { html: source, changed: false, reason: 'That card has no photo slot.' };
        updated = card.replace(placeholder, `<div class="portrait portrait-has-image">${newTag}</div>`);
      }
      return {
        html: source.slice(0, start) + updated + source.slice(end + '</article>'.length),
        changed: true
      };
    }
    cursor = end + '</article>'.length;
  }
  return { html: source, changed: false, reason: 'That member was not found in index.html.' };
}

// ---------- school galleries ----------

export function readGalleryTiles(doc) {
  const galleries = [];
  doc.querySelectorAll('.school-gallery-group').forEach(group => {
    const id = group.getAttribute('id') || '';
    const title = group.querySelector('h3')?.textContent?.replace(/\s+/g, ' ').trim() || id;
    const tiles = Array.from(group.querySelectorAll('.mosaic-tile')).map((tile, index) => ({
      index,
      label: tile.querySelector('span')?.textContent?.trim() || `Tile ${index + 1}`,
      caption: tile.querySelector('b')?.textContent?.trim() || '',
      hasPhoto: Boolean(tile.querySelector('img'))
    }));
    if (id && tiles.length) galleries.push({ id, title, tiles });
  });
  return galleries;
}

// Puts one photo into one mosaic tile of one school gallery in the raw
// schools.html text. The tile keeps its labels; the "Photo to add" line goes.
export function replaceMosaicTile(html, { galleryId, index }, { path, alt }) {
  const source = String(html || '');
  const marker = `<article class="school-gallery-group" id="${galleryId}">`;
  const start = source.indexOf(marker);
  if (start === -1) return { html: source, changed: false, reason: 'That gallery was not found in schools.html.' };
  const end = source.indexOf('</article>', start);
  if (end === -1) return { html: source, changed: false, reason: 'That gallery block is malformed.' };
  const article = source.slice(start, end);
  const tileStarts = [];
  let cursor = 0;
  while (true) {
    const found = article.indexOf('<div class="mosaic-tile', cursor);
    if (found === -1) break;
    tileStarts.push(found);
    cursor = found + 1;
  }
  const position = Number(index);
  if (!Number.isInteger(position) || position < 0 || position >= tileStarts.length) {
    return { html: source, changed: false, reason: 'That photo slot does not exist.' };
  }
  const tileStart = tileStarts[position];
  const openEnd = article.indexOf('>', tileStart) + 1;
  const closeEnd = article.indexOf('</div>', openEnd);
  if (closeEnd === -1) return { html: source, changed: false, reason: 'That photo slot is malformed.' };
  const inner = article.slice(openEnd, closeEnd);
  const cleaned = inner.replace(/<small>Photo to add<\/small>/i, '');
  const safeAlt = String(alt || '').replace(/"/g, '&quot;');
  const image = `<img class="mosaic-photo" src="${path}" alt="${safeAlt}">`;
  const openingTag = article.slice(tileStart, openEnd).replace('class="mosaic-tile', 'class="mosaic-tile mosaic-has-photo');
  const updatedArticle = article.slice(0, tileStart) + openingTag + image + cleaned + article.slice(closeEnd);
  return { html: source.slice(0, start) + updatedArticle + source.slice(end), changed: true };
}

export function parseRepoUrl(url) {
  const match = String(url || '').match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2].replace(/\.git$/i, '') };
}
