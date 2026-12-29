# Didxa — Design Document (`docs/spec.md`)

> **Status:** v1.0 — Core Architecture Settled (`D0` Complete; Engine Shipped).  
> **Project Website:** [didxa.org](https://didxa.org/) (English) · [didxa.org/es/](https://didxa.org/es/) (Español)

## 1. Vision & Goals
**Didxa** is a self-owned, minimalistic, versatile publishing system designed to publish and preserve multiple distinct projects under one unified engine while giving each persona or publication its own portal, theme, and visual identity.

### Core Requirements
1. **Multi-persona, multi-portal from one system:** Separate portals (for example, essays & software releases, a community sanctuary, or linguistic projects) with independent visual presentation, themes, navigation, and domains—managed from a single publishing system.
2. **Full rendering control:** No off-the-shelf CMS or rigid template-blog engine (no WordPress, no Jinja-themed static blog kits, no hosted platforms like Blogger/Substack). Complete ownership over how Markdown transforms into typographically rich, well-formatted pages.
3. **Complex, dynamic multimedia experiences:** First-class support for bespoke interactive pages alongside prose—such as **immersive rooms** (audio, ambient visuals, interactivity, WebGL/canvas, custom layouts)—without fighting a CMS.
4. **Diverse content types:** Blog posts, long-form essays, software releases/changelogs, and interactive multimedia experiences.
5. **Persistent URLs & long-term sustainability:** Stable, human-readable URLs that endure across redesigns and host migrations; clean archival formats and low ongoing maintenance burden.
6. **Censorship resistance & self-ownership:** Full ownership of source content, rendering code, domains, and deployment targets so challenging or sensitive topics cannot be arbitrarily deplatformed.
7. **Pragmatic infrastructure & cost:** Keep hosting, object storage, DNS, and domain registration low-cost, portable, and easy to migrate.

## 2. Settled Design Decisions (Track `D0`)
All seven core architectural decisions are settled and recorded in [docs/decisions.md](decisions.md):

1. **D0-1 — Rendering & Build Architecture:** Static-first pre-rendered output + client-side interactive islands (`ADR-001`). *(Settled)*
2. **D0-2 — Core Tech Stack & Interactive Island Model:** Custom TypeScript engine + `unified`/`remark` AST + static TSX layouts + Vite islands (`ADR-002`). *(Settled)*
3. **D0-3 — Multi-Portal Topology, Domains & Persistent URL Scheme:** Domain-agnostic isolated portal builds (start on subdomains, graduate to apex domains anytime) + dateless semantic URLs + build-enforced redirect ledger (`ADR-003`). *(Settled)*
4. **D0-4 — Content Repository & Media Asset Workflow:** Two-repo split (`didxa` engine + private content repo for all portals) + object storage for heavy audio/video/3D media (`ADR-004`). *(Settled)*
5. **D0-5 — Theming & Visual Presentation System:** Layered native CSS architecture (neutral semantic primitives + per-portal tokens + optional TSX layout overrides + `layout: canvas` immersive mode + self-hosted WOFF2 fonts) (`ADR-005`). *(Settled)*
6. **D0-6 — Hosting, Domains & Cost/Sovereignty Comparison:** Cloudflare Pages (static portals) + Cloudflare R2 (heavy media, \$0 egress) + Porkbun (independent registrar) + host-agnostic `didxa deploy` adapter (`ADR-006`). *(Settled)*
7. **D0-7 — Long-Term Sustainability & MVP Scope:** Built-in sustainability core (RSS/Atom/JSON feeds, `sitemap.xml`, URL ledger/link checker, print CSS, `didxa archive` offline snapshots) + v0.1 two-portal launch (**Notebook** + **Sanctuary** with first immersive room prototype) (`ADR-007`). *(Settled)*

## 3. Architecture Summary
- **Rendering & build model (`ADR-001`):** Static-first + client-side interactive islands. Markdown prose compiles to zero-JS-by-default semantic HTML/CSS per portal; complex multimedia experiences (e.g., immersive rooms) bundle as self-contained client islands/apps inside the same portal and URL tree. Optional isolated serverless APIs may be attached later for specific dynamic features without making the publishing core depend on a backend.
- **Tech stack & interactive islands (`ADR-002`):** Custom TypeScript engine (Node.js) using `unified`/`remark` AST transforms for full Markdown rendering control, typed static TSX components compiled to zero-JS HTML strings, and Vite for bundling interactive multimedia islands/apps (defaulting to Vanilla TS / Web Components with opt-in Preact/Three.js per page). Lean, pinned core dependency set.
- **Multi-portal & URL contract (`ADR-003`):** Domain-agnostic isolated builds (`dist/<portal>/`) configured via `portals/<id>/portal.yaml` (`baseUrl`), allowing personas to launch on subdomains and graduate to independent apex domains anytime with `301` redirects. Dateless semantic URLs (`/posts/<slug>/`, `/essays/<slug>/`, `/releases/<project>/<version>/`, `/rooms/<slug>/`) enforced by a build-time URL ledger and `redirects.yaml`.
- **Content & media pipeline (`ADR-004`):** Two-repo split (`copalero/didxa` engine + private content repository containing all `portals/<id>/` configs, themes, Markdown with YAML frontmatter, and interactive page source). Lightweight images live in Git next to Markdown; heavy binary media (audio, video, 3D/textures) live in object storage synced via `didxa media push`.
- **Theming system (`ADR-005`):** Layered native CSS (`@layer` + custom properties, zero CSS framework lock-in): neutral core semantic primitives, per-portal CSS tokens and optional TSX layout overrides, `layout: canvas` full-viewport mode for immersive pages, and self-hosted WOFF2 fonts per portal.
- **Hosting & DNS (`ADR-006`):** Cloudflare Pages (unmetered static hosting, SSL, `_redirects`) + Cloudflare R2 (heavy media, \$0 egress, S3-compatible) + Porkbun (independent at-cost registrar). Provider-agnostic `didxa deploy` adapter keeps Firebase Hosting / GCS / VPS as rapid fallback mirrors; Google Cloud Run remains available for optional future dynamic sidecar APIs.
- **MVP scope & sustainability (`ADR-007`):** v0.1 ships with per-portal RSS/Atom/JSON feeds, `sitemap.xml`, build-enforced URL ledger + internal link checker, print CSS, and `didxa archive` offline exports—launching two distinct example portals (**Notebook** for blog posts, essays, and software releases, and **Sanctuary** with a bespoke theme and first `layout: canvas` immersive room prototype). v0.2 adds the **Linguistic Projects** portal (with custom interlinear-gloss/IPA AST plugins), static search (Pagefind), and an optional Git-backed drafting UI.

## 4. Target CLI & Workspace Blueprint
- **Engine repo (`copalero/didxa`):**
  - `src/cli/` — `didxa dev`, `didxa build [portal]`, `didxa check` (URL ledger + links + schema), `didxa media push`, `didxa archive [portal]`, `didxa deploy [portal]`.
  - `src/markdown/` — `unified`/`remark` AST pipeline + extensible plugin registry.
  - `src/render/` — Static TSX compiler + neutral Layer-1 semantic primitives & print CSS.
  - `src/islands/` — Vite bundler integration for `layout: canvas` and embedded interactive islands.
- **Content repo (`copalero/didxa-content`, private):**
  - `portals/<id>/portal.yaml`, `redirects.yaml`, `url-ledger.json`
  - `portals/<id>/theme/` (tokens CSS, self-hosted WOFF2 fonts, optional TSX layout overrides)
  - `portals/<id>/content/` (`posts/`, `essays/`, `releases/`, `rooms/`)

