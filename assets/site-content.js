import { CONTENT_PATH, applyContent } from './site-content-core.mjs';

async function applySavedContent() {
  try {
    const response = await fetch(CONTENT_PATH, { cache: 'no-store' });
    if (!response.ok) return;
    const content = await response.json();
    applyContent(document, content, { page: location.pathname.split('/').pop() || 'index.html' });
  } catch (error) {
    // A missing or broken file must never break the page.
    console.warn('MarineXperts: saved site content was not applied.', error);
  }
}

// The preview collages on the home page fill themselves from the galleries they
// open: the first photo of each card, read straight from the gallery page. A card
// with no photo yet leaves its tile showing its label, so a photo added in the
// studio shows up here without a second save and without touching index.html.
const TEASER_PAGES = [
  {
    page: 'schools.html',
    fill(doc) {
      const tiles = [...document.querySelectorAll('.school-preview-tile[data-community]')];
      const shown = new Set();
      // The three school tiles own the first photo of their gallery.
      tiles.filter(tile => !tile.dataset.gallery).forEach(tile => {
        const photo = doc.querySelector(`#${tile.dataset.community} img.mosaic-photo`);
        const path = photo && photo.getAttribute('src');
        if (path) shown.add(path);
        setTilePhoto(tile, photo);
      });
      // A tile bound to a gallery takes the first photo that gallery is not
      // already showing elsewhere in the collage, so one frame never appears
      // twice. If there is no other photo, the tile stays a label panel.
      tiles.filter(tile => tile.dataset.gallery).forEach(tile => {
        const photos = [...doc.querySelectorAll(`#${tile.dataset.gallery} img.mosaic-photo`)];
        setTilePhoto(tile, photos.find(photo => !shown.has(photo.getAttribute('src'))) || null);
      });
    }
  },
  {
    page: 'behind-the-waves.html',
    fill(doc) {
      const cards = doc.querySelectorAll('#behind-cards .mosaic-tile');
      document.querySelectorAll('.school-preview-tile[data-behind]').forEach(tile => {
        const card = cards[Number(tile.dataset.behind) - 1];
        const photo = card ? card.querySelector('img.mosaic-photo') : null;
        if (photo) photo.caption = (card.querySelector('b')?.textContent || '').trim();
        setTilePhoto(tile, photo, photo ? photo.caption : '');
      });
    }
  }
];

function setTilePhoto(tile, photo, caption) {
  const current = tile.querySelector('img.preview-photo');
  const label = tile.querySelector('span');
  const note = tile.querySelector('small');
  if (!tile.dataset.label && label) tile.dataset.label = label.textContent.trim();
  if (!photo) {
    if (current) current.remove();
    tile.classList.remove('has-photo');
    if (label && tile.dataset.label) label.textContent = tile.dataset.label;
    if (note) note.hidden = false;
    return;
  }
  const path = photo.getAttribute('src') || '';
  if (!path) return;
  const alt = photo.getAttribute('alt') || '';
  if (current) {
    if (current.getAttribute('src') !== path) current.setAttribute('src', path);
    if (current.getAttribute('alt') !== alt) current.setAttribute('alt', alt);
  } else {
    const image = document.createElement('img');
    image.className = 'preview-photo';
    image.src = path;
    image.alt = alt;
    image.loading = 'lazy';
    tile.insertBefore(image, tile.firstChild);
    tile.classList.add('has-photo');
  }
  // A tile that carries its own wording keeps it, and drops the "images coming
  // soon" note once it has a photo to show.
  if (note) note.hidden = true;
  // The four Behind the Waves tiles name the card they show, except the big
  // feature tile, which keeps the section's own name.
  if (label && caption && tile.dataset.behind && tile.dataset.behind !== '1') {
    label.textContent = caption.toUpperCase();
  }
}

async function fillTeaserPreviews() {
  for (const group of TEASER_PAGES) {
    try {
      const response = await fetch(`${group.page}?fresh=1`, { cache: 'no-store' });
      if (!response.ok) continue;
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      group.fill(doc);
    } catch (error) {
      // Offline, or the gallery page did not load: keep the photos in the markup.
    }
  }
}

function startContent() {
  applySavedContent();
  fillTeaserPreviews();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startContent, { once: true });
} else {
  startContent();
}
