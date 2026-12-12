import {
  ANNOUNCEMENTS_PATH,
  ANNOUNCEMENT_LIMITS,
  announcementKind,
  announcementAssetPath,
  normalizeAnnouncements,
  announcementJson,
  newAnnouncementId
} from '../assets/site-content-core.mjs';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SECTIONS,
  IMAGE_PRESETS,
  slugify,
  assetPathFor,
  readCardGalleries,
  addCardPhoto,
  removeCardPhoto,
  moveCardPhoto,
  CARD_LIMITS,
  formatBytes,
  headingPartsFromElement,
  buildHeadingNodes,
  moveInOrder,
  normalizeContent,
  validateContent,
  clampCropRect,
  describeApiError,
  buildCommitMessage,
  replaceCardImage,
  replaceMosaicTile,
  NAV_LINKS,
  readNav,
  applyNav,
  resolveNavHref,
  validateNavHref,
  normalizeNav,
  parseYouTubeId,
  youtubeEmbedUrl,
  videoAssetPathFor,
  replaceHeroVideo,
  addVideoCard,
  countVideoCards,
  addBehindPhotoCard,
  countBehindPhotoCards,
  countBehindCards,
  BEHIND_LIMITS,
  replaceCommunityTile,
  setHeroMedia,
  COMMUNITY_TILES,
  bumpServiceWorkerCache
} from '../assets/site-content-core.mjs';

// A tiny stand-in for the bits of the DOM these functions touch.
const fakeDoc = {
  createElement(tagName) {
    return {
      nodeType: 1,
      tagName: String(tagName).toUpperCase(),
      childNodes: [],
      textContent: ''
    };
  },
  createTextNode(value) {
    return { nodeType: 3, nodeValue: String(value), textContent: String(value) };
  }
};

function headingFrom(nodes) {
  return { nodeType: 1, tagName: 'H2', childNodes: nodes };
}

test('slugify turns a name into a file-safe slug', () => {
  assert.equal(slugify('Nour Ossama'), 'nour-ossama');
  assert.equal(slugify('  Ahmed  Gouda!! '), 'ahmed-gouda');
  assert.equal(slugify('Mostafa El-Nwahy'), 'mostafa-el-nwahy');
  assert.equal(slugify(''), '');
});

test('assetPathFor follows the site naming and avoids collisions', () => {
  assert.equal(assetPathFor('board', 'Nour Ossama'), 'assets/board-nour-ossama.webp');
  assert.equal(
    assetPathFor('board', 'Nour Ossama', ['assets/board-nour-ossama.webp']),
    'assets/board-nour-ossama-2.webp'
  );
  assert.equal(assetPathFor('wide', 'Workshop'), 'assets/photo-workshop.webp');
  // Safari encodes jpeg or png instead of webp, so the name has to follow.
  assert.equal(assetPathFor('behind', 'Workshop day', [], 'jpg'), 'assets/moment-workshop-day.jpg');
  assert.equal(
    assetPathFor('board', 'Nour Ossama', ['assets/board-nour-ossama.jpg'], 'jpg'),
    'assets/board-nour-ossama-2.jpg'
  );
  assert.equal(assetPathFor('board', 'Nour Ossama', [], '.PNG'), 'assets/board-nour-ossama.png');
  assert.throws(() => assetPathFor('nope', 'x'), /Unknown image preset/);
});

test('image presets match the sizes the site already uses', () => {
  assert.equal(IMAGE_PRESETS.board.width, 800);
  assert.equal(IMAGE_PRESETS.board.height, 1067);
  assert.ok(Math.abs(IMAGE_PRESETS.board.ratio - 3 / 4) < 1e-9);
  assert.equal(IMAGE_PRESETS.wide.width, 1200);
  assert.equal(IMAGE_PRESETS.wide.height, 900);
});

test('formatBytes reads like a person wrote it', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(241102), '235 KB');
  assert.equal(formatBytes(2411024), '2.3 MB');
});

test('a heading round-trips through parts and back', () => {
  const cases = [
    { nodes: [fakeDoc.createTextNode('Meet the '), Object.assign(fakeDoc.createElement('em'), { textContent: 'board.' })], expect: { text: 'Meet the', accent: 'board.', breakBeforeAccent: false } },
    { nodes: [fakeDoc.createTextNode('Curiosity is our'), fakeDoc.createElement('br'), Object.assign(fakeDoc.createElement('em'), { textContent: 'deepest resource.' })], expect: { text: 'Curiosity is our', accent: 'deepest resource.', breakBeforeAccent: true } },
    { nodes: [fakeDoc.createTextNode('Engineering'), fakeDoc.createElement('br'), fakeDoc.createTextNode('the '), Object.assign(fakeDoc.createElement('em'), { textContent: 'next wave.' })], expect: { text: 'Engineering\nthe', accent: 'next wave.', breakBeforeAccent: false } }
  ];
  cases.forEach(entry => {
    const parts = headingPartsFromElement(headingFrom(entry.nodes));
    assert.deepEqual(parts, entry.expect);
    const rebuilt = headingPartsFromElement(headingFrom(buildHeadingNodes(fakeDoc, parts)));
    assert.deepEqual(rebuilt, entry.expect);
  });
});

