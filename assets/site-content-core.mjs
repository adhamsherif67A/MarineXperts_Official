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
  },
  // The Behind the Waves mosaic cards are portrait frames, so a photo saved for
  // one is cropped to the same 3:4 shape the videos fill.
  behind: {
    key: 'behind',
    label: 'Behind the Waves card',
    width: 900,
    height: 1200,
    ratio: 3 / 4,
    focusY: 0.42,
    quality: 0.82,
    prefix: 'moment',
    note: 'Portrait 3:4, 900 x 1200, webp. Matches the shape of a Behind the Waves card at every width.'
  }
};

// The header links are a fixed set on purpose: the studio edits their words and
// their targets, it does not add or remove links from the design.
export const NAV_LINKS = [
  { key: 'mission', label: 'Our mission', href: '#mission' },
  { key: 'vehicles', label: 'Our ROVs', href: '#vehicles' },
  { key: 'campaign', label: 'Our Campaign', href: 'schools.html' },
  { key: 'board', label: 'The board', href: '#team' },
  { key: 'portal', label: 'Member portal', href: 'portal.html' }
];

const NAV_BY_KEY = new Map(NAV_LINKS.map(link => [link.key, link]));

export const NAV_PAGES = ['index.html', 'schools.html', 'behind-the-waves.html'];

export const VIDEO_LIMITS = {
  maxBytes: 30 * 1024 * 1024,
  types: ['video/mp4', 'video/webm'],
  maxGalleryCards: 8
};

