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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', applySavedContent, { once: true });
} else {
  applySavedContent();
}
