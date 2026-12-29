---
title: About Quiet Sanctuary
kind: page
slug: about
summary: An example community sanctuary portal built with Didxa's Layer-2 custom layouts and dark-mode theme tokens.
---

**Quiet Sanctuary** is an example portal included with Didxa to demonstrate how a single publishing engine can produce two completely distinct visual identities from one content workspace.

While the companion notebook portal uses Didxa's clean light/auto prose defaults, this portal overrides Layer-2 CSS tokens (`theme/theme.css`) and HTML layouts (`theme/layouts.ts`) to create a dark contemplative space alongside a full-bleed `layout: canvas` room.

## What This Example Demonstrates

- **Independent branding & domain:** Configured via `portals/sanctuary/portal.yaml` and built into its own isolated `dist/sanctuary/` directory.
- **Bespoke layout overrides:** Custom header, homepage hero, article chrome, and footer in `theme/layouts.ts`.
- **Interactive canvas rooms:** Visit the [Contemplative Room](/rooms/prayer-room/) to see a full-viewport interactive island.
- **Contact endpoint pattern:** Includes an optional Cloudflare Pages Function (`functions/api/contact.ts`) and progressive client island (`islands/contact-form.ts`) on the [Contact page](/contact/).
- **Transparency & feeds:** Includes an [AI Ethics Statement](/ai-ethics/) plus [Atom](/feed.xml) and [JSON Feed](/feed.json) outputs.
