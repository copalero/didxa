---
title: Interactive Exhibition
kind: room
slug: exhibition
layout: canvas
island: islands/exhibition.ts
summary: "Full-bleed layout: canvas interactive geometric study with zero portal chrome and live plate controls."
publishedAt: 2026-12-28
---

<section class="exh-stage" aria-label="Interactive Visual Exhibition">
  <canvas id="exh-canvas" class="exh-canvas" aria-hidden="true"></canvas>
  <header class="exh-topbar">
    <a class="exh-back" href="/">← Return to Studio Atelier</a>
    <span class="exh-badge">layout: canvas · zero portal chrome</span>
  </header>
  <div class="exh-hud">
    <div class="exh-caption">
      <p class="exh-eyebrow">Interactive Canvas Island · Example 01</p>
      <h1 id="exh-title">Plate I — Terracotta Relief</h1>
      <p id="exh-desc" class="exh-desc">Full-viewport generative geometric study rendered in pure TypeScript + HTML Canvas. Press Left/Right arrows or choose a plate below.</p>
    </div>
    <div class="exh-controls" role="group" aria-label="Exhibition plate controls">
      <button class="exh-btn is-active" type="button" data-plate="0">I · Terracotta</button>
      <button class="exh-btn" type="button" data-plate="1">II · Ochre Grid</button>
      <button class="exh-btn" type="button" data-plate="2">III · Midnight Stone</button>
      <button id="exh-motion" class="exh-btn exh-btn--subtle" type="button" aria-pressed="false">Pause Motion</button>
    </div>
    <noscript><p class="exh-desc">Enable JavaScript to interact with the live generative canvas plates.</p></noscript>
  </div>
</section>
