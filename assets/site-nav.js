import { CONTENT_PATH, applyNav } from './site-content-core.mjs';

// The header is shared by every page, so the studio's saved labels and targets
// are applied here on the pages that do not carry the full content script.
const pageName = () => (location.pathname.split('/').pop() || 'index.html');

async function applySavedNav() {
  try {
    const response = await fetch(CONTENT_PATH, { cache: 'no-store' });
    if (!response.ok) return;
    const content = await response.json();
    applyNav(document, content.nav, { page: pageName() });
  } catch (error) {
    // A missing or broken file must never break the page.
    console.warn('MarineXperts: saved header links were not applied.', error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', applySavedNav, { once: true });
} else {
  applySavedNav();
}
