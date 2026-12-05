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
if (heroVideo) {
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

if (document.querySelector('.school-mosaic,.school-gallery-preview,.behind-waves-mosaic')) {
  const mediaConfig = document.createElement('script');
  mediaConfig.src = 'assets/site-config.js';
  mediaConfig.onload = () => import('./public-gallery.js').catch(error => {
    console.error('Gallery media renderer could not start:', error);
  });
  document.head.append(mediaConfig);
}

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
