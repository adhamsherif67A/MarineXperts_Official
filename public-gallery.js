const siteConfig = window.MX_CONFIG || {};
const mediaApiUrl = String(siteConfig.mediaApiUrl || '').replace(/\/+$/, '');
if (mediaApiUrl) {
  loadPublishedMedia().catch(error => console.error('Published gallery media could not be loaded:', error));
}

async function loadPublishedMedia() {
  const response = await fetch(`${mediaApiUrl}/api/public/gallery`);
  if (!response.ok) throw new Error(`Gallery service returned ${response.status}.`);
  const result = await response.json();
  const items = result.items || [];

  renderSchoolGalleries(items);
  renderBehindTheWaves(items);
  renderHomepagePreviews(items);
}

function mediaElement(item, className) {
  if (item.media_type === 'video' && className === 'managed-preview-media') {
    const poster = document.createElement('img');
    poster.className = className;
    poster.src = item.poster_url;
    poster.alt = item.caption || '';
    poster.loading = 'lazy';
    return poster;
  }
  if (item.media_type === 'video') {
    const frame = document.createElement('iframe');
    frame.className = className;
    frame.src = item.delivery_url;
    frame.title = item.caption || 'MarineXperts gallery video';
    frame.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
    frame.allowFullscreen = true;
    frame.loading = 'lazy';
    return frame;
  }
  const image = document.createElement('img');
  image.className = className;
  image.src = item.delivery_url;
  image.alt = item.alt_text || '';
  image.loading = 'lazy';
  return image;
}

function renderSchoolGalleries(items) {
  const destinations = [
    ['school-ils', 'ils'],
    ['school-fls', 'fls'],
    ['school-zas', 'zas'],
  ];
  destinations.forEach(([key, id]) => {
    const mosaic = document.querySelector(`#${id} .school-mosaic`);
    const galleryItems = items.filter(item => item.gallery_key === key);
    if (!mosaic || !galleryItems.length) return;
    mosaic.classList.add('managed-school-mosaic');
    mosaic.replaceChildren();
    galleryItems.forEach((item, index) => {
      const figure = document.createElement('figure');
      figure.className = `managed-gallery-item${index === 0 ? ' is-feature' : ''}`;
      figure.append(mediaElement(item, 'managed-gallery-media'));
      if (item.caption) {
        const caption = document.createElement('figcaption');
        caption.textContent = item.caption;
        figure.append(caption);
      }
      mosaic.append(figure);
    });
  });
}

function renderBehindTheWaves(items) {
  const mosaic = document.querySelector('.behind-waves-mosaic');
  if (!mosaic) return;
  items.filter(item => item.gallery_key === 'behind-the-waves').forEach(item => {
    const figure = document.createElement('figure');
    figure.className = 'mosaic-tile behind-video-card managed-video-card';
    const frame = document.createElement('div');
    frame.className = 'behind-video-frame';
    frame.append(mediaElement(item, 'gallery-media'));
    figure.append(frame);
    if (item.caption) {
      const caption = document.createElement('figcaption');
      caption.className = 'managed-video-caption';
      caption.textContent = item.caption;
      figure.append(caption);
    }
    mosaic.append(figure);
  });
}

function renderHomepagePreviews(items) {
  const previews = [
    { selector: '#school-visits .preview-feature', keys: ['school-ils', 'school-fls', 'school-zas'] },
    { selector: '#behind-the-waves .preview-feature', keys: ['behind-the-waves'] },
  ];
  previews.forEach(({ selector, keys }) => {
    const tile = document.querySelector(selector);
    const item = items.find(media => keys.includes(media.gallery_key));
    if (!tile || !item) return;
    if (keys.includes('behind-the-waves')) tile.querySelector('.behind-waves-preview-video')?.remove();
    tile.prepend(mediaElement(item, 'managed-preview-media'));
    const caption = tile.querySelector('small');
    if (caption && item.caption) caption.textContent = item.caption;
  });
}
