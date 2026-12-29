# Didxa — Architectural Decision Log (`docs/decisions.md`)

All major architectural, editorial, and infrastructure decisions for Didxa are recorded here as they are settled.

---

## ADR-000: Vision & Design-First Process (`D0`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa is a self-owned, multi-portal publishing system supporting distinct personas (including nonprofit **Sister Shroomy**, **linguistic projects**, and personal essays/software releases), custom Markdown rendering, complex interactive multimedia experiences (such as immersive prayer rooms), persistent URLs, and censorship-resistant long-term sustainability.
- **Decision:** Complete and iterate on the full design document ([docs/spec.md](spec.md)) across all core architectural decisions (`D0-1` through `D0-7`) before scaffolding application code.
- **Consequences:** Implementation tracks (`D1`–`D5`) remain `blocked` on `D0` until the architecture, stack, URL contract, theming, and hosting model are settled.

---

## ADR-001: Static-First Rendering with Client-Side Interactive Islands (`D0-1`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa must render Markdown prose (blog posts, essays, software releases) with complete typographic/layout control while also hosting complex, dynamic multimedia experiences (such as immersive prayer rooms), keeping long-term maintenance near zero and preserving full censorship resistance and host portability.
- **Decision:** Adopt **Option A — Static-First + Client-Side Interactive Islands**. The build pipeline compiles all Markdown prose into clean, semantic, zero-JS-by-default static HTML/CSS per portal, and bundles bespoke interactive/multimedia pages as self-contained client-side islands/apps within the same portal and URL tree. Any future feature requiring shared multi-user or server-side state (e.g., live shared prayer intentions or forms) will be attached as an optional, isolated serverless endpoint without coupling the publishing system to a running server.
- **Consequences:**
  - Every portal's published output is plain static files (`HTML`/`CSS`/`JS`/media) that can be mirrored or migrated across hosts in minutes.
  - Publishing runs through a deterministic build/deploy step (CLI or CI).
  - Static/client-side tooling (e.g., Pagefind) handles search; dynamic features remain cleanly opt-in.
- **Follow-up Flags:**
  - `P1` (Deferred/flexible): Confirm during `D3` (Multimedia Runtime) whether the first immersive prayer room stays purely client-side or needs a tiny optional shared-state API.
  - `P2` (Revisit in `D0-4`): Evaluate whether a lightweight Git-backed web drafting UI is desirable later.

---

## ADR-002: Custom TypeScript Engine, Markdown AST (`unified`/`remark`), Static TSX Layouts & Vite Islands (`D0-2`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa requires 100% ownership over Markdown rendering (without WordPress, Jinja templates, or third-party meta-framework constraints), native multi-portal support, and seamless authoring of complex browser-based multimedia pages (such as immersive prayer rooms) in a sustainable long-term stack.
- **Decision:** Adopt **Option A — Custom TypeScript Engine (Node.js) + `unified`/`remark` Markdown AST + Static TSX Layouts + Vite for Interactive Islands**.
  - **Markdown pipeline:** Parse Markdown into a raw AST (`unified`/`remark` + custom transforms for footnotes, margin notes, linguistic interlinear glosses, figures, and software releases) and emit semantic HTML with full typographic control.
  - **Layouts:** Typed static TSX components compiled purely to static HTML strings at build time (zero client JS shipped for prose pages).
  - **Interactive multimedia:** Vite bundles bespoke client islands/apps (Web Audio, Canvas/WebGL/Three.js, interactive prayer rooms) into hashed static assets mounted cleanly inside any portal.
  - **Dependency discipline:** Keep the core engine's dependency tree deliberately minimal (~6–8 standard packages) to maximize multi-year maintainability.
- **Consequences:**
  - One language (TypeScript) spans compiler, AST plugins, layouts, and interactive multimedia experiences.
  - Zero framework lock-in (no Astro/Next/Jinja routing constraints); multi-portal is a first-class primitive.
- **Follow-up Flags:**
  - `P2` (Revisit in `D3`): Default interactive multimedia experiences to lightweight Vanilla TS / Web Components, with opt-in Preact or Three.js per experience when complex UI state or 3D graphics are needed.

---

