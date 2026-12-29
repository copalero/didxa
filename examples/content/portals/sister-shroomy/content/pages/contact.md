---
title: Contact Sister Mushroom
kind: page
slug: contact
summary: Send a message to Sister Mushroom for psychedelic education, speaking, mutual aid, or feedback—without exposing email addresses to spam.
island: islands/contact-form.ts
---

Questions about psychedelic education, speaking or workshop invitations, fundraising collaborations, or feedback on anything published here? Send a note below.

<form id="ss-contact-form" class="ss-contact-form" action="/api/contact" method="POST" novalidate>
  <div class="ss-hp-field" aria-hidden="true">
    <label for="ss-website">Website</label>
    <input id="ss-website" type="text" name="website" tabindex="-1" autocomplete="off">
  </div>
  <input type="hidden" name="loadedAt" id="ss-loaded-at" value="">

  <div class="ss-form-row">
    <label class="ss-field">
      <span>Your Name</span>
      <input type="text" name="name" required maxlength="120" placeholder="Name or pronoun">
    </label>
    <label class="ss-field">
      <span>Your Email</span>
      <input type="email" name="email" required maxlength="180" placeholder="you@example.com">
    </label>
  </div>

  <label class="ss-field">
    <span>Topic</span>
    <select name="topic">
      <option value="General Note">General Note</option>
      <option value="Speaking, Workshops & Events">Speaking, Workshops &amp; Events</option>
      <option value="Psychedelic Education Question">Psychedelic Education Question</option>
      <option value="Fundraising & Mutual Aid">Fundraising &amp; Mutual Aid</option>
      <option value="AI Ethics & Site Feedback">AI Ethics &amp; Site Feedback</option>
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

## Other Ways to Reach Me

- **Instagram:** [@c0pal](https://www.instagram.com/c0pal/)
- **Los Angeles House:** [Los Angeles Sisters of Perpetual Indulgence](https://www.lasisters.org/)
- **Direct Donations:** [Donate via the LA Sisters](https://www.lasisters.org/donate)
