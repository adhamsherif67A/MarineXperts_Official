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