## ADR-003: Domain-Agnostic Multi-Portal Topology & Build-Enforced Persistent URLs (`D0-3`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa manages multiple distinct personas (e.g., Sister Shroomy, linguistic projects, personal essays/software releases) from one system while guaranteeing persistent URLs and allowing personas to start on subdomains and graduate to independent apex domains later as needed.
- **Decision:** Adopt **Option A — Domain-Agnostic Portal Architecture + Dateless Canonical Slugs & Build-Enforced URL Ledger**.
  - **Portal isolation:** Each portal defines its own `baseUrl` in `portals/<id>/portal.yaml` and compiles to an isolated `dist/<portal>/` output directory. A persona may launch on a subdomain and later move to a dedicated apex domain by updating `baseUrl` and emitting permanent `301` redirects from the prior subdomain.
  - **Canonical URL grammar:** Dateless, semantic, content-typed paths inside every portal (e.g., `/posts/<slug>/`, `/essays/<slug>/`, `/releases/<project>/<version>/`, `/rooms/<slug>/`).
  - **Zero silent link rot:** Maintain a published URL ledger and explicit `redirects.yaml` manifest per portal; the build fails if any previously published URL disappears without an explicit `301` redirect.
- **Consequences:**
  - Low upfront domain cost (start on subdomains) with a clean, zero-engine-change upgrade path to independent apex domains per persona.
  - Each portal can be deployed, mirrored, or migrated independently.
- **Follow-up Flags:**
  - `P1` (Revisit in `D0-6`): Inventory any already-owned domains vs. fresh umbrella/persona domain registrations.
  - `P2` (Revisit in `D1`): Decide whether software releases also publish a stable `/releases/<project>/latest/` redirect alongside immutable versioned URLs.

---

## ADR-004: Two-Repo Split (`didxa` Engine + Private `didxa-content`) & Object Storage for Heavy Media (`D0-4`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa must keep engine code cleanly separated from private drafts, nonprofit assets, and persona content (so `didxa` itself remains clean and potentially shareable/open-sourceable), while still managing all personas from one unified content workspace and avoiding Git bloat from large audio/video/3D assets used in immersive pages.
- **Decision:** Adopt **Option A — Two-Repo Split + External Object Storage for Heavy Media**.
  - **Engine repo (`copalero/didxa`):** Publishing engine, CLI, custom `unified`/`remark` AST plugins, shared layout primitives, and test suite.
  - **Content repo (`copalero/didxa-content`, private):** All personas' `portals/<id>/` directories (portal config, themes, Markdown posts/essays/releases, drafts, and bespoke interactive page source).
  - **Media strategy:** Lightweight images/diagrams live alongside Markdown in Git; heavy binary assets (ambient audio loops, video, high-res textures, 3D models for immersive prayer rooms) live in a dedicated object-storage bucket (chosen in `D0-6`) synced via a `didxa media push` CLI command.
- **Consequences:**
  - `copalero/didxa` stays clean and publishable without exposing personal or nonprofit content in Git history.
  - All personas are managed and previewed together (`didxa dev`) in one content repo, while Git remains fast and small long-term.
  - Individual persona portals can later be split or mounted from a separate repo if external collaborators ever need scoped Git access.
- **Follow-up Flags:**
  - `P2` (Revisit in `D0-7` / v0.2): Author in standard Markdown files + YAML frontmatter for v0.1; optionally add a lightweight Git-backed browser/iPad drafting UI later.

---

## ADR-005: Layered Theme Architecture, Full-Bleed Canvas Mode & Self-Hosted Fonts (`D0-5`)
- **Date:** 2026-12-28
- **Status:** Accepted
- **Context:** Each persona/portal (Sister Shroomy, linguistic projects, personal essays/software releases) requires a distinct visual presentation—including full-viewport immersive experiences like prayer rooms—without duplicating core publishing primitives or locking into a trend-bound CSS framework.
- **Decision:** Adopt **Option A — Layered Theme Architecture** using native modern CSS (`@layer`, CSS custom properties, container queries):
  - **Layer 1 (Core Primitives):** Minimal, visually neutral semantic HTML and baseline styles for essays, footnotes, code blocks, software releases, linguistic interlinear glosses, and print stylesheets.
  - **Layer 2 (Portal Theme):** Each portal (`portals/<id>/theme/`) defines its own CSS design tokens (typography, palette, spacing, light/dark mood) and may override any TSX layout component (home, header/footer, essay reader, indexes) for complete visual divergence.
  - **Layer 3 (Immersive Canvas Mode):** Any page may specify `layout: canvas` in frontmatter to drop all portal chrome and own 100% of the viewport while retaining canonical URLs, metadata, and Open Graph tags.
  - **Typography (`P1`):** Self-host WOFF2 fonts per portal (bundled statically with portal assets) for privacy, zero third-party font CDN dependencies, and offline archival durability.
- **Consequences:**
  - New portals spin up rapidly with tokens, while flagship personas can look 100% distinct via layout overrides.
  - Zero CSS framework churn over a 10+ year horizon.
