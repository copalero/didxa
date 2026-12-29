---
title: Contact Quiet Sanctuary
kind: page
slug: contact
summary: Example privacy-preserving contact page backed by a Cloudflare Pages Function (/api/contact).
island: islands/contact-form.ts
---

This example page demonstrates an optional client-side contact form backed by an isolated Cloudflare Pages Function (`functions/api/contact.ts`) so email addresses are never exposed in public HTML.

<form id="ss-contact-form" class="ss-contact-form" action="/api/contact" method="POST" novalidate>
  <div class="ss-hp-field" aria-hidden="true">
    <label for="ss-website">Website</label>
    <input id="ss-website" type="text" name="website" tabindex="-1" autocomplete="off">
  </div>
  <input type="hidden" name="loadedAt" id="ss-loaded-at" value="">

  <div class="ss-form-row">
    <label class="ss-field">
      <span>Your Name</span>
      <input type="text" name="name" required maxlength="120" placeholder="Your name">
    </label>
    <label class="ss-field">
      <span>Your Email</span>
      <input type="email" name="email" required maxlength="180" placeholder="you@example.org">
    </label>
  </div>

  <label class="ss-field">
    <span>Topic</span>
    <select name="topic">
      <option value="General Note">General Note</option>
      <option value="Speaking & Workshops">Speaking &amp; Workshops</option>
      <option value="Site Feedback">Site Feedback</option>
    </select>
  </label>

  <label class="ss-field">
    <span>Message</span>
    <textarea name="message" rows="6" required maxlength="4000" placeholder="Write your message here..."></textarea>
  </label>

  <div class="ss-form-actions">
    <button type="submit" class="ss-btn-primary">Send Message</button>
    <span class="ss-form-note">Delivered privately via <code>/api/contact</code> — no email addresses are exposed in HTML.</span>
  </div>

  <div id="ss-contact-status" class="ss-contact-status" role="status" aria-live="polite" hidden></div>
</form>