test('moveInOrder moves a section and stops at the ends', () => {
  const order = ['hero', 'intro', 'board'];
  assert.deepEqual(moveInOrder(order, 'intro', -1), ['intro', 'hero', 'board']);
  assert.deepEqual(moveInOrder(order, 'board', 1), ['hero', 'intro', 'board']);
  assert.deepEqual(moveInOrder(order, 'missing', 1), ['hero', 'intro', 'board']);
  assert.deepEqual(order, ['hero', 'intro', 'board'], 'input is not mutated');
});

test('normalizeContent keeps known fields and drops junk', () => {
  const normalized = normalizeContent({
    version: 9,
    sections: {
      board: { text: 'Meet the', accent: 'board.', body: 'Nine people.', junk: 1 },
      nope: { text: 'x' }
    },
    order: ['board', 'not-a-section'],
    media: { 'assets/board-x.webp': { alt: 'Someone', caption: 'At the pool', extra: true } }
  });
  assert.equal(normalized.version, 1);
  assert.deepEqual(normalized.sections.board, { text: 'Meet the', accent: 'board.', body: 'Nine people.' });
  assert.ok(normalized.sections.nope, 'unknown keys are kept out of validation, not the model');
  assert.deepEqual(normalized.order, ['board']);
  assert.deepEqual(normalized.media['assets/board-x.webp'], { alt: 'Someone', caption: 'At the pool' });
});

test('validateContent rejects unknown sections and long paragraphs', () => {
  assert.equal(validateContent(normalizeContent({})).ok, true);
  const bad = validateContent({ sections: { ghost: { text: 'x' } }, order: [] });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join(' '), /Unknown section: ghost/);
  const long = validateContent({ sections: { board: { body: 'x'.repeat(1201) } }, order: [] });
  assert.equal(long.ok, false);
});

test('clampCropRect crops to the target ratio and honours the focus point', () => {
  const portrait = clampCropRect({ srcWidth: 1200, srcHeight: 1600, ratio: 3 / 4, focusY: 0.36 });
  assert.equal(portrait.sw, 1200);
  assert.equal(portrait.sh, 1600);
  assert.equal(portrait.sx, 0);
  assert.equal(portrait.sy, 0);

  const tall = clampCropRect({ srcWidth: 1200, srcHeight: 2400, ratio: 3 / 4, focusY: 0 });
  assert.equal(tall.sw, 1200);
  assert.equal(tall.sh, 1600);
  assert.equal(tall.sy, 0);

  const wide = clampCropRect({ srcWidth: 4000, srcHeight: 3000, ratio: 3 / 4, focusY: 0.5 });
  assert.equal(wide.sh, 3000);
  assert.equal(wide.sw, 2250);
  assert.equal(wide.sx, 875);
  assert.equal(wide.sy, 0);

  const focus = clampCropRect({ srcWidth: 1200, srcHeight: 2400, ratio: 3 / 4, focusY: 1 });
  assert.equal(focus.sy, 800);
});

test('describeApiError says something usable for each common status', () => {
  assert.match(describeApiError(401), /did not accept this token/);
  assert.match(describeApiError(403), /missing permission/);
  assert.match(describeApiError(404), /could not find/);
  assert.match(describeApiError(409), /changed while you were editing/);
  assert.match(describeApiError(503), /server error/);
  assert.match(describeApiError(418, 'photo save'), /418.*photo save/);
});

test('commit messages are clear and stable', () => {
  assert.equal(buildCommitMessage('content'), 'Update site text and section order from Board Studio');
  assert.equal(buildCommitMessage('photo', 'board-nour.webp'), 'Add board-nour.webp to assets from Board Studio');
});

