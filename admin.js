const list = document.querySelector('#section-list');
let dragged;
list?.addEventListener('dragstart', event => {
  const row = event.target.closest('.section-row');
  if (!row) return;
  dragged = row;
  row.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
});
list?.addEventListener('dragend', () => dragged?.classList.remove('dragging'));
list?.addEventListener('dragover', event => {
  event.preventDefault();
  const target = event.target.closest('.section-row');
  if (target && dragged && target !== dragged) {
    const box = target.getBoundingClientRect();
    list.insertBefore(dragged, event.clientY < box.top + box.height / 2 ? target : target.nextSibling);
  }
});

document.querySelector('#add-section')?.addEventListener('click', () => {
  const row = document.createElement('div');
  row.className = 'section-row';
  row.draggable = true;
  const count = String((list?.children.length || 0) + 1).padStart(2, '0');
  row.innerHTML = `<span class="drag-handle" aria-hidden="true"></span><span class="section-number">${count}</span><div><strong>New content section</strong><small>Photo or video · description</small></div><span class="section-type">MEDIA</span><button class="row-menu" aria-label="More options">···</button>`;
  list?.append(row);
  toast('Section added to this local preview.');
});

const fileInput = document.querySelector('#file-input');
const uploadList = document.querySelector('#upload-list');
function showFiles(files) {
  [...files].forEach(file => {
    const row = document.createElement('div');
    row.className = 'upload-file';
    row.textContent = `${file.type.startsWith('video/') ? 'VIDEO' : 'PHOTO'} · ${file.name} · Local preview only`;
    uploadList?.append(row);
  });
}
fileInput?.addEventListener('change', () => showFiles(fileInput.files || []));
const dropzone = document.querySelector('#dropzone');
dropzone?.addEventListener('dragover', event => { event.preventDefault(); dropzone.style.background = '#ecefe9'; });
dropzone?.addEventListener('dragleave', () => { dropzone.style.background = ''; });
dropzone?.addEventListener('drop', event => { event.preventDefault(); dropzone.style.background = ''; showFiles(event.dataTransfer.files); });

document.querySelector('#preview-button')?.addEventListener('click', () => window.open('index.html', '_blank', 'noopener'));
document.querySelector('#publish-button')?.addEventListener('click', () => toast('Preview only — publishing and member emails need backend setup.'));
document.querySelector('#resource-button')?.addEventListener('click', () => toast('Resource uploads will be connected to shared storage.'));
document.querySelectorAll('.page-tabs button').forEach(button => button.addEventListener('click', () => {
  document.querySelector('.page-tabs .selected')?.classList.remove('selected');
  button.classList.add('selected');
  toast(`${button.textContent} page selected in the editor preview.`);
}));

function toast(message) {
  const old = document.querySelector('.admin-toast');
  old?.remove();
  const node = document.createElement('div');
  node.className = 'admin-toast';
  node.textContent = message;
  document.body.append(node);
  window.setTimeout(() => node.remove(), 3300);
}
