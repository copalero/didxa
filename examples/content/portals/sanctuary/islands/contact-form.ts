/**
 * Lightweight client island for the Quiet Sanctuary example Contact form (/contact/).
 * Submits JSON to /api/contact with honeypot + dwell-time anti-spam checks
 * and updates the accessible live-region status message.
 */

const form = document.getElementById('ss-contact-form') as HTMLFormElement | null;
const statusEl = document.getElementById('ss-contact-status') as HTMLElement | null;
const loadedAtInput = document.getElementById('ss-loaded-at') as HTMLInputElement | null;

if (loadedAtInput) {
  loadedAtInput.value = String(Date.now());
}

function showStatus(message: string, kind: 'ok' | 'err' | 'pending'): void {
  if (!statusEl) return;
  statusEl.hidden = false;
  statusEl.textContent = message;
  statusEl.dataset.state = kind;
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim();
    const topic = String(data.get('topic') ?? 'General Note').trim();
    const message = String(data.get('message') ?? '').trim();
    const website = String(data.get('website') ?? '').trim();
    const loadedAt = Number(data.get('loadedAt') ?? 0);

    if (!name || !email || !message) {
      showStatus('Please fill out your name, email address, and message.', 'err');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    showStatus('Sending your note...', 'pending');

    try {
      const res = await fetch(form.action || '/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, topic, message, website, loadedAt }),
      });

      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        const msg = body.error || 'Unable to send your message right now.';
        showStatus(msg, 'err');
        return;
      }

      form.reset();
      if (loadedAtInput) loadedAtInput.value = String(Date.now());
      showStatus('Thank you — your message has been sent.', 'ok');
    } catch {
      showStatus('Network error while sending your message. Please try again shortly.', 'err');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
