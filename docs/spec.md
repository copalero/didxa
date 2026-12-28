# Didxa — Design Document (`docs/spec.md`)

> **Status:** Draft v0.1 — Iterating on core design decisions (Track `D0`). No application code yet.

## 1. Vision & Goals
**Didxa** is a self-owned, minimalistic, versatile publishing system designed to publish and preserve all of Lorenzo's work under one unified engine while giving each persona its own distinct portal, theme, and visual identity.

### Core Requirements
1. **Multi-persona, multi-portal from one system:** Separate portals (e.g., nonprofit **Sister Shroomy**, **linguistic projects**, personal essays & software releases) with independent visual presentation, themes, navigation, and domains—managed from a single publishing system.
2. **Full rendering control:** No off-the-shelf CMS or rigid template-blog engine (no WordPress, no Jinja-themed static blog kits, no hosted platforms like Blogger/Substack). Complete ownership over how Markdown transforms into typographically rich, well-formatted pages.
3. **Complex, dynamic multimedia experiences:** First-class support for bespoke interactive pages alongside prose—such as **immersive prayer rooms** (audio, ambient visuals, interactivity, WebGL/canvas, custom layouts)—without fighting a CMS.
4. **Diverse content types:** Blog posts, long-form essays, software releases/changelogs, and interactive multimedia experiences.
5. **Persistent URLs & long-term sustainability:** Stable, human-readable URLs that endure across redesigns and host migrations; clean archival formats and low ongoing maintenance burden.
6. **Censorship resistance & self-ownership:** Full ownership of source content, rendering code, domains, and deployment targets so challenging or sensitive topics cannot be arbitrarily deplatformed.
7. **Pragmatic infrastructure & cost:** Leverage the Google ecosystem where it fits well, while objectively comparing cheaper or more portable alternatives (hosting, object storage, DNS, domain registration).

## 2. Open Design Decisions (Track `D0` Roadmap)
We are settling these decisions one at a time and recording each outcome in [docs/decisions.md](decisions.md):

1. **D0-1 — Rendering & Build Architecture:** Static-first pre-rendered output + client-side interactive islands (`ADR-001`). *(Settled)*
2. **D0-2 — Core Tech Stack & Interactive Island Model:** Custom TypeScript engine + `unified`/`remark` AST + static TSX layouts + Vite islands (`ADR-002`). *(Settled)*
3. **D0-3 — Multi-Portal Topology, Domains & Persistent URL Scheme:** Domain-agnostic isolated portal builds (start on subdomains, graduate to apex domains anytime) + dateless semantic URLs + build-enforced redirect ledger (`ADR-003`). *(Settled)*
4. **D0-4 — Content Repository & Media Asset Workflow:** Two-repo split (`didxa` engine + private `didxa-content` for all portals) + object storage for heavy audio/video/3D media (`ADR-004`). *(Settled)*
5. **D0-5 — Theming & Visual Presentation System:** Layered native CSS architecture (neutral semantic primitives + per-portal tokens + optional TSX layout overrides + `layout: canvas` immersive mode + self-hosted WOFF2 fonts) (`ADR-005`). *(Settled)*
6. **D0-6 — Hosting, Domains & Cost/Sovereignty Comparison:** Cloudflare Pages (static portals) + Cloudflare R2 (heavy media, \$0 egress) + Porkbun (independent registrar) + host-agnostic `didxa deploy` adapter (`ADR-006`). *(Settled)*
7. **D0-7 — Long-Term Sustainability & MVP Scope:** Backups, feeds (RSS/Atom), search, archival exports, and the exact v0.1 deliverable. *(In progress)*

## 3. Architecture (To Be Filled As Decisions Settle)
- **Rendering & build model (`ADR-001`):** Static-first + client-side interactive islands. Markdown prose compiles to zero-JS-by-default semantic HTML/CSS per portal; complex multimedia experiences (e.g., immersive prayer rooms) bundle as self-contained client islands/apps inside the same portal and URL tree. Optional isolated serverless APIs may be attached later for specific dynamic features without making the publishing core depend on a backend.
- **Tech stack & interactive islands (`ADR-002`):** Custom TypeScript engine (Node.js) using `unified`/`remark` AST transforms for full Markdown rendering control, typed static TSX components compiled to zero-JS HTML strings, and Vite for bundling interactive multimedia islands/apps (defaulting to Vanilla TS / Web Components with opt-in Preact/Three.js per page). Lean, pinned core dependency set.
- **Multi-portal & URL contract (`ADR-003`):** Domain-agnostic isolated builds (`dist/<portal>/`) configured via `portals/<id>/portal.yaml` (`baseUrl`), allowing personas to launch on subdomains and graduate to independent apex domains anytime with `301` redirects. Dateless semantic URLs (`/posts/<slug>/`, `/essays/<slug>/`, `/releases/<project>/<version>/`, `/rooms/<slug>/`) enforced by a build-time URL ledger and `redirects.yaml`.
- **Content & media pipeline (`ADR-004`):** Two-repo split (`copalero/didxa` engine + private `copalero/didxa-content` containing all `portals/<id>/` configs, themes, Markdown with YAML frontmatter, and interactive page source). Lightweight images live in Git next to Markdown; heavy binary media (audio, video, 3D/textures) live in object storage synced via `didxa media push`.
- **Theming system (`ADR-005`):** Layered native CSS (`@layer` + custom properties, zero CSS framework lock-in): neutral core semantic primitives, per-portal CSS tokens and optional TSX layout overrides, `layout: canvas` full-viewport mode for immersive pages, and self-hosted WOFF2 fonts per portal.
- **Hosting & DNS (`ADR-006`):** Cloudflare Pages (unmetered static hosting, SSL, `_redirects`) + Cloudflare R2 (heavy media, \$0 egress, S3-compatible) + Porkbun (independent at-cost registrar). Provider-agnostic `didxa deploy` adapter keeps Firebase Hosting / GCS / VPS as rapid fallback mirrors; Google Cloud Run remains available for optional future dynamic sidecar APIs.
- *MVP scope & sustainability:* TBD (D0-7)
