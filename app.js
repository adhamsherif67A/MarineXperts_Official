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

// School galleries: swipeable by hand, and one card every four seconds on their
// own. Any touch, wheel, focus or arrow press holds it, then it resumes.
// A section gallery shows the photos that exist. Empty slots are for the studio,
// not for visitors, so they are dropped here and a section with nothing in it
// says so in one line.
document.querySelectorAll('.school-gallery-group').forEach(group => {
  const track = group.querySelector('.school-mosaic');
  if (!track || track.classList.contains('behind-waves-mosaic')) return;
  const tiles = [...track.children];
  tiles.forEach(tile => {
    if (!tile.querySelector('img.mosaic-photo')) tile.classList.add('is-empty');
  });
  const empty = group.querySelector('.gallery-empty');
  const filled = tiles.some(tile => tile.querySelector('img.mosaic-photo'));
  if (empty) empty.hidden = filled;
  if (!filled) group.classList.add('is-empty');
});

const schoolTracks = [...document.querySelectorAll('.school-gallery .school-mosaic')]
  .filter(track => !track.classList.contains('behind-waves-mosaic'));
if (schoolTracks.length) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STEP_MS = 4000;
  const RESUME_MS = 9000;

  const cardStep = track => {
    const first = track.firstElementChild;
    if (!first) return track.clientWidth;
    const gap = parseFloat(getComputedStyle(track).columnGap || '0') || 0;
    return first.getBoundingClientRect().width + gap;
  };

  schoolTracks.forEach(track => {
    track.tabIndex = 0;
    const nav = document.createElement('div');
    nav.className = 'gallery-track-nav';
    let timer = null;
    let resumeTimer = null;
    let visible = true;
    let held = false;

    const advance = () => {
      if (held || !visible || document.hidden) return;
      if (document.body.classList.contains('lightbox-open')) return;
      const max = track.scrollWidth - track.clientWidth - 2;
      if (track.scrollLeft >= max) {
        track.scrollTo({ left: 0, behavior: 'smooth' });
        return;
      }
      track.scrollBy({ left: cardStep(track), behavior: 'smooth' });
    };
    const stop = () => {
      if (timer) { clearInterval(timer); timer = null; }
    };
    const start = () => {
      stop();
      if (reducedMotion.matches) return;
      timer = setInterval(advance, STEP_MS);
    };
    const hold = () => {
      held = true;
      stop();
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => { held = false; start(); }, RESUME_MS);
    };

    [[-1, 'Previous photos', '‹'], [1, 'Next photos', '›']].forEach(([direction, label, glyph]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gallery-track-arrow';
      button.setAttribute('aria-label', label);
      button.textContent = glyph;
      button.addEventListener('click', () => {
        hold();
        track.scrollBy({ left: direction * cardStep(track), behavior: 'smooth' });
      });
      nav.append(button);
    });
    track.parentElement.insertBefore(nav, track);
    // Arrows only when there is something to scroll to.
    const syncNav = () => { nav.hidden = track.scrollWidth - track.clientWidth < 8; };
    syncNav();
    track.querySelectorAll('img').forEach(image => image.addEventListener('load', syncNav));
    window.addEventListener('resize', syncNav);

    ['pointerdown', 'touchstart', 'wheel', 'focusin'].forEach(type => {
      track.addEventListener(type, hold, { passive: true });
    });
    track.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      hold();
      track.scrollBy({ left: (event.key === 'ArrowRight' ? 1 : -1) * cardStep(track), behavior: 'smooth' });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting);
      }, { threshold: 0.3 }).observe(track);
    }
    start();
  });
}

// A card opens the whole set: swipe inside it, arrows, Escape to close. The
// four-second advance stops while it is open.
const lightbox = document.createElement('div');
lightbox.className = 'gallery-lightbox';
lightbox.hidden = true;
lightbox.innerHTML = '<div class="gallery-lightbox-inner" role="dialog" aria-modal="true" aria-label="Gallery photos">'
  + '<button class="gallery-lightbox-close" type="button" aria-label="Close the gallery">✕</button>'
  + '<div class="gallery-lightbox-strip"></div>'
  + '<p class="gallery-lightbox-count" aria-live="polite"></p>'
  + '<button class="gallery-lightbox-arrow is-prev" type="button" aria-label="Previous photo">‹</button>'
  + '<button class="gallery-lightbox-arrow is-next" type="button" aria-label="Next photo">›</button>'
  + '</div>';