test('replaceCardImage swaps a photo without touching the rest of the file', () => {
  const html = [
    '<div class="board-grid">',
    '<article class="person-card"><div class="portrait portrait-has-image"><img src="assets/board-rahma.webp" alt="Rahma Marei"></div><div><h3>Rahma Marei</h3><p>Head of Electrical</p></div></article>',
    '<article class="person-card"><div class="portrait portrait-placeholder"><span>NO</span><small>PHOTO<br>COMING SOON</small></div><div><h3>Nour Ossama</h3><p>Head of Marketing</p></div></article>',
    '</div>'
  ].join('\n');

  const existing = replaceCardImage(html, 'Rahma Marei', { path: 'assets/board-rahma-2.webp', alt: 'Rahma Marei' });
  assert.equal(existing.changed, true);
  assert.match(existing.html, /<img src="assets\/board-rahma-2\.webp" alt="Rahma Marei">/);
  assert.equal(existing.html.length > 0, true);

  const placeholder = replaceCardImage(html, 'Nour Ossama', { path: 'assets/board-nour.webp', alt: 'Nour Ossama' });
  assert.equal(placeholder.changed, true);
  assert.match(placeholder.html, /<div class="portrait portrait-has-image"><img src="assets\/board-nour\.webp" alt="Nour Ossama"><\/div>/);
  assert.ok(!placeholder.html.includes('portrait-placeholder'), 'placeholder is gone');

  const untouched = html.split('\n').slice(0, 1).join('\n');
  assert.ok(placeholder.html.startsWith(untouched), 'the rest of the file is preserved');

  const missing = replaceCardImage(html, 'Nobody Here', { path: 'assets/x.webp', alt: 'x' });
  assert.equal(missing.changed, false);
  assert.match(missing.reason, /not found/);
});

