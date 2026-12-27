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

