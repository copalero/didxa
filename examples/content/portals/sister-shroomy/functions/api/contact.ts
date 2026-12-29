/**
 * Cloudflare Pages Function: POST /api/contact
 *
 * Receives contact form submissions from /contact/ without ever exposing
 * Sister Mushroom's personal email address in HTML or client bundles.
 *
 * Required Cloudflare Pages environment variables (Secrets):
 *   - RESEND_API_KEY      Resend API key for private email forwarding
 *   - CONTACT_TO_EMAIL    Private destination inbox
 *   - CONTACT_FROM_EMAIL  Verified sender address (e.g. "Sister Mushroom Portal <noreply@sistermushroom.org>")
 *
 * Optional:
 *   - TURNSTILE_SECRET_KEY  If set, verifies cf-turnstile-response tokens
 */

interface ContactEnv {
  RESEND_API_KEY?: string;
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface ContactPayload {
  name?: string;
  email?: string;
  topic?: string;
  message?: string;
  website?: string;
  loadedAt?: number;
  turnstileToken?: string;
}

const MIN_SUBMIT_MS = 2500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestPost(context: {
  request: Request;
  env: ContactEnv;
}): Promise<Response> {
  const { request, env } = context;

  let payload: ContactPayload;
  try {
    payload = (await request.json()) as ContactPayload;
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  // 1. Honeypot check: silently accept bot submissions without sending mail
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return jsonResponse({ ok: true });
  }

  // 2. Minimum form dwell-time check to block instant automated posts
  if (typeof payload.loadedAt === 'number' && payload.loadedAt > 0) {
    const elapsed = Date.now() - payload.loadedAt;
    if (elapsed >= 0 && elapsed < MIN_SUBMIT_MS) {
      return jsonResponse({ error: 'Please take a moment before submitting.' }, 429);
    }
  }

  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  const topic = typeof payload.topic === 'string' ? payload.topic.trim() : 'General Note';
  const message = typeof payload.message === 'string' ? payload.message.trim() : '';

  if (!name || name.length > 120) {
    return jsonResponse({ error: 'Please enter your name (up to 120 characters).' }, 400);
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 180) {
    return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
  }
  if (!message || message.length > 4000) {
    return jsonResponse({ error: 'Please enter a message (up to 4,000 characters).' }, 400);
  }

  // 3. Optional Cloudflare Turnstile verification
  if (env.TURNSTILE_SECRET_KEY) {
    const token = typeof payload.turnstileToken === 'string' ? payload.turnstileToken : '';
    if (!token) {
      return jsonResponse({ error: 'Verification token missing.' }, 400);
    }
    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
      }),
    });
    const verifyData = (await verifyRes.json()) as { success?: boolean };
    if (!verifyData.success) {
      return jsonResponse({ error: 'Verification failed. Please try again.' }, 403);
    }
  }

  if (!env.RESEND_API_KEY || !env.CONTACT_TO_EMAIL || !env.CONTACT_FROM_EMAIL) {
    return jsonResponse(
      { error: 'Contact forwarding is not configured yet on this deployment.' },
      503
    );
  }

  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.CONTACT_FROM_EMAIL,
      to: [env.CONTACT_TO_EMAIL],
      reply_to: email,
      subject: `[Sister Mushroom] ${topic} — from ${name}`,
      text: `Name: ${name}\nEmail: ${email}\nTopic: ${topic}\n\n${message}\n`,
    }),
  });

  if (!resendRes.ok) {
    return jsonResponse({ error: 'Unable to deliver your message right now.' }, 502);
  }

  return jsonResponse({ ok: true });
}