test('every editable section names a root and a heading selector', () => {
  SECTIONS.forEach(section => {
    assert.ok(section.key && section.label);
    assert.match(section.root, /^[.#]/);
    assert.ok(section.heading);
  });
});

test('replaceMosaicTile puts a photo in one school gallery slot', () => {
  const html = [
    '<article class="school-gallery-group" id="ils"><div class="school-gallery-head"><h3>International Liberty Schools <em>ILS</em></h3></div><div class="school-mosaic">',
    '<div class="mosaic-tile mosaic-feature"><span>ILS · 01</span><b>Students meet the ROV</b><small>Photo to add</small></div>',
    '<div class="mosaic-tile mosaic-small"><span>ILS · 02</span><b>Inside the build</b><small>Photo to add</small></div>',
    '</div></article>',
    '<article class="school-gallery-group" id="fls"><div class="school-mosaic">',
    '<div class="mosaic-tile"><span>FLS · 01</span><b>Students meet the ROV</b><small>Photo to add</small></div>',
    '</div></article>'
  ].join('');

  const first = replaceMosaicTile(html, { galleryId: 'ils', index: 0 }, { path: 'assets/photo-ils.webp', alt: 'Workshop at ILS' });
  assert.equal(first.changed, true);
  assert.match(first.html, /<div class="mosaic-tile mosaic-has-photo mosaic-feature"><img class="mosaic-photo" src="assets\/photo-ils\.webp" alt="Workshop at ILS"><span>ILS · 01<\/span><b>Students meet the ROV<\/b><\/div>/);
  assert.ok(!first.html.includes('Photo to add</small>') || first.html.includes('ILS · 02</span><b>Inside the build</b><small>Photo to add</small>'), 'only the chosen slot loses its placeholder line');

  const second = replaceMosaicTile(html, { galleryId: 'ils', index: 1 }, { path: 'assets/photo-2.webp', alt: 'Build' });
  assert.equal(second.changed, true);
  assert.match(second.html, /ILS · 02<\/span><b>Inside the build<\/b><\/div>/, 'the second slot is the one changed');

  const fls = replaceMosaicTile(html, { galleryId: 'fls', index: 0 }, { path: 'assets/photo-3.webp', alt: 'FLS' });
  assert.equal(fls.changed, true);
  assert.ok(fls.html.includes('assets/photo-ils') === false, 'other galleries untouched');

  const missingGallery = replaceMosaicTile(html, { galleryId: 'zas', index: 0 }, { path: 'x.webp', alt: 'x' });
  assert.equal(missingGallery.changed, false);
  assert.match(missingGallery.reason, /not found/);

  const missingSlot = replaceMosaicTile(html, { galleryId: 'ils', index: 7 }, { path: 'x.webp', alt: 'x' });
  assert.equal(missingSlot.changed, false);
  assert.match(missingSlot.reason, /does not exist/);
});

// ---------- header links ----------

const navDoc = () => {
  const links = new Map(NAV_LINKS.map(link => [link.key, { textContent: link.label, href: link.href, attrs: { href: link.href } }]));
  return {
    querySelector(selector) {
      const match = selector.match(/^\[data-nav="([a-z]+)"\]$/);
      if (!match) return null;
      const element = links.get(match[1]);
      if (!element) return null;
      return {
        get textContent() { return element.textContent; },
        set textContent(value) { element.textContent = value; },
        getAttribute(name) { return element.attrs[name] || null; },
        setAttribute(name, value) { element.attrs[name] = value; }
      };
    }
  };
};

test('the header has the five links the site ships', () => {
  assert.deepEqual(NAV_LINKS.map(link => link.key), ['mission', 'vehicles', 'campaign', 'board', 'portal']);
  assert.equal(readNav(navDoc()).length, 5);
});

test('a fragment target points at the home page from any other page', () => {
  assert.equal(resolveNavHref('#team', 'index.html'), '#team');
  assert.equal(resolveNavHref('#team', 'schools.html'), 'index.html#team');
  assert.equal(resolveNavHref('schools.html', 'schools.html'), 'schools.html');
  assert.equal(resolveNavHref('https://example.org/x', 'schools.html'), 'https://example.org/x');
});

test('only safe header targets are accepted', () => {
  ['#team', '#mission', 'schools.html', 'index.html#top', 'portal.html', 'https://example.org'].forEach(href => {
    assert.equal(validateNavHref(href), true, href);
  });
  ['javascript:alert(1)', 'data:text/html,x', 'http://insecure.example', '#', '', 'index.html#a b', 'ftp://x'].forEach(href => {
    assert.equal(validateNavHref(href), false, href);
  });
});

test('saved header links are cleaned and unknown keys dropped', () => {
  const nav = normalizeNav([
    { key: 'mission', label: '  What we do  ', href: ' #mission ' },
    { key: 'nope', label: 'Nope', href: '#x' },
    { key: 'board', label: '', href: '' }
  ]);
  assert.deepEqual(nav, [{ key: 'mission', label: 'What we do', href: '#mission' }]);

  // An entry with neither a label nor a target is dropped, not half-saved.
  assert.deepEqual(normalizeNav([{ key: 'board', label: '', href: '' }]), []);
  // A label alone keeps the live target.
  assert.deepEqual(normalizeNav([{ key: 'board', label: 'Our board' }]), [{ key: 'board', label: 'Our board', href: '#team' }]);
});

test('applyNav writes labels and page-correct targets', () => {
  const doc = navDoc();
  const applied = applyNav(doc, [{ key: 'board', label: 'Our board', href: '#team' }], { page: 'schools.html' });
  assert.equal(applied, 1);
  const element = doc.querySelector('[data-nav="board"]');
  assert.equal(element.textContent, 'Our board');
  assert.equal(element.getAttribute('href'), 'index.html#team');
});

test('applyNav ignores an unsafe target but still sets the label', () => {
  const doc = navDoc();
  applyNav(doc, [{ key: 'mission', label: 'About us', href: 'javascript:alert(1)' }]);
  const element = doc.querySelector('[data-nav="mission"]');
  assert.equal(element.textContent, 'About us');
  assert.equal(element.getAttribute('href'), '#mission');
});

// ---------- videos ----------

test('YouTube links are recognised in every shape people paste', () => {
  const id = 'dQw4w9WgXcQ';
  ['https://www.youtube.com/watch?v=' + id,
    'https://youtu.be/' + id + '?si=abc',
    'https://www.youtube.com/watch?v=' + id + '&t=42s',
    'https://www.youtube.com/embed/' + id,
    'https://www.youtube.com/shorts/' + id,
    id].forEach(value => assert.equal(parseYouTubeId(value), id, value));
  ['', 'https://vimeo.com/12345', 'not a link', 'https://youtube.com/watch?v=short'].forEach(value => {
    assert.equal(parseYouTubeId(value), null, value);
  });
});

test('the embed is muted, looped and without controls', () => {
  const url = youtubeEmbedUrl('dQw4w9WgXcQ');
  assert.match(url, /^https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?/);
  assert.match(url, /autoplay=1/);
  assert.match(url, /mute=1/);
  assert.match(url, /loop=1/);
  assert.match(url, /playlist=dQw4w9WgXcQ/);
  assert.match(url, /controls=0/);
});

test('video files land in assets/ with the site naming', () => {
  assert.equal(videoAssetPathFor('hero', 'Welcome Reel'), 'assets/hero-welcome-reel.mp4');
  assert.equal(videoAssetPathFor('gallery', 'Workshop'), 'assets/video-workshop.mp4');
  assert.equal(videoAssetPathFor('hero', '', ['assets/hero-welcome.mp4']), 'assets/hero-welcome-2.mp4');
});

test('the welcome video can be swapped for an mp4 or a YouTube link', () => {
  const html = '<section class="hero"><div class="hero-media"><video class="hero-background-video" data-desktop-src="assets/hero-landscape.mp4" data-mobile-src="assets/hero-video.mp4" autoplay muted loop playsinline preload="metadata" aria-label="old"></video><div class="hero-video-meta">x</div></div></section>';

  const file = replaceHeroVideo(html, { kind: 'file', path: 'assets/hero-new.mp4', alt: 'Team at work' });
  assert.equal(file.changed, true);
  assert.match(file.html, /data-desktop-src="assets\/hero-new\.mp4"/);
  assert.match(file.html, /data-mobile-src="assets\/hero-new\.mp4"/);
  assert.match(file.html, /aria-label="Team at work"/);
  assert.ok(file.html.includes('<div class="hero-video-meta">x</div>'), 'the rest of the hero is untouched');

  const link = replaceHeroVideo(html, { kind: 'youtube', youtubeId: 'dQw4w9WgXcQ', alt: 'Welcome' });
  assert.equal(link.changed, true);
  assert.match(link.html, /<iframe class="hero-background-video hero-youtube"/);
  assert.match(link.html, /youtube\.com\/embed\/dQw4w9WgXcQ/);
  assert.ok(!link.html.includes('<video class="hero-background-video"'), 'the video element is gone');

  const nothing = replaceHeroVideo(html, { kind: 'file' });
  assert.equal(nothing.changed, false);
});

test('a gallery card is added inside the video mosaic only', () => {
  const html = [
    '<section class="school-gallery"><div class="school-mosaic behind-waves-mosaic" role="group" aria-label="Videos">',
    '<figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure>',
    '</div></section>',
    '<section class="closing"><div class="closing-orbit"></div></section>'
  ].join('');

  const file = addVideoCard(html, { kind: 'file', path: 'assets/video-clip.mp4', alt: 'Workshop clip' });
  assert.equal(file.changed, true);
  assert.equal(countVideoCards(file.html), 2);
  assert.match(file.html, /<source src="assets\/video-clip\.mp4" type="video\/mp4">/);
  assert.ok(file.html.indexOf('video-clip') < file.html.indexOf('</section>'), 'the card lands before the section closes');
  assert.ok(file.html.includes('<section class="closing">'), 'the rest of the page is untouched');

  const link = addVideoCard(html, { kind: 'youtube', youtubeId: 'dQw4w9WgXcQ', alt: 'Team video' });
  assert.equal(link.changed, true);
  assert.match(link.html, /<iframe class="gallery-media gallery-youtube"/);

  const nothing = addVideoCard(html, { kind: 'file' });
  assert.equal(nothing.changed, false);
  assert.match(nothing.reason, /file or a YouTube link/);

  const missing = addVideoCard('<html></html>', { kind: 'file', path: 'x.mp4' });
  assert.equal(missing.changed, false);
  assert.match(missing.reason, /not found/);
});

test('a full gallery refuses one more card', () => {
  const cards = Array.from({ length: 8 }, () => '<figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure>').join('');
  const html = `<div class="school-mosaic behind-waves-mosaic">${cards}</div>`;
  const result = addVideoCard(html, { kind: 'file', path: 'assets/x.mp4' });
  assert.equal(result.changed, false);
  assert.match(result.reason, /8 videos/);
});

test('saving a page bumps the service worker cache', () => {
  const bumped = bumpServiceWorkerCache("const CACHE_NAME = 'marinexperts-site-v28';");
  assert.equal(bumped.changed, true);
  assert.equal(bumped.cacheName, 'marinexperts-site-v29');
  assert.match(bumped.source, /marinexperts-site-v29/);
  assert.equal(bumpServiceWorkerCache('nothing here').changed, false);
});

test('the Behind the Waves preset matches the card shape', () => {
  const preset = IMAGE_PRESETS.behind;
  assert.ok(preset, 'the preset exists');
  assert.equal(preset.width, 900);
  assert.equal(preset.height, 1200);
  assert.equal(preset.ratio, 3 / 4);
  assert.equal(preset.prefix, 'moment');
  assert.equal(assetPathFor('behind', 'Workshop day', []), 'assets/moment-workshop-day.webp');
});

test('a photo card joins the same mosaic as the video cards', () => {
  const html = [
    '<section class="school-gallery"><div class="school-mosaic behind-waves-mosaic" role="group" aria-label="Behind the Waves gallery">',
    '<figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure>',
    '<figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure>',
    '</div></section>',
    '<section class="closing"><div class="closing-orbit"></div></section>'
  ].join('');

  const added = addBehindPhotoCard(html, { path: 'assets/moment-workshop.webp', alt: 'Team at the workshop' });
  assert.equal(added.changed, true);
  assert.equal(countBehindPhotoCards(added.html), 1);
  assert.equal(countBehindCards(added.html), 3);
  assert.equal(countVideoCards(added.html), 2);
  assert.match(added.html, /<figure class="mosaic-tile behind-video-card behind-photo-card">\s*<div class="behind-video-frame">/);
  assert.match(added.html, /<img class="gallery-media behind-photo-media" src="assets\/moment-workshop\.webp" alt="Team at the workshop" loading="lazy">/);
  assert.ok(added.html.indexOf('moment-workshop') < added.html.indexOf('</section>'), 'the card lands before the section closes');
  assert.ok(added.html.includes('<section class="closing">'), 'the rest of the page is untouched');
  assert.equal(countBehindPhotoCards(html), 0, 'the input is not mutated');

  const withCaption = addBehindPhotoCard(html, { path: 'assets/moment-a.webp', alt: 'A', caption: 'Pool test' });
  assert.match(withCaption.html, /<b class="behind-photo-label">Pool test<\/b>/);

  const quiet = addBehindPhotoCard(html, { path: 'assets/moment-b.webp', alt: 'B' });
  assert.doesNotMatch(quiet.html, /behind-photo-label/, 'no caption means no label');

  const escaped = addBehindPhotoCard(html, { path: 'assets/moment-c.webp', alt: 'A "quoted" alt', caption: 'A & B' });
  assert.match(escaped.html, /alt="A &quot;quoted&quot; alt"/);
  assert.match(escaped.html, />A &amp; B</);

  const nothing = addBehindPhotoCard(html, {});
  assert.equal(nothing.changed, false);
  assert.match(nothing.reason, /photo path/);

  const missing = addBehindPhotoCard('<html></html>', { path: 'x.webp' });
  assert.equal(missing.changed, false);
  assert.match(missing.reason, /not found/);
});

test('the Behind the Waves mosaic stops at its card cap', () => {
  const cards = Array.from({ length: BEHIND_LIMITS.maxCards }, () =>
    '<figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure>').join('');
  const html = `<div class="school-mosaic behind-waves-mosaic">${cards}</div>`;
  const result = addBehindPhotoCard(html, { path: 'assets/moment-x.webp' });
  assert.equal(result.changed, false);
  assert.match(result.reason, new RegExp(`${BEHIND_LIMITS.maxCards} cards`));
});

test('a photo card and a video card can both be added in turn', () => {
  const html = '<div class="school-mosaic behind-waves-mosaic"><figure class="mosaic-tile behind-video-card"><div class="behind-video-frame"><video class="gallery-media"></video></div></figure></div>';
  const withPhoto = addBehindPhotoCard(html, { path: 'assets/moment-one.webp', alt: 'One' });
  const withVideo = addVideoCard(withPhoto.html, { kind: 'file', path: 'assets/video-two.mp4', alt: 'Two' });
  assert.equal(countBehindCards(withVideo.html), 3);
  assert.equal(countBehindPhotoCards(withVideo.html), 1);
  assert.equal(countVideoCards(withVideo.html), 2);
  assert.ok(withVideo.html.indexOf('video-two') > withVideo.html.indexOf('moment-one'), 'new cards append after the existing ones');
});

test('a photo fills one tile of the home page teaser', () => {
  const html = [
    '<div class="school-preview-mosaic" aria-hidden="true">',
    '<div class="school-preview-tile preview-feature" data-community="field-notes"><span>FIELD NOTES / SCHOOL VISITS</span><b>Photo gallery</b><small>Images coming soon</small></div>',
    '<div class="school-preview-tile preview-top" data-community="ils"><span>ILS</span></div>',
    '<div class="preview-shade"></div>',
    '</div>'
  ].join('');

  const field = replaceCommunityTile(html, 'field-notes', { path: 'assets/photo-notes.webp', alt: 'Field notes' });
  assert.equal(field.changed, true);
  assert.match(field.html, /class="school-preview-tile preview-feature has-photo" data-community="field-notes"><img class="preview-photo" src="assets\/photo-notes\.webp" alt="Field notes" loading="lazy">/);
  assert.doesNotMatch(field.html, /Images coming soon/);

  const school = replaceCommunityTile(html, 'ils', { path: 'assets/photo-ils.webp', alt: 'ILS visit' });
  assert.equal(school.changed, true);
  assert.match(school.html, /preview-top has-photo" data-community="ils"><img class="preview-photo"/);

  const again = replaceCommunityTile(school.html, 'ils', { path: 'assets/photo-ils-2.webp', alt: 'Second' });
  assert.equal((again.html.match(/preview-photo/g) || []).length, 1, 'replacing a tile leaves one photo');
  assert.match(again.html, /assets\/photo-ils-2\.webp/);
  assert.match(again.html, /has-photo/);

  const unknown = replaceCommunityTile(html, 'nope', { path: 'x.webp' });
  assert.equal(unknown.changed, false);
  assert.match(unknown.reason, /not found/);

  const noPath = replaceCommunityTile(html, 'ils', {});
  assert.equal(noPath.changed, false);
});

test('the teaser tiles are the four the page shows', () => {
  assert.deepEqual(COMMUNITY_TILES.map(tile => tile.key), ['field-notes', 'ils', 'fls', 'zas']);
  assert.equal(COMMUNITY_TILES[0].gallery, null, 'field notes takes its own photo');
  assert.deepEqual(COMMUNITY_TILES.slice(1).map(tile => tile.gallery), ['ils', 'fls', 'zas']);
});

test('the schools hero takes a photo, an mp4 or a YouTube link', () => {
  const html = '<section class="subhero"><div class="subhero-media" data-hero-media aria-hidden="true"></div><h1>The next wave</h1><p>Copy.</p></section>';

  const photo = setHeroMedia(html, { kind: 'photo', path: 'assets/photo-hero.webp', alt: 'Students at a school' });
  assert.equal(photo.changed, true);
  assert.match(photo.html, /<div class="subhero-media" data-hero-media aria-hidden="true"><img class="subhero-background-photo" src="assets\/photo-hero\.webp" alt="" loading="lazy"><\/div>/);

  const video = setHeroMedia(html, { kind: 'file', path: 'assets/hero-clip.mp4', alt: 'Workshop clip' });
  assert.match(video.html, /<video class="subhero-background-video" autoplay muted loop playsinline preload="metadata" aria-label="Workshop clip"><source src="assets\/hero-clip\.mp4" type="video\/mp4">/);

  const link = setHeroMedia(html, { kind: 'youtube', youtubeId: 'dQw4w9WgXcQ', alt: 'Team video' });
  assert.match(link.html, /<iframe class="subhero-background-video subhero-background-youtube" src="https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?/);

  const again = setHeroMedia(photo.html, { kind: 'photo', path: 'assets/photo-hero-2.webp' });
  assert.equal((again.html.match(/subhero-media/g) || []).length, 1, 'one media slot at a time');
  assert.equal((again.html.match(/subhero-background-photo/g) || []).length, 1, 'one background at a time');
  assert.match(again.html, /photo-hero-2/);

  const nothing = setHeroMedia(html, {});
  assert.equal(nothing.changed, false);
  assert.match(nothing.reason, /photo, an mp4 or a YouTube link/);

  const legacy = setHeroMedia('<section class="subhero"><h1>An older page</h1></section>', { kind: 'file', path: 'assets/clip.mp4' });
  assert.equal(legacy.changed, true);
  assert.match(legacy.html, /^<section class="subhero"><div class="subhero-media" data-hero-media aria-hidden="true"><video class="subhero-background-video"/);

  const missing = setHeroMedia('<section class="hero"></section>', { kind: 'photo', path: 'x.webp' });
  assert.equal(missing.changed, false);
  assert.match(missing.reason, /not found/);
});

test('a card holds its own photos, up to eleven', () => {
  const card = (n, photos) =>
    `<div class="mosaic-tile mosaic-small"><span>ILS · 0${n}</span><b>Card ${n}</b>${photos.map(p => `<img class="mosaic-photo" src="assets/p${p}.webp" alt="a${p}">`).join('')}<small>Photo to add</small></div>`;
  const start = `<article class="school-gallery-group" id="ils"><div class="school-gallery-head"><h3>ILS</h3></div><div class="school-mosaic" id="ils-cards">${card(1, [])}${card(2, [2])}</div></article>`;

  const cards = readCardGalleries(start, 'ils-cards');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].photos.length, 0);
  assert.equal(cards[1].photos[0].path, 'assets/p2.webp');
  assert.equal(cards[1].caption, 'Card 2');

  const added = addCardPhoto(start, 'ils-cards', 0, { path: 'assets/new.webp', alt: 'Workshop' });
  assert.equal(added.changed, true);
  assert.equal(added.count, 1);
  const after = readCardGalleries(added.html, 'ils-cards');
  assert.equal(after[0].photos.length, 1);
  const firstCard = added.html.slice(added.html.indexOf('ILS · 01'), added.html.indexOf('ILS · 02'));
  assert.ok(!firstCard.includes('<small>Photo to add</small>'));
  assert.ok(added.html.includes('mosaic-tile mosaic-has-photo'));

  let html = start;
  for (let n = 0; n < 10; n += 1) {
    const step = addCardPhoto(html, 'ils-cards', 1, { path: `assets/more-${n}.webp`, alt: 'More' });
    assert.equal(step.changed, true);
    html = step.html;
  }
  const full = addCardPhoto(html, 'ils-cards', 1, { path: 'assets/too-many.webp', alt: 'No' });
  assert.equal(full.changed, false);
  assert.match(full.reason, /11/);
  assert.equal(CARD_LIMITS.maxPhotos, 11);

  const reordered = moveCardPhoto(start, 'ils-cards', 1, 0, 0);
  assert.equal(reordered.changed, false);
  const withTwo = addCardPhoto(addCardPhoto(start, 'ils-cards', 1, { path: 'assets/second.webp', alt: 'Two' }).html, 'ils-cards', 1, { path: 'assets/third.webp', alt: 'Three' }).html;
  assert.deepEqual(readCardGalleries(withTwo, 'ils-cards')[1].photos.map(p => p.path), ['assets/p2.webp', 'assets/second.webp', 'assets/third.webp']);
  const moved = moveCardPhoto(withTwo, 'ils-cards', 1, 2, 0);
  assert.equal(moved.changed, true);
  assert.deepEqual(readCardGalleries(moved.html, 'ils-cards')[1].photos.map(p => p.path), ['assets/third.webp', 'assets/p2.webp', 'assets/second.webp']);

  const removed = removeCardPhoto(withTwo, 'ils-cards', 1, 0);
  assert.equal(removed.changed, true);
  assert.equal(readCardGalleries(removed.html, 'ils-cards')[1].photos.length, 2);
  assert.equal(removeCardPhoto(withTwo, 'ils-cards', 1, 9).changed, false);
  assert.equal(readCardGalleries(start, 'nope-cards').length, 0);
});


test('announcements: a photo, a video, a letter and a file are told apart', () => {
  assert.equal(announcementKind({ name: 'IMG_4021.HEIC', type: '' }), 'photo');
  assert.equal(announcementKind({ name: 'shot.jpg', type: 'image/jpeg' }), 'photo');
  assert.equal(announcementKind({ name: 'reel.mp4', type: 'video/mp4' }), 'video');
  assert.equal(announcementKind({ name: 'letter.pdf', type: 'application/pdf' }), 'letter');
  assert.equal(announcementKind({ name: 'report.docx', type: '' }), 'letter');
  assert.equal(announcementKind({ name: 'bundle.zip', type: 'application/zip' }), 'file');
  assert.equal(announcementKind(null), 'file');
});

test('announcements: the saved path is readable and never overwrites another file', () => {
  assert.equal(announcementAssetPath('Workshop photos from ILS!', 'x.webp', 'webp', []), 'assets/announcement-workshop-photos-from-ils.webp');
  assert.equal(
    announcementAssetPath('Workshop photos from ILS!', 'x.webp', 'webp', ['assets/announcement-workshop-photos-from-ils.webp']),
    'assets/announcement-workshop-photos-from-ils-2.webp'
  );
  // A title with nothing usable falls back to the file name, then to a plain word.
  assert.equal(announcementAssetPath('!!!', 'Team photo.pdf', 'pdf', []), 'assets/announcement-team-photo.pdf');
  assert.equal(announcementAssetPath('', '', '', []), 'assets/announcement-announcement.bin');
});

test('announcements: the file is rebuilt into a shape the members page can trust', () => {
  const messy = [
    { id: 'b', title: 'Second', body: 'body', date: '2026-12-02T10:00:00.000Z', media: [{ type: 'photo', path: 'assets/b.webp' }] },
    { id: 'a', title: 'Newer', body: 'body', date: '2026-12-09T10:00:00.000Z', media: [{ type: 'nonsense', path: 'assets/a.pdf', caption: 'Letter' }, { path: '' }] },
    { id: 'c', title: '   ', body: 'no title' },
    null,
    'nope'
  ];
  const clean = normalizeAnnouncements(messy);
  assert.deepEqual(clean.map(item => item.title), ['Newer', 'Second']);
  assert.deepEqual(clean[0].media.map(item => item.type), ['file']);
  assert.equal(clean[0].media[0].caption, 'Letter');
  assert.equal(clean[0].media[0].name, 'a.pdf');
  assert.equal(clean[0].notifiedAt, null);
  assert.equal(clean[1].media.length, 1);

  assert.deepEqual(normalizeAnnouncements(null), []);
  assert.deepEqual(normalizeAnnouncements({ announcements: [{ title: 'Wrapped', date: '2026-12-01' }] }).map(item => item.title), ['Wrapped']);

  const json = announcementJson(clean);
  assert.ok(json.endsWith('\n'));
  assert.deepEqual(normalizeAnnouncements(JSON.parse(json)).map(item => item.title), ['Newer', 'Second']);
  assert.equal(ANNOUNCEMENTS_PATH, 'assets/announcements.json');
  assert.ok(ANNOUNCEMENT_LIMITS.videoBytes > ANNOUNCEMENT_LIMITS.fileBytes);
});

test('announcements: ids stay unique enough for a list', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newAnnouncementId()));
  assert.equal(ids.size, 200);
  assert.match(newAnnouncementId(0), /^ann-0-/);
});
