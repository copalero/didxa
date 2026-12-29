/**
 * Lightweight client island for the Sister Mushroom Contact form (/contact/).
 * Submits JSON to /api/contact (Cloudflare Pages Function) with honeypot + timing checks
 * so no personal email address is ever exposed in HTML.
 */

const form = document.getElementById('ss-contact-form') as HTMLFormElement | null;
const statusEl = document.getElementById('ss-contact-status') as HTMLElement | null;
const loadedAtInput = document.getElementById('ss-loaded-at') as HTMLInputElement | null;

if (loadedAtInput) {
  loadedAtInput.value = String(Date.now());
}

function showStatus(message: string, state: 'ok' | 'error'): void {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.dataset.state = state;
  statusEl.hidden = false;
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      topic: String(data.get('topic') ?? 'General Note').trim(),
      message: String(data.get('message') ?? '').trim(),
      website: String(data.get('website') ?? '').trim(),
      loadedAt: Number(data.get('loadedAt') ?? 0),
    };

    if (!payload.name || !payload.email || !payload.message) {
      showStatus('Please fill in your name, email, and message before sending.', 'error');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    showStatus('Sending your note...', 'ok');

    try {
      const response = await fetch(form.action || '/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error || 'Could not send message right now.');
      }

      showStatus('Thank you — your message has been sent to Sister Mushroom.', 'ok');
      form.reset();
      if (loadedAtInput) loadedAtInput.value = String(Date.now());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      showStatus(
        `${msg} You can also reach out on Instagram (@c0pal).`,
        'error'
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
