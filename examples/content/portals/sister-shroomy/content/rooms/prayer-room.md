---
title: Immersive Prayer Room
kind: room
slug: prayer-room
layout: canvas
island: islands/prayer-room.ts
summary: A quiet, full-viewport contemplative room with candle light and gentle ambient sound.
publishedAt: 2026-12-28
---

<section class="prayer-stage" aria-label="Immersive Prayer Room">
  <div class="prayer-card">
    <div id="breathing-halo" class="prayer-halo" aria-hidden="true"></div>
    <h1>Quiet Prayer Room</h1>
    <p>Take a slow breath. Light a candle or turn on a soft harmonic drone.</p>
    <div id="candle-field" class="prayer-candles" aria-hidden="true"></div>
    <p id="candle-status" class="dx-sr-only" role="status" aria-live="polite"></p>
    <div class="prayer-controls">
      <button id="light-candle" class="prayer-btn" type="button">Light a Candle</button>
      <button id="toggle-sound" class="prayer-btn prayer-btn--sound" type="button" aria-pressed="false">Play Ambient Tone</button>
      <button id="extinguish-candles" class="prayer-btn prayer-btn--subtle" type="button" hidden>Extinguish Candles</button>
    </div>
    <noscript><p class="prayer-cadence">Enable JavaScript to light candles and play the ambient harmonic drone.</p></noscript>
    <p class="prayer-return-wrap"><a class="prayer-return" href="/">← Return to Sister Mushroom</a></p>
  </div>
</section>