- **Follow-up Flags:**
  - `P2` (Revisit in `D2`): Support automatic light/dark mode (`light-dark()` / `prefers-color-scheme`) while allowing individual portals to lock to a deliberate single mood (e.g., warm paper-only or atmospheric dark sanctuary).

---

## ADR-006: Cloudflare Pages + R2 + Independent Registrar (Porkbun) & Host-Agnostic Deploy (`D0-6`)
- **Date:** 2026-12-28
- **Status:** Accepted
- **Context:** Didxa needs sustainable, low-cost hosting for multiple static portals and heavy multimedia assets (immersive prayer rooms with ambient audio/video/3D) while protecting against surprise egress bills during traffic spikes and eliminating single-account blast radius when publishing challenging topics.
- **Decision:** Adopt **Option A — Cloudflare Pages + Cloudflare R2 + Porkbun (Independent Registrar)** with a provider-agnostic `didxa deploy` adapter:
  - **Static Portals:** Cloudflare Pages (\$0/month, unmetered website bandwidth, automatic SSL, native `_redirects` for `ADR-003` persistent URLs, automated deploys from GitHub Actions).
  - **Heavy Media:** Cloudflare R2 (10 GB/month free storage, 10M Class B reads/month free, \$0 egress fees, S3-compatible API for `didxa media push`, fronted by custom domain caching).
  - **Domains & DNS:** Independent registrar (**Porkbun**, ~\$10–\$11/yr `.com`/`.org`, free WHOIS privacy, decoupled from both Cloudflare and Google).
  - **Optional Dynamic Sidecars:** Retain Google Cloud Run (or Cloudflare Workers) as an optional isolated target only if a future interactive experience requires server-side state (`ADR-001`).
- **Consequences:**
  - Ongoing cost stays ~\$10–\$11/yr at launch (1 domain + subdomains) and ~\$32–\$35/yr at multi-domain scale, with \$0 bandwidth egress spikes.
  - Decouples domains and public publishing from the personal Google Account, reducing censorship/account-review blast radius.
  - Plain static output + S3-compatible media + independent registrar allow full migration to Firebase Hosting, Bunny, or a VPS in under 30 minutes without breaking URLs.
- **Follow-up Flags:**
  - `P1` *(Settled in `D4`)*: Registered `didxa.org` (Personal/publishing hub) and `sistermushroom.org` (Sister Shroomy nonprofit portal) directly on **Cloudflare Registrar** for unified zero-friction DNS/SSL at launch (~\$10.11/yr each, free WHOIS privacy); both remain transferable to Porkbun after the 60-day ICANN lock if registrar/host separation is desired later.
  - `P2` (Revisit in `D5`/v0.2): Support an optional secondary mirror target (e.g., Firebase Hosting or GitHub Pages) in `didxa deploy` for fast DNS failover.

---

## ADR-007: Built-In Sustainability Core & v0.1 Two-Portal MVP (`D0-7`)
- **Date:** 2026-12-28
- **Status:** Accepted
- **Context:** Didxa needs long-term archival durability baked in from day one and a focused v0.1 MVP that proves all core differentiators (custom Markdown rendering, multi-persona visual divergence, immersive multimedia, persistent URLs, and live low-cost deployment) without sprawling into scope creep.
- **Decision:** Adopt **Option A — Built-In Sustainability Core + Two-Portal Proof (`Personal` + `Sister Shroomy`) & First Immersive Prayer Room Prototype**.
  - **Sustainability built into v0.1:**
    - Per-portal RSS/Atom and JSON feeds + `sitemap.xml`.
    - Build-enforced URL ledger & internal link checker (zero silent broken links or URL rot).
    - Clean print stylesheets for essays.
    - `didxa archive` CLI command exporting a self-contained offline snapshot of any portal (complementing Git + R2 backups).
  - **v0.1 MVP portals:**
    1. **Personal portal:** Blog posts, long-form essays, and software releases.
    2. **Sister Shroomy portal:** Visually distinct nonprofit theme + at least 1 working `layout: canvas` **immersive prayer room** prototype backed by Cloudflare R2 media.
  - **v0.2 backlog:** Linguistic Projects portal (with custom `remark` AST plugins for interlinear glosses / IPA blocks), static full-text search (Pagefind), and optional lightweight Git-backed browser/iPad drafting UI.
- **Consequences:**
  - Every core architectural pillar (`ADR-001`–`ADR-006`) is proven end-to-end in v0.1 with real content.
  - Track `D0` is complete; implementation Track `D1` (Core Engine & Custom Markdown Pipeline) is unblocked.

