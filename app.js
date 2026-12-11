const navigationEntry = performance.getEntriesByType('navigation')[0];
if (navigationEntry?.type === 'reload') {
  history.scrollRestoration = 'manual';
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  window.scrollTo(0, 0);
}

const menuButton = document.querySelector('.menu-toggle');
const topbar = menuButton?.closest('.topbar');
const setMenuOpen = open => {
  if (!menuButton || !topbar) return;
  topbar.classList.toggle('menu-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
};
if (menuButton && topbar) {
  menuButton.addEventListener('click', () => setMenuOpen(!topbar.classList.contains('menu-open')));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && topbar.classList.contains('menu-open')) {
      setMenuOpen(false);
      menuButton.focus();
    }
  });
}

const heroVideo = document.querySelector('.hero-background-video');
// The welcome video can be a YouTube embed instead of a video element.
if (heroVideo && heroVideo.tagName === 'VIDEO') {
  const mobileLayout = window.matchMedia('(max-width: 640px)');
  const updateHeroVideo = () => {
    const source = mobileLayout.matches ? heroVideo.dataset.mobileSrc : heroVideo.dataset.desktopSrc;
    if (heroVideo.getAttribute('src') === source) return;
    heroVideo.setAttribute('src', source);
    heroVideo.load();
    heroVideo.play().catch(() => {});
  };
  updateHeroVideo();
  if (mobileLayout.addEventListener) mobileLayout.addEventListener('change', updateHeroVideo);
  else mobileLayout.addListener(updateHeroVideo);
}

const campaignImpact = document.querySelector('.campaign-impact');
const campaignCounters = [...document.querySelectorAll('[data-count-up]')];
if (campaignImpact && campaignCounters.length) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const startCampaignCount = () => {
    if (reducedMotion) return;
    const formatter = new Intl.NumberFormat();
    const counters = campaignCounters.map(element => ({
      element,
      target: Number(element.dataset.target),
      suffix: element.dataset.suffix || ''
    }));
    counters.forEach(({ element, suffix }) => { element.textContent = `0${suffix}`; });
    const startedAt = performance.now();
    const duration = 4200;
    const update = now => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      counters.forEach(({ element, target, suffix }) => {
        element.textContent = `${formatter.format(Math.floor(target * eased))}${suffix}`;
      });
      if (progress < 1) requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
  };
  if ('IntersectionObserver' in window) {
    const campaignObserver = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        campaignObserver.disconnect();
        startCampaignCount();
      }
    }, { threshold: .2 });
    campaignObserver.observe(campaignImpact);
  } else {
    startCampaignCount();
  }
}

topbar?.querySelectorAll('.nav-links a').forEach(link => link.addEventListener('click', () => setMenuOpen(false)));

const revealItems = document.querySelectorAll('.intro-body,.stat-band,.vehicle-card,.recognition-card,.school-photo,.school-teaser-copy,.school-gallery-preview,.school-gallery-group,.person-card,.gallery-tile,.value-grid article');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
  }), { threshold: .1 });
  revealItems.forEach((item, index) => { item.classList.add('reveal'); item.style.transitionDelay = `${(index % 4) * 70}ms`; observer.observe(item); });
}

document.querySelectorAll('.vehicle-image').forEach(panel => {
  const name = panel.classList.contains('image-mako') ? 'mako' : panel.classList.contains('image-orca') ? 'orca' : null;
  if (!name) return;
  panel.querySelector('.mini-rov')?.remove();
  const image = document.createElement('img');
  image.className = 'vehicle-cutout';
  image.src = name === 'mako' ? 'assets/mako.webp' : 'assets/orca.webp';
  image.alt = `${name === 'orca' ? 'Orca' : 'Mako'}, MarineXperts remotely operated vehicle`;
  panel.append(image);
});

const journeyTrack = document.querySelector('.journey-track');
if (journeyTrack) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    journeyTrack.style.setProperty('--journey-progress', '100%');
  } else {
    let queued = false;
    const updateJourneyProgress = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        const rect = journeyTrack.getBoundingClientRect();
        const point = window.innerHeight * 0.68;
        const progress = Math.min(1, Math.max(0, (point - rect.top) / Math.max(1, rect.height)));
        journeyTrack.style.setProperty('--journey-progress', `${Math.round(progress * 100)}%`);
        queued = false;
      });
    };
    window.addEventListener('scroll', updateJourneyProgress, { passive: true });
    window.addEventListener('resize', updateJourneyProgress);
    updateJourneyProgress();
  }
}

// Every card is its own gallery. It shows one of its photos at a time, changes
// to the next every four seconds, and opens the whole set when a visitor taps it.
const galleryCards = [...document.querySelectorAll('.school-mosaic .mosaic-tile')]
  .map(tile => ({ tile, photos: [...tile.querySelectorAll('img.mosaic-photo')] }))
  .filter(card => card.photos.length);

