import { actions } from 'astro:actions';

function initUnlockCard() {
  const card = document.querySelector<HTMLElement>('[data-unlock-card]');
  const form = document.querySelector<HTMLFormElement>('[data-unlock-form]');
  if (!card || !form) return;

  const input = form.querySelector<HTMLInputElement>('input[name="post_url"]');
  const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const statusEl = card.querySelector<HTMLElement>('[data-unlock-status]');
  const stateTag = card.querySelector<HTMLElement>('[data-state-tag]');
  const resultWrap = card.querySelector<HTMLElement>('[data-result-wrap]');
  const stepCircles = card.querySelectorAll<HTMLElement>('[data-step-circle]');

  if (!input || !submitBtn || !statusEl || !stateTag || !resultWrap) return;

  const checkSvg =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submitBtn.disabled = true;
    input.removeAttribute('aria-invalid');
    statusEl.textContent = '';
    statusEl.classList.remove('is-error', 'is-success');

    const formData = new FormData(form);
    const { data, error } = await actions.unlock(formData);

    if (error) {
      submitBtn.disabled = false;
      input.setAttribute('aria-invalid', 'true');
      statusEl.textContent = error.message || 'Paste a post link to unlock.';
      statusEl.classList.add('is-error');
      return;
    }

    if (data?.unlocked) {
      resultWrap.style.opacity = '0';

      window.setTimeout(() => {
        card.setAttribute('data-state', 'unlocked');
        stateTag.textContent = 'Unlocked';
        stateTag.classList.remove('tag-neutral');
        stateTag.classList.add('tag-accent');

        stepCircles.forEach((circle) => {
          circle.classList.add('is-done');
          circle.innerHTML = checkSvg;
        });

        form.hidden = true;

        resultWrap.innerHTML = '';

        const actionLink = document.createElement('a');
        actionLink.className = 'btn btn-primary btn-full';
        actionLink.textContent = data.buttonLabel;

        if (data.targetType === 'file' && data.downloadUrl) {
          actionLink.href = data.downloadUrl;
        } else if (data.targetUrl) {
          actionLink.href = data.targetUrl;
          actionLink.target = '_blank';
          actionLink.rel = 'noopener noreferrer';
        }
        resultWrap.appendChild(actionLink);

        if (data.targetType === 'file' && data.fileName) {
          const meta = document.createElement('p');
          meta.className = 'result-meta';
          meta.textContent = data.fileSizeLabel
            ? `${data.fileName} (${data.fileSizeLabel})`
            : data.fileName;
          resultWrap.appendChild(meta);
        } else if (data.targetType === 'link' && data.targetNote) {
          const note = document.createElement('p');
          note.className = 'result-meta';
          note.textContent = data.targetNote;
          resultWrap.appendChild(note);
        }

        statusEl.textContent = 'Unlocked.';
        statusEl.classList.remove('is-error');
        statusEl.classList.add('is-success');

        resultWrap.style.opacity = '1';
      }, 150);
    }
  });
}

initUnlockCard();
