const config = window.MX_CONFIG || {};
const loading = document.querySelector('#board-loading');
const loadingStatus = document.querySelector('#board-gate-status');
const appRoot = document.querySelector('#board-app');
const publicSiteUrl = config.publicSiteUrl || '#';
const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 50 * 1024 * 1024;
const ACCEPTED = new Set(['heic', 'jpg', 'jpeg', 'png', 'mov', 'mp4']);
const GALLERIES = [
  { key: 'school-ils', name: 'International Liberty Schools · ILS', page: 'School mosaic + homepage preview', kind: 'photo' },
  { key: 'school-fls', name: 'Future Language Schools · FLS', page: 'School mosaic + homepage preview', kind: 'photo' },
  { key: 'school-zas', name: 'Zahraa American School · ZAS', page: 'School mosaic + homepage preview', kind: 'photo' },
  { key: 'behind-the-waves', name: 'Behind the Waves', page: 'Video gallery + homepage preview', kind: 'video' },
];

let mediaItems = [];
let uploadQueue = [];
let selectedGallery = GALLERIES[0].key;
let refreshTimer;
let isUploading = false;

document.querySelector('#board-brand').href = publicSiteUrl;

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

async function callBoardApi(payload) {
  const response = await fetch('/api/board', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Board Studio returned an unreadable response (${response.status}).`);
  }
  if (!response.ok) throw new Error(result.error || `Board Studio request failed (${response.status}).`);
  return result;
}

function galleryName(key) {
  return GALLERIES.find(gallery => gallery.key === key)?.name || key;
}

function renderApp() {
  appRoot.innerHTML = `
    <div class="admin-app">
      <aside class="admin-sidebar">
        <a class="brand public-site-link" href="#"><img src="/assets/marinexperts-mark-trim.png" alt=""><span>MARINEXPERTS</span></a>
        <div class="admin-label">BOARD STUDIO</div>
        <a class="admin-active" href="#gallery-manager">Gallery media</a>
        <div class="admin-side-bottom"><a class="public-site-link" href="#">View public site</a><a href="/cdn-cgi/access/logout">Sign out</a><span>AUTHORIZED BOARD ACCOUNT</span></div>
      </aside>
      <main class="admin-main">
        <header class="admin-header"><div><div class="admin-label">MARINEXPERTS / BOARD</div><h1>Gallery <em>Studio.</em></h1></div><span class="admin-avatar" aria-hidden="true">MX</span></header>
        <div class="admin-banner"><strong>Private board access</strong><span>Only accounts verified by Cloudflare Access and the server-side board allowlist can see or change this library. Only published media is delivered to the public site.</span></div>
        <section class="admin-section" id="gallery-manager">
          <div class="admin-label">PUBLIC WEBSITE GALLERIES</div>
          <h2>Choose a gallery</h2>
          <p class="admin-help">Choose one of the three school mosaics or the Behind the Waves video gallery. School photos and videos also appear in the matching homepage preview.</p>
          <div class="gallery-template-grid" id="gallery-templates"></div>
        </section>
        <div class="admin-two-col">
          <section class="admin-section">
            <div class="admin-label">ADD MEDIA</div><h2>Upload photos or videos</h2>
            <label class="field-label" for="gallery-select">DESTINATION</label>
            <select class="admin-select" id="gallery-select"></select>
            <label class="dropzone" id="dropzone" for="file-input">
              <input id="file-input" type="file" accept=".heic,.jpg,.jpeg,.png,.mov,.mp4,image/heic,image/jpeg,image/png,video/quicktime,video/mp4" multiple>
              <span class="upload-plus" aria-hidden="true">+</span><strong>Drop files here or browse</strong>
              <small>HEIC, JPG, PNG, MOV or MP4 · Images up to 10 MB, videos up to 50 MB each</small>
            </label>
            <p class="admin-help">HEIC and MOV files are stored unchanged. Browser support varies; convert them to JPG or MP4 first for reliable cross-browser display. Only published media is publicly delivered.</p>
            <div class="upload-queue" id="upload-queue"></div>
            <button class="admin-button admin-button-wide" id="upload-button" type="button" disabled>Upload queued files</button>
            <p class="admin-status" id="upload-status" role="status" aria-live="polite"></p>
          </section>
          <section class="admin-section">
            <div class="admin-label">GALLERY MEDIA</div><h2 id="media-heading">Items</h2>
            <p class="admin-help">Add alternative text before publishing images. Unpublished items remain visible only to authorized board accounts.</p>
            <div class="media-manager-list" id="media-list"></div>
            <p class="admin-status" id="media-status" role="status" aria-live="polite"></p>
          </section>
        </div>
      </main>
    </div>`;

  const templateRoot = appRoot.querySelector('#gallery-templates');
  GALLERIES.forEach(gallery => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'gallery-template-card';
    card.dataset.galleryKey = gallery.key;
    card.setAttribute('aria-pressed', String(gallery.key === selectedGallery));

    const preview = document.createElement('span');
    preview.className = `gallery-template-preview ${gallery.kind === 'video' ? 'is-video-gallery' : 'is-photo-mosaic'}`;
    preview.setAttribute('aria-hidden', 'true');
    const tileCount = gallery.kind === 'video' ? 3 : 4;
    for (let index = 0; index < tileCount; index += 1) {
      const tile = document.createElement('span');
      tile.className = `gallery-template-tile tile-${index + 1}`;
      preview.append(tile);
    }

    const title = document.createElement('strong');
    title.textContent = gallery.name;
    const page = document.createElement('span');
    page.className = 'gallery-template-page';
    page.textContent = gallery.page;
    card.append(preview, title, page);
    card.addEventListener('click', () => selectGallery(gallery.key));
    templateRoot.append(card);

    const option = document.createElement('option');
    option.value = gallery.key;
    option.textContent = gallery.name;
    appRoot.querySelector('#gallery-select').append(option);
  });

  const select = appRoot.querySelector('#gallery-select');
  select.value = selectedGallery;
  select.addEventListener('change', () => selectGallery(select.value));
  appRoot.querySelectorAll('.public-site-link').forEach(link => { link.href = publicSiteUrl; });

  const input = appRoot.querySelector('#file-input');
  const dropzone = appRoot.querySelector('#dropzone');
  input.addEventListener('change', () => {
    enqueueFiles(input.files);
    input.value = '';
  });
  dropzone.addEventListener('dragover', event => {
    event.preventDefault();
    dropzone.classList.add('is-dragging');
  });
  dropzone.addEventListener('dragleave', event => {
    if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('is-dragging');
  });
  dropzone.addEventListener('drop', event => {
    event.preventDefault();
    dropzone.classList.remove('is-dragging');
    enqueueFiles(event.dataTransfer.files);
  });
  appRoot.querySelector('#upload-queue').addEventListener('input', event => {
    const card = event.target.closest('[data-queue-id]');
    if (!card) return;
    const file = uploadQueue.find(item => item.id === card.dataset.queueId);
    if (file && event.target.name === 'caption') file.caption = event.target.value;
    if (file && event.target.name === 'alt-text') file.altText = event.target.value;
  });
  appRoot.querySelector('#upload-queue').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-queue]');
    if (button) removeQueuedFile(button.dataset.removeQueue);
  });
  appRoot.querySelector('#upload-button').addEventListener('click', uploadQueuedFiles);
  syncGallerySelection();
}

function syncGallerySelection() {
  appRoot.querySelector('#gallery-select').value = selectedGallery;
  appRoot.querySelectorAll('.gallery-template-card').forEach(card => {
    const selected = card.dataset.galleryKey === selectedGallery;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-pressed', String(selected));
  });
}

function selectGallery(key) {
  selectedGallery = key;
  syncGallerySelection();
  renderMedia();
}

async function refreshMedia() {
  clearTimeout(refreshTimer);
  const status = appRoot.querySelector('#media-status');
  if (!mediaItems.length) status.textContent = 'Loading gallery media…';
  try {
    const result = await callBoardApi({ action: 'list' });
    mediaItems = result.items || [];
    renderMedia();
    const isProcessing = mediaItems.some(item => item.upload_status === 'processing');
    refreshTimer = setTimeout(refreshMedia, isProcessing ? 5000 : 45 * 60 * 1000);
  } catch (error) {
    status.textContent = `Could not load gallery media: ${messageOf(error)}`;
    refreshTimer = setTimeout(refreshMedia, 30 * 1000);
  }
}

function renderMedia() {
  if (!appRoot || appRoot.hidden) return;
  const list = appRoot.querySelector('#media-list');
  const items = mediaItems.filter(item => item.gallery_key === selectedGallery);
  appRoot.querySelector('#media-heading').textContent = `${galleryName(selectedGallery)} · ${items.length}`;
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'media-empty';
    empty.textContent = 'No uploaded media in this gallery yet.';
    list.append(empty);
  }

  items.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = 'media-manager-card';
    let preview;
    if (item.upload_status === 'ready' && item.media_type === 'video') {
      preview = document.createElement('video');
      preview.src = item.delivery_url;
      preview.title = item.caption || `${item.filename} preview`;
      preview.controls = true;
      preview.playsInline = true;
      preview.preload = 'metadata';
    } else if (item.upload_status === 'ready') {
      preview = document.createElement('img');
      preview.src = item.delivery_url;
      preview.alt = item.alt_text || item.caption || 'Unpublished image preview';
      preview.loading = 'lazy';
    } else {
      preview = document.createElement('div');
      preview.className = 'media-manager-preview media-pending-preview';
      preview.textContent = item.upload_status === 'processing'
        ? 'Processing video…'
        : item.upload_status === 'failed' ? 'Upload failed' : 'Upload not complete';
    }
    preview.classList.add('media-manager-preview');

    const details = document.createElement('div');
    details.className = 'media-manager-details';
    const caption = document.createElement('input');
    caption.value = item.caption;
    caption.placeholder = 'Caption';
    caption.setAttribute('aria-label', `Caption for ${item.filename}`);
    const alt = document.createElement('input');
    alt.value = item.alt_text;
    alt.placeholder = item.media_type === 'image' ? 'Alternative text (required to publish)' : 'Alternative text (optional)';
    alt.setAttribute('aria-label', `Alternative text for ${item.filename}`);
    const status = document.createElement('span');
    status.className = item.is_published ? 'media-status is-published' : 'media-status';
    status.textContent = item.is_published
      ? 'Published'
      : item.upload_status === 'ready'
        ? 'Unpublished'
        : item.upload_status === 'processing' ? 'Processing' : item.upload_status;
    details.append(caption, alt, status);

    const actions = document.createElement('div');
    actions.className = 'media-manager-actions';
    actions.append(
      actionButton('↑', 'Move up', () => moveMedia(item, 'up'), index === 0),
      actionButton('↓', 'Move down', () => moveMedia(item, 'down'), index === items.length - 1),
      actionButton('Save details', 'Save caption and alternative text', () => saveMediaDetails(item, caption.value, alt.value)),
      actionButton(
        item.is_published ? 'Unpublish' : 'Publish',
        item.is_published ? 'Unpublish media' : 'Publish media',
        () => togglePublish(item, caption.value, alt.value),
        item.upload_status !== 'ready',
      ),
      actionButton('Delete', 'Delete media', () => deleteMedia(item), false, true),
    );
    card.append(preview, details, actions);
    list.append(card);
  });
  appRoot.querySelector('#media-status').textContent = '';
}

function actionButton(label, title, action, disabled = false, danger = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.title = title;
  button.disabled = disabled;
  if (danger) button.className = 'media-delete-button';
  button.addEventListener('click', action);
  return button;
}

function enqueueFiles(files) {
  [...files].forEach(file => {
    const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
    const mediaType = ['mov', 'mp4'].includes(extension) ? 'video' : 'image';
    const maxBytes = mediaType === 'image' ? IMAGE_LIMIT : VIDEO_LIMIT;
    let validationError = '';
    if (!ACCEPTED.has(extension)) validationError = 'Unsupported format. Use HEIC, JPG, PNG, MOV or MP4.';
    else if (!file.size || file.size > maxBytes) {
      validationError = mediaType === 'image' ? 'Images must be 10 MB or smaller.' : 'Videos must be 50 MB or smaller.';
    }
    uploadQueue.push({
      id: crypto.randomUUID(),
      file,
      extension,
      mediaType,
      mimeType: ({
        heic: 'image/heic',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        mov: 'video/quicktime',
        mp4: 'video/mp4',
      })[extension],
      galleryKey: selectedGallery,
      caption: file.name.replace(/\.[^.]+$/, ''),
      altText: '',
      validationError,
      uploadError: '',
      uploadUrl: '',
      mediaId: '',
      uploaded: false,
      previewUrl: ['jpg', 'jpeg', 'png'].includes(extension) ? URL.createObjectURL(file) : '',
    });
  });
  renderQueue();
}

function renderQueue() {
  const root = appRoot.querySelector('#upload-queue');
  root.replaceChildren();
  uploadQueue.forEach(item => {
    const card = document.createElement('article');
    card.className = 'upload-queue-card';
    card.dataset.queueId = item.id;
    if (item.previewUrl) {
      const preview = document.createElement('img');
      preview.className = 'upload-queue-preview';
      preview.src = item.previewUrl;
      preview.alt = 'Local upload preview';
      card.append(preview);
    } else {
      const fileKind = document.createElement('span');
      fileKind.className = 'upload-queue-kind';
      fileKind.textContent = item.extension.toUpperCase() || 'FILE';
      card.append(fileKind);
    }
    const info = document.createElement('div');
    info.className = 'upload-queue-info';
    const name = document.createElement('strong');
    name.textContent = item.file.name;
    const size = document.createElement('small');
    size.textContent = `${(item.file.size / 1024 / 1024).toFixed(1)} MB · ${item.mediaType}`;
    const caption = document.createElement('input');
    caption.name = 'caption';
    caption.value = item.caption;
    caption.placeholder = 'Caption';
    caption.setAttribute('aria-label', `Caption for ${item.file.name}`);
    const alt = document.createElement('input');
    alt.name = 'alt-text';
    alt.value = item.altText;
    alt.placeholder = item.mediaType === 'image' ? 'Alternative text (required to publish)' : 'Alternative text (optional)';
    alt.setAttribute('aria-label', `Alternative text for ${item.file.name}`);
    const error = document.createElement('small');
    error.className = 'upload-error';
    error.textContent = item.validationError || item.uploadError;
    info.append(name, size, caption, alt, error);
    card.append(info, actionButton('Remove', `Remove ${item.file.name}`, () => removeQueuedFile(item.id), isUploading));
    root.append(card);
  });
  appRoot.querySelector('#upload-button').disabled =
    isUploading || uploadQueue.length === 0 || uploadQueue.some(item => item.validationError);
}

function removeQueuedFile(id) {
  const removed = uploadQueue.find(item => item.id === id);
  if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
  uploadQueue = uploadQueue.filter(item => item.id !== id);
  renderQueue();
}

async function uploadQueuedFiles() {
  isUploading = true;
  const status = appRoot.querySelector('#upload-status');
  status.textContent = 'Uploading media…';
  renderQueue();
  for (const item of [...uploadQueue]) {
    try {
      if (!item.mediaId) {
        const reservation = await callBoardApi({
          action: 'upload-url',
          galleryKey: item.galleryKey,
          filename: item.file.name,
          fileSize: item.file.size,
          caption: item.caption,
          altText: item.altText,
        });
        item.mediaId = reservation.mediaId;
        item.uploadUrl = reservation.uploadUrl;
      }
      if (!item.uploaded) {
        const response = await fetch(item.uploadUrl, {
          method: 'PUT',
          headers: { 'content-type': item.mimeType },
          body: item.file,
        });
        let uploadResult = {};
        try {
          uploadResult = await response.json();
        } catch {
          if (response.ok) throw new Error('The upload service returned an unreadable response.');
        }
        if (!response.ok) {
          throw new Error(uploadResult.error || `Upload failed (${response.status}).`);
        }
        item.uploaded = true;
      }
      const completion = await callBoardApi({ action: 'complete', id: item.mediaId });
      await callBoardApi({
        action: 'update',
        id: item.mediaId,
        caption: item.caption,
        altText: item.altText,
        isPublished: false,
      });
      removeQueuedFile(item.id);
      status.textContent = completion.item.upload_status === 'ready'
        ? `${item.file.name} uploaded. Add alt text, then publish when ready.`
        : `${item.file.name} uploaded; it is processing and will be ready to publish shortly.`;
      await refreshMedia();
    } catch (error) {
      item.uploadError = messageOf(error);
      status.textContent = `Could not upload ${item.file.name}: ${item.uploadError}`;
      renderQueue();
    }
  }
  isUploading = false;
  renderQueue();
}

async function saveMediaDetails(item, caption, altText, isPublished = item.is_published) {
  const status = appRoot.querySelector('#media-status');
  try {
    await callBoardApi({ action: 'update', id: item.id, caption, altText, isPublished });
    status.textContent = 'Gallery details saved.';
    await refreshMedia();
  } catch (error) {
    status.textContent = `Could not save gallery details: ${messageOf(error)}`;
  }
}

async function togglePublish(item, caption, altText) {
  const next = !item.is_published;
  if (next && item.media_type === 'image' && !altText.trim()) {
    appRoot.querySelector('#media-status').textContent = 'Add alternative text before publishing this image.';
    return;
  }
  await saveMediaDetails(item, caption, altText, next);
}

async function moveMedia(item, direction) {
  try {
    await callBoardApi({ action: 'reorder', id: item.id, direction });
    await refreshMedia();
  } catch (error) {
    appRoot.querySelector('#media-status').textContent = `Could not reorder media: ${messageOf(error)}`;
  }
}

async function deleteMedia(item) {
  if (!window.confirm(`Permanently delete "${item.filename}" from the gallery?`)) return;
  try {
    await callBoardApi({ action: 'delete', id: item.id });
    await refreshMedia();
  } catch (error) {
    appRoot.querySelector('#media-status').textContent = `Could not delete media: ${messageOf(error)}`;
  }
}

async function start() {
  try {
    const result = await callBoardApi({ action: 'list' });
    mediaItems = result.items || [];
    renderApp();
    loading.hidden = true;
    appRoot.hidden = false;
    renderMedia();
    refreshTimer = setTimeout(refreshMedia, mediaItems.some(item => item.upload_status === 'processing')
      ? 5000
      : 45 * 60 * 1000);
  } catch (error) {
    loadingStatus.textContent = messageOf(error);
    loadingStatus.classList.add('is-error');
  }
}

start();