if (galleryCards.length) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STEP_MS = 4000;

  galleryCards.forEach(({ tile, photos }) => {
    photos.forEach((photo, index) => {
      photo.classList.toggle('is-current', index === 0);
    });
    tile.dataset.photoCount = String(photos.length);
    if (photos.length > 1) tile.classList.add('has-slides');
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', `${(tile.querySelector('b')?.textContent || 'Photo').trim()}, ${photos.length} photo${photos.length === 1 ? '' : 's'}`);
  });

  // One clock for the page: each card moves on its own beat, staggered a little
  // so the row does not flash in unison.
  let cardIndex = 0;
  let held = false;
  let resumeTimer = null;
  const advanceAll = () => {
    if (held || document.hidden || document.body.classList.contains('lightbox-open')) return;
    if (reducedMotion.matches) return;
    galleryCards.forEach(({ tile, photos }) => {
      if (photos.length < 2) return;
      if (!tile.dataset.visible || tile.dataset.visible === 'false') return;
      const current = photos.findIndex(photo => photo.classList.contains('is-current'));
      const next = (current + 1) % photos.length;
      photos[current]?.classList.remove('is-current');
      photos[next]?.classList.add('is-current');
    });
    cardIndex += 1;
  };
  const hold = () => {
    held = true;
    if (resumeTimer) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => { held = false; }, 9000);
  };
  galleryCards.forEach(({ tile }) => {
    ['pointerdown', 'touchstart', 'mouseenter', 'focusin'].forEach(type => {
      tile.addEventListener(type, hold, { passive: true });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        entries.forEach(entry => { tile.dataset.visible = entry.isIntersecting ? 'true' : 'false'; });
      }, { threshold: 0.35 }).observe(tile);
    }
  });
  setInterval(advanceAll, STEP_MS);

  // The full set, full screen.
  const lightbox = document.createElement('div');
  lightbox.className = 'gallery-lightbox';
  lightbox.hidden = true;
  lightbox.innerHTML = '<div class="gallery-lightbox-inner" role="dialog" aria-modal="true" aria-label="Photos on this card">'
    + '<button class="gallery-lightbox-close" type="button" aria-label="Close the photos">✕</button>'
    + '<p class="gallery-lightbox-count" aria-live="polite"></p>'
    + '<div class="gallery-lightbox-strip"></div>'
    + '<button class="gallery-lightbox-arrow is-prev" type="button" aria-label="Previous photo">‹</button>'
    + '<button class="gallery-lightbox-arrow is-next" type="button" aria-label="Next photo">›</button>'
    + '</div>';
  document.body.append(lightbox);
  const strip = lightbox.querySelector('.gallery-lightbox-strip');
  const counter = lightbox.querySelector('.gallery-lightbox-count');
  let opener = null;

  const cardsInLightbox = () => [...strip.children];
  const updateCounter = () => {
    const cards = cardsInLightbox();
    if (!cards.length) return;
    const width = cards[0].getBoundingClientRect().width || 1;
    const index = Math.min(cards.length, Math.round(strip.scrollLeft / width) + 1);
    counter.textContent = `${index} / ${cards.length}`;
  };
  const stepLightbox = direction => {
    const cards = cardsInLightbox();
    if (!cards.length) return;
    const width = cards[0].getBoundingClientRect().width || strip.clientWidth;
    strip.scrollBy({ left: direction * width, behavior: 'smooth' });
  };
  const closeLightbox = () => {
    lightbox.hidden = true;
    document.body.classList.remove('lightbox-open');
    strip.replaceChildren();
    if (opener) opener.focus();
  };
  const openLightbox = tile => {
    const photos = [...tile.querySelectorAll('img.mosaic-photo')];
    if (!photos.length) return;
    const caption = tile.querySelector('b')?.textContent?.trim() || '';
    strip.replaceChildren();
    photos.forEach((photo, index) => {
      const figure = document.createElement('figure');
      figure.className = 'gallery-lightbox-card';
      const image = document.createElement('img');
      image.src = photo.getAttribute('src');
      image.alt = photo.getAttribute('alt') || caption;
      figure.append(image);
      const text = document.createElement('figcaption');
      text.textContent = `${caption}${photos.length > 1 ? ` · ${index + 1}` : ''}`;
      figure.append(text);
      strip.append(figure);
    });
    lightbox.hidden = false;
    document.body.classList.add('lightbox-open');
    opener = tile;
    strip.scrollLeft = 0;
    updateCounter();
    lightbox.querySelector('.gallery-lightbox-close').focus();
  };

  galleryCards.forEach(({ tile }) => {
    let downAt = null;
    tile.addEventListener('pointerdown', event => { downAt = { x: event.clientX, y: event.clientY }; }, { passive: true });
    tile.addEventListener('click', event => {
      if (downAt && Math.abs(event.clientX - downAt.x) + Math.abs(event.clientY - downAt.y) > 12) return;
      openLightbox(tile);
    });
    tile.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      openLightbox(tile);
    });
  });

  lightbox.querySelector('.gallery-lightbox-close').addEventListener('click', closeLightbox);
  lightbox.querySelector('.is-prev').addEventListener('click', () => stepLightbox(-1));
  lightbox.querySelector('.is-next').addEventListener('click', () => stepLightbox(1));
  lightbox.addEventListener('click', event => { if (event.target === lightbox) closeLightbox(); });
  strip.addEventListener('scroll', updateCounter, { passive: true });
  document.addEventListener('keydown', event => {
    if (lightbox.hidden) return;
    if (event.key === 'Escape') { closeLightbox(); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); stepLightbox(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepLightbox(-1); }
  });
}
