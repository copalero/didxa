---
title: About Studio Atelier
kind: page
slug: about
summary: An example creative studio portal built with Didxa showing full sidebar menu overrides and a custom dark editorial layout.
---

**Studio Atelier** is a generic example portal bundled with Didxa to demonstrate how much visual and structural control you have over any site built with the engine.

While the companion `Example Notebook` portal uses Didxa's clean default top navigation and light-mode prose styling, **Studio Atelier** overrides both Layer-2 CSS tokens (`theme/theme.css`) and HTML layouts (`theme/layouts.ts`) to replace the default top menu bar with a dedicated **left-hand sidebar menu**, custom typography, and a dark earthen palette.

## What This Example Proves

- **Full menu & layout override:** Replaces Didxa's default horizontal header with a custom sidebar navigation shell (`theme/layouts.ts`).
- **Isolated domain & feeds:** Compiles to `dist/studio/` with its own canonical URLs, Atom/JSON feeds, and `404.html`.
- **Full-bleed interactive canvas:** Visit the [Interactive Exhibition](/rooms/exhibition/) to see a `layout: canvas` page that drops all portal chrome and owns 100% of the viewport.
- **Optional serverless endpoint:** Includes a privacy-preserving contact page ([Contact](/contact/)) paired with a Cloudflare Pages Function (`functions/api/contact.ts`).
