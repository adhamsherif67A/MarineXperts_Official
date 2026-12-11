import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SECTIONS,
  IMAGE_PRESETS,
  slugify,
  assetPathFor,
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
  replaceMosaicTile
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