document.body.append(lightbox);
const lightboxStrip = lightbox.querySelector('.gallery-lightbox-strip');
const lightboxCount = lightbox.querySelector('.gallery-lightbox-count');
let lightboxOpener = null;

const lightboxCards = () => [...lightboxStrip.children];

const updateLightboxCount = () => {
  const cards = lightboxCards();
  if (!cards.length) return;
  const width = cards[0].getBoundingClientRect().width || 1;
  const index = Math.round(lightboxStrip.scrollLeft / width);
  lightboxCount.textContent = `${Math.min(cards.length, index + 1)} / ${cards.length}`;
};

const moveLightbox = direction => {
  const cards = lightboxCards();
  if (!cards.length) return;
  const width = cards[0].getBoundingClientRect().width || lightboxStrip.clientWidth;
  lightboxStrip.scrollBy({ left: direction * width, behavior: 'smooth' });
};

const closeLightbox = () => {
  lightbox.hidden = true;
  document.body.classList.remove('lightbox-open');
  lightboxStrip.replaceChildren();
  if (lightboxOpener) lightboxOpener.focus();
};

const openLightbox = (track, startIndex) => {
  const cards = [...track.children].filter(tile => tile.querySelector('img.mosaic-photo'));
  if (!cards.length) return;
  lightboxStrip.replaceChildren();
  cards.forEach(tile => {
    const source = tile.querySelector('img.mosaic-photo');
    const caption = tile.querySelector('b')?.textContent?.trim() || '';
    const figure = document.createElement('figure');
    figure.className = 'gallery-lightbox-card';
    const image = document.createElement('img');
    image.src = source.getAttribute('src');
    image.alt = source.getAttribute('alt') || caption;
    figure.append(image);
    if (caption) {
      const text = document.createElement('figcaption');
      text.textContent = caption;
      figure.append(text);
    }
    lightboxStrip.append(figure);
  });
  lightbox.hidden = false;
  document.body.classList.add('lightbox-open');
  lightboxOpener = track;
  const start = cards.findIndex(tile => [...track.children].indexOf(tile) === startIndex);
  requestAnimationFrame(() => {
    const target = lightboxCards()[Math.max(0, start)];
    if (target) lightboxStrip.scrollLeft = target.offsetLeft - lightboxStrip.offsetLeft;
    updateLightboxCount();
    lightbox.querySelector('.gallery-lightbox-close').focus();
  });
};

lightbox.addEventListener('click', event => {
  if (event.target === lightbox) closeLightbox();
});
lightbox.querySelector('.gallery-lightbox-close').addEventListener('click', closeLightbox);
lightbox.querySelector('.is-prev').addEventListener('click', () => moveLightbox(-1));
lightbox.querySelector('.is-next').addEventListener('click', () => moveLightbox(1));
lightboxStrip.addEventListener('scroll', updateLightboxCount, { passive: true });
document.addEventListener('keydown', event => {
  if (lightbox.hidden) return;
  if (event.key === 'Escape') { closeLightbox(); return; }
  if (event.key === 'ArrowRight') { event.preventDefault(); moveLightbox(1); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); moveLightbox(-1); }
});

schoolTracks.forEach(track => {
  const openFromCard = card => {
    if (!card || !card.querySelector('img.mosaic-photo')) return;
    openLightbox(track, [...track.children].indexOf(card));
  };
  let downAt = null;
  track.addEventListener('pointerdown', event => { downAt = { x: event.clientX, y: event.clientY }; }, { passive: true });
  track.addEventListener('click', event => {
    if (downAt && Math.abs(event.clientX - downAt.x) + Math.abs(event.clientY - downAt.y) > 12) return;
    openFromCard(event.target.closest('.mosaic-tile'));
  });
  track.querySelectorAll('.mosaic-tile').forEach(tile => {
    if (!tile.querySelector('img.mosaic-photo')) return;
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      openFromCard(tile);
    });
  });
});