// The Behind the Waves mosaic mixes photos and videos, so the cap is on cards
// of either kind together.
export const BEHIND_LIMITS = {
  maxCards: 12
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

export function assetPathFor(presetKey, name, existingPaths = [], ext = 'webp') {
  const preset = IMAGE_PRESETS[presetKey];
  if (!preset) throw new Error(`Unknown image preset: ${presetKey}`);
  // Safari cannot encode webp from a canvas and hands back a jpeg or png instead,
  // so the saved file has to carry the extension of what the browser produced.
  const suffix = String(ext || 'webp').replace(/^\./, '').toLowerCase() || 'webp';
  const slug = slugify(name) || 'photo';
  const taken = new Set(existingPaths.map(item => String(item).toLowerCase()));
  let candidate = `assets/${preset.prefix}-${slug}.${suffix}`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `assets/${preset.prefix}-${slug}-${counter}.${suffix}`;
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
  return { version: 1, order, sections, media: {}, nav: readNav(doc) };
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

export function applyContent(doc, content, options = {}) {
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
  applyNav(doc, content.nav, { page: options.page });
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
  return { version: 1, sections, order, media, nav: normalizeNav(source.nav) };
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
  if (content && content.nav !== undefined) {
    if (!Array.isArray(content.nav)) errors.push('Header links must be a list.');
    else content.nav.forEach(item => {
      if (!item || typeof item !== 'object') { errors.push('A header link is malformed.'); return; }
      if (!NAV_BY_KEY.has(String(item.key || ''))) errors.push(`Unknown header link: ${item.key}`);
      if (typeof item.label === 'string' && item.label.trim().length > 40) errors.push('A header link label is longer than 40 characters.');
      if (typeof item.href === 'string' && item.href.trim() && !validateNavHref(item.href)) {
        errors.push(`That header link target is not allowed: ${item.href}`);
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

export function buildCommitMessage(kind, detail) {
  if (kind === 'content') return 'Update site text and section order from Board Studio';
  if (kind === 'photo') return `Add ${detail || 'photo'} to assets from Board Studio`;
  if (kind === 'header') return 'Update the header links from Board Studio';
  if (kind === 'video') return `Update the site videos from Board Studio: ${detail || 'video'}`;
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
    if (id) galleries.push({ id, title, tiles });
  });
  return galleries;
}

// Every card on the site is its own gallery: up to eleven photos that change
// one at a time on the page, and open together when a visitor taps the card.
export const CARD_LIMITS = { maxPhotos: 11 };

// Works for any card container on the site: a school mosaic, a section row, or
// the Behind the Waves mosaic. The container is a div with an id.
function mosaicRange(source, containerId) {
  const marker = `id="${containerId}"`;
  const idAt = source.indexOf(marker);
  if (idAt === -1) return null;
  const tagStart = source.lastIndexOf('<div', idAt);
  if (tagStart === -1) return null;
  const openEnd = source.indexOf('>', idAt) + 1;
  let depth = 1;
  let cursor = openEnd;
  while (depth > 0) {
    const nextOpen = source.indexOf('<div', cursor);
    const nextClose = source.indexOf('</div>', cursor);
    if (nextClose === -1) return null;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      cursor = nextOpen + 4;
    } else {
      depth -= 1;
      cursor = nextClose + 6;
    }
  }
  return { start: tagStart, openEnd, closeStart: cursor - 6 };
}

function cardSpans(block) {
  const spans = [];
  let cursor = 0;
  while (true) {
    const asDiv = block.indexOf('<div class="mosaic-tile', cursor);
    const asFigure = block.indexOf('<figure class="mosaic-tile', cursor);
    const useDiv = asDiv !== -1 && (asFigure === -1 || asDiv < asFigure);
    const start = useDiv ? asDiv : asFigure;
    if (start === -1) break;
    const closeTag = useDiv ? '</div>' : '</figure>';
    const close = block.indexOf(closeTag, start);
    if (close === -1) break;
    const end = close + closeTag.length;
    spans.push({ start, end });
    cursor = end;
  }
  return spans;
}

// Every card in a section, with the photos it holds.
export function readCardGalleries(html, galleryId) {
  const source = String(html || '');
  const range = mosaicRange(source, galleryId);
  if (!range) return [];
  const block = source.slice(range.openEnd, range.closeStart);
  return cardSpans(block).map((span, index) => {
    const tile = block.slice(span.start, span.end);
    if (/<video|<iframe/i.test(tile)) return null;
    const photos = [...tile.matchAll(/<img[^>]*src="([^"]*)"[^>]*>/gi)].map(match => ({
      path: match[1],
      alt: (match[0].match(/alt="([^"]*)"/i) || [])[1] || ''
    }));
    return {
      index,
      label: (tile.match(/<span[^>]*>([^<]*)<\/span>/i) || [])[1] || `Card ${index + 1}`,
      caption: (tile.match(/<b[^>]*>([^<]*)<\/b>/i) || [])[1] || '',
      photos
    };
  }).filter(Boolean);
}

function rewriteCard(html, galleryId, cardIndex, transform) {
  const source = String(html || '');
  const range = mosaicRange(source, galleryId);
  if (!range) return { html: source, changed: false, reason: 'That section was not found in schools.html.' };
  const block = source.slice(range.openEnd, range.closeStart);
  const spans = cardSpans(block);
  const position = Number(cardIndex);
  if (!Number.isInteger(position) || position < 0 || position >= spans.length) {
    return { html: source, changed: false, reason: 'That card is not in the section any more.' };
  }
  const span = spans[position];
  const tile = block.slice(span.start, span.end);
  const result = transform(tile);
  if (!result.changed) return { html: source, changed: false, reason: result.reason };
  const updated = block.slice(0, span.start) + result.tile + block.slice(span.end);
  return { html: source.slice(0, range.openEnd) + updated + source.slice(range.closeStart), changed: true, count: result.count };
}

const cardPhotos = tile => [...tile.matchAll(/<img[^>]*class="mosaic-photo"[^>]*>/gi)].map(match => match[0]);

// Adds one photo to a card, up to eleven.
export function addCardPhoto(html, galleryId, cardIndex, spec = {}) {
  const path = String(spec.path || '').trim();
  if (!path) return { html: String(html || ''), changed: false, reason: 'Give a photo path first.' };
  const alt = String(spec.alt || '').replace(/"/g, '&quot;');
  return rewriteCard(html, galleryId, cardIndex, tile => {
    const photos = cardPhotos(tile);
    if (photos.length >= CARD_LIMITS.maxPhotos) {
      return { changed: false, reason: `That card already holds ${CARD_LIMITS.maxPhotos} photos, the most it takes.` };
    }
    const cleaned = tile
      .replace(/<small>Photo to add<\/small>/i, '')
      .replace('class="mosaic-tile', 'class="mosaic-tile mosaic-has-photo');
    const tag = `<img class="mosaic-photo" src="${path}" alt="${alt}">`;
    // New photos join the end of the card, so the order he uploads is the order
    // a visitor sees.
    const existing = [...cleaned.matchAll(/<img[^>]*class="mosaic-photo"[^>]*>/gi)];
    const at = existing.length
      ? existing[existing.length - 1].index + existing[existing.length - 1][0].length
      : cleaned.indexOf('>') + 1;
    const tile2 = cleaned.slice(0, at) + tag + cleaned.slice(at);
    return { changed: true, tile: tile2, count: photos.length + 1 };
  });
}

// Takes one photo out of a card.
export function removeCardPhoto(html, galleryId, cardIndex, photoIndex) {
  return rewriteCard(html, galleryId, cardIndex, tile => {
    const matches = [...tile.matchAll(/<img[^>]*class="mosaic-photo"[^>]*>/gi)];
    const position = Number(photoIndex);
    if (!Number.isInteger(position) || position < 0 || position >= matches.length) {
      return { changed: false, reason: 'That photo is not in the card any more.' };
    }
    const match = matches[position];
    let tile2 = tile.slice(0, match.index) + tile.slice(match.index + match[0].length);
    if (!cardPhotos(tile2).length) {
      tile2 = tile2.replace('mosaic-tile mosaic-has-photo', 'mosaic-tile');
    }
    return { changed: true, tile: tile2, count: matches.length - 1 };
  });
}

// Moves one photo earlier or later inside a card.
export function moveCardPhoto(html, galleryId, cardIndex, from, to) {
  return rewriteCard(html, galleryId, cardIndex, tile => {
    const matches = [...tile.matchAll(/<img[^>]*class="mosaic-photo"[^>]*>/gi)];
    const start = Number(from);
    const target = Number(to);
    if (!Number.isInteger(start) || !Number.isInteger(target) || start < 0 || target < 0 || start >= matches.length || target >= matches.length) {
      return { changed: false, reason: 'That photo is not in the card any more.' };
    }
    if (start === target) return { changed: false, reason: 'It is already there.' };
    const tags = matches.map(match => match[0]);
    const [moved] = tags.splice(start, 1);
    tags.splice(target, 0, moved);
    let without = tile;
    matches.forEach(match => { without = without.replace(match[0], ''); });
    const at = without.indexOf('>') + 1;
    return { changed: true, tile: without.slice(0, at) + tags.join('') + without.slice(at), count: tags.length };
  });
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

// ---------- header links ----------

export function readNav(doc) {
  return NAV_LINKS.map(link => {
    const element = doc.querySelector(`[data-nav="${link.key}"]`);
    if (!element) return { key: link.key, label: link.label, href: link.href };
    return {
      key: link.key,
      label: (element.textContent || '').trim() || link.label,
      href: element.getAttribute('href') || link.href
    };
  });
}

export function validateNavHref(href) {
  const value = String(href || '').trim();
  if (!value || value.length > 120) return false;
  if (/^#[A-Za-z][A-Za-z0-9_-]*$/.test(value)) return true;
  if (/^(index|schools|behind-the-waves|portal)\.html(#[A-Za-z][A-Za-z0-9_-]*)?$/.test(value)) return true;
  if (/^https:\/\/[^\s"'<>]+$/.test(value)) return true;
  return false;
}

// A fragment means "somewhere on the home page", so on any other page it needs
// the page prefix the site already uses for its own links.
export function resolveNavHref(href, page = 'index.html') {
  const target = String(href || '').trim();
  const name = String(page || 'index.html').split('/').pop() || 'index.html';
  if (!target) return '#top';
  if (/^https?:\/\//i.test(target)) return target;
  if (target.startsWith('#')) return name === 'index.html' ? target : `index.html${target}`;
  return target;
}

export function applyNav(doc, nav, options = {}) {
  if (!Array.isArray(nav)) return 0;
  const page = options.page || 'index.html';
  let applied = 0;
  nav.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const meta = NAV_BY_KEY.get(String(item.key || ''));
    if (!meta) return;
    const element = doc.querySelector(`[data-nav="${meta.key}"]`);
    if (!element) return;
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    const href = typeof item.href === 'string' ? item.href.trim() : '';
    if (label) {
      element.textContent = label;
      applied += 1;
    }
    if (href && validateNavHref(href)) element.setAttribute('href', resolveNavHref(href, page));
  });
  return applied;
}

export function normalizeNav(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const meta = NAV_BY_KEY.get(String(item.key || ''));
    if (!meta) return;
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 40) : '';
    const href = typeof item.href === 'string' ? item.href.trim() : '';
    if (!label && !href) return;
    out.push({ key: meta.key, label: label || meta.label, href: href || meta.href });
  });
  return out;
}

// ---------- videos ----------

export function parseYouTubeId(input) {
  const value = String(input || '').trim();
  if (!value) return null;
  const patterns = [
    /youtube\.com\/watch\?[^#]*\bv=([A-Za-z0-9_-]{11})/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/live\/([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return null;
}

export function youtubeEmbedUrl(id, options = {}) {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1',
    playsinline: '1',
    controls: options.controls ? '1' : '0',
    modestbranding: '1',
    rel: '0'
  });
  if (options.loop !== false) {
    params.set('loop', '1');
    params.set('playlist', id);
  }
  return `https://www.youtube.com/embed/${id}?${params.toString()}`;
}

export function videoAssetPathFor(scope, name, existingPaths = []) {
  const prefix = scope === 'hero' ? 'hero' : 'video';
  const slug = slugify(name) || (scope === 'hero' ? 'welcome' : 'clip');
  const taken = new Set(existingPaths.map(item => String(item).toLowerCase()));
  let candidate = `assets/${prefix}-${slug}.mp4`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `assets/${prefix}-${slug}-${counter}.mp4`;
    counter += 1;
  }
  return candidate;
}

function escapeAttribute(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function heroFileMarkup({ path, alt }) {
  if (!path) return null;
  const label = escapeAttribute(alt || 'MarineXperts welcome video');
  return `<video class="hero-background-video" data-desktop-src="${escapeAttribute(path)}" data-mobile-src="${escapeAttribute(path)}" autoplay muted loop playsinline preload="metadata" aria-label="${label}"></video>`;
}

function heroYoutubeMarkup({ youtubeId, alt }) {
  if (!youtubeId) return null;
  const label = escapeAttribute(alt || 'MarineXperts welcome video');
  return `<iframe class="hero-background-video hero-youtube" src="${escapeAttribute(youtubeEmbedUrl(youtubeId))}" title="${label}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
}

export function replaceHeroVideo(html, spec = {}) {
  const source = String(html || '');
  const open = source.match(/<video class="hero-background-video"[^>]*>/);
  if (!open) return { html: source, changed: false, reason: 'The welcome video was not found in index.html.' };
  const start = open.index;
  const close = source.indexOf('</video>', start);
  if (close === -1) return { html: source, changed: false, reason: 'The welcome video markup is malformed.' };
  const markup = spec.kind === 'youtube' ? heroYoutubeMarkup(spec) : heroFileMarkup(spec);
  if (!markup) return { html: source, changed: false, reason: 'Give a video file or a YouTube link first.' };
  return { html: source.slice(0, start) + markup + source.slice(close + '</video>'.length), changed: true };
}

function videoCardMarkup(spec) {
  const label = escapeAttribute(spec.alt || spec.name || 'MarineXperts video');
  if (spec.kind === 'youtube') {
    if (!spec.youtubeId) return null;
    return `<figure class="mosaic-tile behind-video-card">
            <div class="behind-video-frame">
              <iframe class="gallery-media gallery-youtube" src="${escapeAttribute(youtubeEmbedUrl(spec.youtubeId))}" title="${label}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
            </div>
          </figure>`;
  }
  if (!spec.path) return null;
  return `<figure class="mosaic-tile behind-video-card">
            <div class="behind-video-frame">
              <video class="gallery-media" autoplay muted loop playsinline preload="metadata" aria-label="${label}"><source src="${escapeAttribute(spec.path)}" type="video/mp4">Your browser does not support embedded video.</video>
            </div>
          </figure>`;
}

export function countVideoCards(html) {
  return (String(html || '').match(/class="mosaic-tile behind-video-card"/g) || []).length;
}

// Finds the inner edge of the Behind the Waves mosaic so a new card can be put
// just before it, leaving the rest of the page untouched.
function behindGridRange(source) {
  const marker = '<div class="school-mosaic behind-waves-mosaic"';
  const start = source.indexOf(marker);
  if (start === -1) return null;
  const gridOpen = source.indexOf('>', start) + 1;
  let depth = 1;
  let cursor = gridOpen;
  let end = -1;
  while (cursor < source.length) {
    const nextOpen = source.indexOf('<div', cursor);
    const nextClose = source.indexOf('</div>', cursor);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      cursor = nextOpen + 4;
    } else {
      depth -= 1;
      cursor = nextClose + 6;
      if (depth === 0) { end = nextClose; break; }
    }
  }
  if (end === -1) return null;
  return { gridOpen, end };
}

function insertBehindCard(source, card, end) {
  const before = source.slice(0, end).replace(/\s*$/, '\n          ');
  return { html: `${before}${card}\n        ${source.slice(end)}`, changed: true };
}

export function addVideoCard(html, spec = {}) {
  const source = String(html || '');
  const range = behindGridRange(source);
  if (!range) return { html: source, changed: false, reason: 'The video gallery was not found in behind-the-waves.html.' };
  if (countVideoCards(source.slice(range.gridOpen, range.end)) >= VIDEO_LIMITS.maxGalleryCards) {
    return { html: source, changed: false, reason: `The gallery already has ${VIDEO_LIMITS.maxGalleryCards} videos.` };
  }
  const card = videoCardMarkup(spec);
  if (!card) return { html: source, changed: false, reason: 'Give a video file or a YouTube link first.' };
  return insertBehindCard(source, card, range.end);
}

// The photo gallery on the Behind the Waves page is its own mosaic, laid out
// exactly like the school galleries, so a new card there is a school-style tile.
function behindPhotoMarkup(spec = {}) {
  if (!spec.path) return null;
  const label = escapeAttribute(spec.alt || spec.caption || 'MarineXperts moment');
  const caption = escapeAttribute(String(spec.caption || spec.alt || 'Moment').trim() || 'Moment');
  return `<div class="mosaic-tile mosaic-has-photo mosaic-small"><img class="mosaic-photo" src="${escapeAttribute(spec.path)}" alt="${label}"><span>BEHIND</span><b>${caption}</b></div>`;
}

const BEHIND_PHOTO_ID = 'behind-cards';

function behindPhotoRange(source) {
  return mosaicRange(source, BEHIND_PHOTO_ID);
}

export function countBehindPhotoCards(html) {
  const source = String(html || '');
  const range = behindPhotoRange(source);
  if (!range) return 0;
  return (source.slice(range.openEnd, range.closeStart).match(/<img[^>]*class="mosaic-photo"/g) || []).length;
}

export function countBehindCards(html) {
  const source = String(html || '');
  const range = behindPhotoRange(source);
  if (!range) return 0;
  return cardSpans(source.slice(range.openEnd, range.closeStart)).length;
}

export function addBehindPhotoCard(html, spec = {}) {
  const source = String(html || '');
  const range = behindPhotoRange(source);
  if (!range) return { html: source, changed: false, reason: 'The Behind the Waves photo gallery was not found in behind-the-waves.html.' };
  if (countBehindCards(source) >= BEHIND_LIMITS.maxCards) {
    return { html: source, changed: false, reason: `The photo gallery already has ${BEHIND_LIMITS.maxCards} cards.` };
  }
  const card = behindPhotoMarkup(spec);
  if (!card) return { html: source, changed: false, reason: 'Give a photo path first.' };
  const before = source.slice(0, range.closeStart).replace(/\s*$/, '\n          ');
  return { html: `${before}${card}\n        ${source.slice(range.closeStart)}`, changed: true };
}

// A changed page only reaches installed visitors when the service worker cache
// name moves, so every save that touches a page bumps it.
export function bumpServiceWorkerCache(swSource) {
  const source = String(swSource || '');
  const match = source.match(/marinexperts-site-v(\d+)/);
  if (!match) return { source, changed: false, cacheName: null };
  const next = `marinexperts-site-v${Number(match[1]) + 1}`;
  return { source: source.replace(match[0], next), changed: true, cacheName: next };
}

// ---------- home page gallery teaser ----------

// The four tiles under "Inspiring the next wave": the three school tiles fill
// themselves from the first photo in that school's gallery, the field notes
// tile takes its own image.
export const COMMUNITY_TILES = [
  { key: 'field-notes', label: 'Field notes tile', gallery: null },
  { key: 'ils', label: 'ILS tile', gallery: 'ils' },
  { key: 'fls', label: 'FLS tile', gallery: 'fls' },
  { key: 'zas', label: 'ZAS tile', gallery: 'zas' }
];

export function readCommunityTiles(doc) {
  return COMMUNITY_TILES.map(tile => {
    const element = doc.querySelector(`[data-community="${tile.key}"]`);
    return {
      key: tile.key,
      label: tile.label,
      gallery: tile.gallery,
      exists: Boolean(element),
      hasPhoto: Boolean(element && element.querySelector('img.preview-photo'))
    };
  });
}

// The first photo in a school gallery is what the home page teaser shows.
export function leadPhotoFromGallery(doc, galleryId) {
  const group = doc.querySelector(`#${galleryId}`);
  if (!group) return null;
  const image = group.querySelector('.mosaic-tile img.mosaic-photo');
  if (!image) return null;
  return { path: image.getAttribute('src') || '', alt: image.getAttribute('alt') || '' };
}

// Puts one photo into one teaser tile of the raw index.html text.
export function replaceCommunityTile(html, key, { path, alt }) {
  const source = String(html || '');
  if (!path) return { html: source, changed: false, reason: 'Give a photo path first.' };
  const marker = `data-community="${key}"`;
  const at = source.indexOf(marker);
  if (at === -1) return { html: source, changed: false, reason: 'That teaser tile was not found in index.html.' };
  const tagStart = source.lastIndexOf('<div', at);
  const openEnd = source.indexOf('>', at) + 1;
  const closeStart = source.indexOf('</div>', openEnd);
  if (tagStart === -1 || openEnd <= 0 || closeStart === -1) {
    return { html: source, changed: false, reason: 'That teaser tile is malformed.' };
  }
  const openTag = source.slice(tagStart, openEnd);
  const inner = source.slice(openEnd, closeStart);
  const withoutOldPhoto = inner.replace(/<img class="preview-photo"[^>]*>/g, '');
  const cleaned = withoutOldPhoto.replace(/<small>\s*Images coming soon\s*<\/small>/i, '');
  const safeAlt = String(alt || '').replace(/"/g, '&quot;');
  const image = `<img class="preview-photo" src="${escapeAttribute(path)}" alt="${safeAlt}" loading="lazy">`;
  const newOpen = /has-photo/.test(openTag)
    ? openTag
    : openTag.replace(/class="([^"]*)"/, (match, classes) => `class="${classes} has-photo"`);
  const updated = newOpen + image + cleaned;
  return { html: source.slice(0, tagStart) + updated + source.slice(closeStart), changed: true };
}

// ---------- schools page hero ----------

// The schools hero media is a full-bleed background behind the heading, the way
// the home page hero works: a video, a YouTube embed or a photo that fills the
// section, with the kicker, heading and copy drawn on top of it.
function heroMediaMarkup(spec = {}) {
  const label = escapeAttribute(spec.alt || 'MarineXperts');
  if (spec.kind === 'youtube') {
    if (!spec.youtubeId) return null;
    return `<iframe class="subhero-background-video subhero-background-youtube" src="${escapeAttribute(youtubeEmbedUrl(spec.youtubeId))}" title="${label}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  }
  if (spec.kind === 'file') {
    if (!spec.path) return null;
    return `<video class="subhero-background-video" autoplay muted loop playsinline preload="metadata" aria-label="${label}"><source src="${escapeAttribute(spec.path)}" type="video/mp4"></video>`;
  }
  if (!spec.path) return null;
  return `<img class="subhero-background-photo" src="${escapeAttribute(spec.path)}" alt="" loading="lazy">`;
}

// The media slot stays in schools.html even when it is empty, so the studio can
// fill it and the page falls back to its plain gradient until it does.
export function setHeroMedia(html, spec = {}) {
  const source = String(html || '');
  const markup = heroMediaMarkup(spec);
  if (!markup) return { html: source, changed: false, reason: 'Give a photo, an mp4 or a YouTube link first.' };
  const marker = 'data-hero-media';
  const at = source.indexOf(marker);
  if (at === -1) {
    // A page built before the video hero: drop the slot in as the first thing
    // inside the schools hero rather than failing.
    const section = source.indexOf('<section class="subhero"');
    if (section === -1) return { html: source, changed: false, reason: 'The schools page hero was not found in schools.html.' };
    const sectionOpen = source.indexOf('>', section) + 1;
    const slot = `<div class="subhero-media" data-hero-media aria-hidden="true">${markup}</div>`;
    return { html: source.slice(0, sectionOpen) + slot + source.slice(sectionOpen), changed: true };
  }
  const tagStart = source.lastIndexOf('<div', at);
  const openEnd = source.indexOf('>', at) + 1;
  const closeStart = source.indexOf('</div>', openEnd);
  if (tagStart === -1 || openEnd <= 0 || closeStart === -1) {
    return { html: source, changed: false, reason: 'The schools page hero media is malformed.' };
  }
  const openTag = source.slice(tagStart, openEnd);
  return { html: source.slice(0, tagStart) + openTag + markup + source.slice(closeStart), changed: true };
}

// ---------- announcements ----------

// The member feed lives in one JSON file the studio writes. Keeping it as a
// plain array means the email step in stage 2 only has to look at entries it has
// not sent yet, and the members list stays a separate file.
export const ANNOUNCEMENTS_PATH = 'assets/announcements.json';

export const ANNOUNCEMENT_LIMITS = {
  imageWidth: 1600,
  imageQuality: 0.86,
  videoBytes: 30 * 1024 * 1024,
  fileBytes: 20 * 1024 * 1024
};

// "Letters" are the written ones: a PDF or a Word file. Anything else that is
// not a photo or a video is a plain file.
export const LETTER_EXTENSIONS = ['pdf', 'doc', 'docx', 'rtf', 'txt'];

const MEDIA_TYPES = ['photo', 'video', 'letter', 'file'];
const IMAGE_NAME = /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i;
const VIDEO_NAME = /\.(mp4|webm|mov|m4v)$/i;

export function announcementKind(file) {
  if (!file) return 'file';
  const type = String(file.type || '').toLowerCase();
  const name = String(file.name || '');
  if (type.startsWith('image/') || IMAGE_NAME.test(name)) return 'photo';
  if (type.startsWith('video/') || VIDEO_NAME.test(name)) return 'video';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (type === 'application/pdf' || LETTER_EXTENSIONS.includes(ext)) return 'letter';
  return 'file';
}

export function fileExtension(file, fallback = 'bin') {
  const match = String((file && file.name) || '').match(/\.([a-z0-9]{1,8})$/i);
  return match ? match[1].toLowerCase() : fallback;
}

// One file per announcement, named after its title, so the assets folder stays
// readable and two posts with the same title never overwrite each other.
export function announcementAssetPath(title, fileName, ext, existingPaths = []) {
  const suffix = String(ext || '').replace(/^\./, '').toLowerCase() || 'bin';
  const base = slugify(title) || slugify(String(fileName || '').replace(/\.[^.]+$/, '')) || 'announcement';
  const taken = new Set(existingPaths.map(item => String(item).toLowerCase()));
  let candidate = `assets/announcement-${base}.${suffix}`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `assets/announcement-${base}-${counter}.${suffix}`;
    counter += 1;
  }
  return candidate;
}

// A broken or half-written file must never take the members page down, so every
// entry is rebuilt from the fields the page can actually use.
export function normalizeAnnouncements(data) {
  const list = Array.isArray(data)
    ? data
    : (data && Array.isArray(data.announcements) ? data.announcements : []);
  return list
    .filter(item => item && typeof item === 'object')
    .map(item => ({
      id: String(item.id || ''),
      title: String(item.title || '').trim(),
      body: String(item.body || ''),
      date: String(item.date || ''),
      media: (Array.isArray(item.media) ? item.media : [])
        .filter(media => media && media.path)
        .map(media => ({
          type: MEDIA_TYPES.includes(media.type) ? media.type : 'file',
          path: String(media.path),
          caption: String(media.caption || ''),
          name: String(media.name || String(media.path).split('/').pop()),
          ...(media.bytes ? { bytes: Number(media.bytes) } : {}),
          ...(media.mime ? { mime: String(media.mime) } : {})
        })),
      notifiedAt: item.notifiedAt || null
    }))
    .filter(item => item.title)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

export function announcementJson(list) {
  return `${JSON.stringify(normalizeAnnouncements(list), null, 2)}\n`;
}

export function newAnnouncementId(now = Date.now()) {
  const stamp = Number(now).toString(36);
  const salt = Math.random().toString(36).slice(2, 6);
  return `ann-${stamp}-${salt}`;
}