---

## ADR-008: Zero-Dependency Google Docs Sync (`didxa sync`) & Git-Backed `/history/` Pages (`D4-2`)
- **Date:** 2026-12-29
- **Status:** Accepted
- **Context:** Drafting happens comfortably in Google Docs (organized in a Drive workspace mirroring `portals/<portal>/<kind>/`), while canonical publishing, persistent URLs, and long-term preservation live in Git (`copalero/didxa-content`). Readers also benefit from transparent revision history on essays, posts, and releases without introducing client-side JavaScript or duplicating Git storage.
- **Decision:** Adopt **Option A — Pluggable Zero-Dependency `didxa sync` + Git-Backed Static `/history/` Pages**.
  - **`didxa sync`:** Supports three zero-dependency transports (`gdrive` CLI by default, native `fetch` against the Google Drive REST API via `GOOGLE_DRIVE_ACCESS_TOKEN`, and `--from-dir` for offline exports/tests). Tracks each synced document by `sourceDocId` in YAML frontmatter so re-syncs update the exact same file/slug (preserving `publishedAt`, `aliases`, and `ADR-003` persistent URLs), strips duplicate leading `# Title` headings, extracts inline base64 images into page bundles (`<slug>/index.md`), and defaults newly synced documents to `draft: true` until explicitly published.
  - **Per-article `/history/` pages:** At build time, `didxa build` reads `git log --follow` for each published document (enabled by default for `essay`, `post`, and `release`; opt-out via `history: false` in `portal.yaml` or frontmatter). Emits a zero-JS static `/<canonical-path>history/` page listing commit dates, short hashes, messages, and native `<details>` diffs, linked gently from the article metadata header. Gracefully skipped outside Git repositories and excluded from `url-ledger.json` so shallow clones never break builds.
- **Consequences:**
  - Core engine dependencies remain minimal (`ADR-002`)—no heavy `googleapis` SDK required.
  - CI workflows using `actions/checkout` must pass `fetch-depth: 0` so full revision history is available during production builds.
- **Follow-up Flags:**
  - `P2` (Revisit in `D4` Step 3): Decide whether `didxa sync` stays manual/assistant-triggered or also runs on a scheduled GitHub Action that opens a draft PR.

---

## ADR-009: v0.1 Public Launch Hygiene, Persona-Safe `/history/` Cutoff & Contact Form Deferral (`D5`)
- **Date:** 2026-12-29
- **Status:** Accepted
- **Context:** Launching both `didxa.org` (Personal) and `sistermushroom.org` (Sister Mushroom) publicly requires clean persona separation, zero empty navigation tabs or unconfigured forms, per-portal favicons and Open Graph images, and transparent `/history/` pages on both portals without exposing pre-launch scaffolding diffs on `sistermushroom.org`.
- **Decision:**
  - **Sister Mushroom `/contact/` (`D5-1`):** Ship `/contact/` with direct links (`@c0pal` on Instagram, Los Angeles House, and LA Sisters Donate) for day-one launch while keeping `functions/api/contact.ts` and `islands/contact-form.ts` staged in `didxa-content` until a privacy-respecting mail delivery provider is chosen.
  - **Personal `didxa.org` launch content (`D5-2`):** Publish the starter Essay (`why-self-owned-publishing`), Post (`hello-didxa`), Release (`didxa-v0-1-0`), and `AI Ethics & Transparency` page so every navigation section is populated on day one.
  - **Persona-safe `/history/` on `sistermushroom.org` (`D5-3`):** Keep `/history/` enabled on both portals (Git commit author names are already omitted from rendered HTML), and add `historySince` in `portal.yaml` (passed to `git log --since`) so `sistermushroom.org` starts its public revision history cleanly from today's launch commit.
  - **Metadata & favicons:** Add engine support for per-portal `static/favicon.svg` and `ogImage` (`portal.yaml` and frontmatter), emitting `og:image` and `twitter:card="summary_large_image"` across both portals.
- **Follow-up Flags:**
  - `P1` (Post-launch): Compare contact-form delivery options for `sistermushroom.org` (Resend, Cloudflare Email Routing/Workers, or privacy-respecting alternatives) and enable the live `/contact/` form once configured.
  - `P1` (Post-launch): Publish first full-length personal essay on `didxa.org` via `didxa sync` from Google Docs.
  - `P2`: Keep commit messages touching `portals/sister-shroomy/` scoped to Sister Mushroom since commit subjects appear on `/history/` pages.








