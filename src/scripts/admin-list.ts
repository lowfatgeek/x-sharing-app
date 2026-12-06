function initAdminList() {
  const statusEl = document.querySelector<HTMLElement>('[data-copy-status]');
  const fallbacks = document.querySelectorAll<HTMLInputElement>('[data-copy-fallback]');
  const copyButtons = document.querySelectorAll<HTMLButtonElement>('[data-copy-url]');

  fallbacks.forEach((input) => {
    input.hidden = true;
  });

  copyButtons.forEach((btn) => {
    btn.hidden = false;
    btn.addEventListener('click', async () => {
      const url = btn.getAttribute('data-copy-url');
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        const original = btn.textContent;
        btn.textContent = 'Copied';
        if (statusEl) {
          statusEl.textContent = 'Link copied to clipboard.';
        }
        window.setTimeout(() => {
          btn.textContent = original;
        }, 1500);
      } catch {
        // Fallback: reveal readonly input if clipboard permission is blocked
        const row = btn.closest('.col-actions');
        const fallback = row?.querySelector<HTMLInputElement>('[data-copy-fallback]');
        if (fallback) {
          fallback.hidden = false;
          fallback.select();
        }
      }
    });
  });
}

initAdminList();
