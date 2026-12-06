import { actions } from 'astro:actions';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_BYTES = 1024 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function slugifyClient(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

function uploadViaXhr(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage returned HTTP ${xhr.status}.`));
      }
    };
    xhr.onerror = () => reject(new Error('Upload interrupted or storage unreachable.'));
    xhr.onabort = () => reject(new Error('Upload aborted.'));
    xhr.send(file);
  });
}

function initResourceForm() {
  const form = document.querySelector<HTMLFormElement>('[data-resource-form]');
  if (!form) return;

  const mode = form.getAttribute('data-mode');
  const titleInput = form.querySelector<HTMLInputElement>('#field-title');
  const slugInput = form.querySelector<HTMLInputElement>('#field-slug');
  let slugEdited = mode === 'edit' || Boolean(slugInput?.value.trim());

  if (slugInput && titleInput) {
    slugInput.addEventListener('input', () => {
      slugEdited = slugInput.value.trim().length > 0;
    });
    titleInput.addEventListener('input', () => {
      if (!slugEdited) {
        slugInput.value = slugifyClient(titleInput.value);
      }
    });
  }

  // Target type toggle
  const radios = form.querySelectorAll<HTMLInputElement>('[data-target-type-radio]');
  const linkSection = form.querySelector<HTMLElement>('[data-link-section]');
  const fileSection = form.querySelector<HTMLElement>('[data-file-section]');
  const sizeLabelInput = form.querySelector<HTMLInputElement>('[data-size-label-input]');
  const sizeLabelHelp = form.querySelector<HTMLElement>('[data-size-label-help]');
  const buttonLabelInput = form.querySelector<HTMLInputElement>('#field-button-label');

  function syncTargetType(value: string) {
    const isFile = value === 'file';
    if (linkSection) linkSection.hidden = isFile;
    if (fileSection) fileSection.hidden = !isFile;
    if (sizeLabelInput) {
      sizeLabelInput.readOnly = isFile;
    }
    if (sizeLabelHelp) {
      sizeLabelHelp.textContent = isFile
        ? 'Filled automatically from the uploaded file.'
        : 'Optional for links.';
    }
    if (buttonLabelInput) {
      buttonLabelInput.placeholder = isFile ? 'DOWNLOAD' : 'OPEN LINK';
    }
  }

  radios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) syncTargetType(radio.value);
    });
  });

  // Upload widgets
  let activeUploads = 0;
  const submitButtons = form.querySelectorAll<HTMLButtonElement>('[data-submit-btn]');

  function setUploadingState(delta: number) {
    activeUploads = Math.max(0, activeUploads + delta);
    submitButtons.forEach((btn) => {
      btn.disabled = activeUploads > 0;
    });
  }

  const widgets = form.querySelectorAll<HTMLElement>('[data-upload-widget]');
  widgets.forEach((widget) => {
    const kind = widget.getAttribute('data-upload-widget') as 'cover' | 'preview' | 'file';
    const fileInput = widget.querySelector<HTMLInputElement>('[data-file-input]');
    const dropzone = widget.querySelector<HTMLElement>('[data-dropzone]');
    const keyInput = widget.querySelector<HTMLInputElement>('[data-upload-key]');
    const progressTrack = widget.querySelector<HTMLElement>('[data-progress-track]');
    const progressFill = widget.querySelector<HTMLElement>('[data-progress-fill]');
    const statusEl = widget.querySelector<HTMLElement>('[data-upload-status]');
    const retryBtn = widget.querySelector<HTMLButtonElement>('[data-retry-btn]');
    const clearBtn = widget.querySelector<HTMLButtonElement>('[data-clear-btn]');
    const thumbWrap = widget.querySelector<HTMLElement>('[data-thumb-wrap]');
    const thumbImg = widget.querySelector<HTMLImageElement>('[data-thumb-img]');
    const fileNameInput = widget.querySelector<HTMLInputElement>('[data-file-name-input]');
    const fileSizeInput = widget.querySelector<HTMLInputElement>('[data-file-size-input]');
    const fileSummary = widget.querySelector<HTMLElement>('[data-file-summary]');

    if (!fileInput || !keyInput || !statusEl) return;

    let lastFile: File | null = null;

    function showStatus(msg: string, type: 'error' | 'success' | 'info' = 'info') {
      statusEl!.textContent = msg;
      statusEl!.classList.remove('is-error', 'is-success');
      if (type === 'error') statusEl!.classList.add('is-error');
      if (type === 'success') statusEl!.classList.add('is-success');
    }

    function setProgress(pct: number | null) {
      if (!progressTrack || !progressFill) return;
      if (pct === null) {
        progressTrack.hidden = true;
        progressFill.style.width = '0%';
      } else {
        progressTrack.hidden = false;
        progressFill.style.width = `${pct}%`;
      }
    }

    async function handleFile(file: File) {
      lastFile = file;
      if (retryBtn) retryBtn.hidden = true;

      if (kind === 'cover' || kind === 'preview') {
        if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
          showStatus('Image must be JPEG, PNG, or WebP.', 'error');
          return;
        }
        if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
          showStatus('Image must be 5 MB or smaller.', 'error');
          return;
        }
      } else {
        if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
          showStatus('File must be 1 GB or smaller.', 'error');
          return;
        }
      }

      setUploadingState(1);
      setProgress(0);
      showStatus('Uploading...', 'info');

      try {
        if (kind === 'cover' || kind === 'preview') {
          const { data: signed, error: signErr } = await actions.admin.requestImageUpload({
            kind,
            contentType: file.type.toLowerCase(),
            size: file.size,
          });
          if (signErr || !signed) {
            throw new Error(signErr?.message || 'Could not start upload.');
          }

          await uploadViaXhr(signed.uploadUrl, signed.headers, file, (pct) => setProgress(pct));

          const { data: confirmed, error: confirmErr } = await actions.admin.confirmImageUpload({
            key: signed.key,
          });
          if (confirmErr || !confirmed) {
            throw new Error(confirmErr?.message || 'Upload verification failed.');
          }

          keyInput!.value = confirmed.key;
          if (thumbImg && thumbWrap) {
            thumbImg.src = confirmed.publicUrl;
            thumbImg.hidden = false;
            thumbWrap.hidden = false;
          }
          if (clearBtn) clearBtn.hidden = false;
          showStatus('Image uploaded.', 'success');
        } else {
          const { data: signed, error: signErr } = await actions.admin.requestFileUpload({
            fileName: file.name,
            size: file.size,
          });
          if (signErr || !signed) {
            throw new Error(signErr?.message || 'Could not start upload.');
          }

          await uploadViaXhr(signed.uploadUrl, signed.headers, file, (pct) => setProgress(pct));

          const { data: confirmed, error: confirmErr } = await actions.admin.confirmFileUpload({
            key: signed.key,
            fileName: file.name,
          });
          if (confirmErr || !confirmed) {
            throw new Error(confirmErr?.message || 'Upload verification failed.');
          }

          keyInput!.value = confirmed.key;
          if (fileNameInput) fileNameInput.value = confirmed.fileName;
          if (fileSizeInput) fileSizeInput.value = String(confirmed.size);
          if (sizeLabelInput) sizeLabelInput.value = confirmed.sizeLabel;
          if (fileSummary) {
            fileSummary.textContent = `${confirmed.fileName} (${confirmed.sizeLabel})`;
            fileSummary.hidden = false;
          }
          if (clearBtn) clearBtn.hidden = false;
          showStatus('File uploaded.', 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        showStatus(msg, 'error');
        setProgress(null);
        if (retryBtn && lastFile) {
          retryBtn.hidden = false;
        }
      } finally {
        setUploadingState(-1);
      }
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) void handleFile(file);
    });

    if (dropzone) {
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('is-dragover');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) void handleFile(file);
      });
    }

    retryBtn?.addEventListener('click', () => {
      if (lastFile) void handleFile(lastFile);
    });

    clearBtn?.addEventListener('click', () => {
      keyInput.value = '';
      fileInput.value = '';
      lastFile = null;
      setProgress(null);
      if (retryBtn) retryBtn.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      if (thumbWrap) thumbWrap.hidden = true;
      if (thumbImg) {
        thumbImg.src = '';
        thumbImg.hidden = true;
      }
      if (fileNameInput) fileNameInput.value = '';
      if (fileSizeInput) fileSizeInput.value = '';
      if (fileSummary) {
        fileSummary.textContent = '';
        fileSummary.hidden = true;
      }
      if (kind === 'file' && sizeLabelInput) {
        sizeLabelInput.value = '';
      }
      showStatus('');
    });
  });
}

initResourceForm();
