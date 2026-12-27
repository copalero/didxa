# Didxa — Architectural Decision Log (`docs/decisions.md`)

All major architectural, editorial, and infrastructure decisions for Didxa are recorded here as they are settled.

---

## ADR-000: Vision & Design-First Process (`D0`)
- **Date:** 2026-12-27
- **Status:** Accepted
- **Context:** Didxa is a self-owned, multi-portal publishing system supporting distinct personas (including nonprofit **Sister Shroomy**, **linguistic projects**, and personal essays/software releases), custom Markdown rendering, complex interactive multimedia experiences (such as immersive prayer rooms), persistent URLs, and censorship-resistant long-term sustainability.
- **Decision:** Complete and iterate on the full design document ([docs/spec.md](spec.md)) across all core architectural decisions (`D0-1` through `D0-7`) before scaffolding application code.
- **Consequences:** Implementation tracks (`D1`–`D5`) remain `blocked` on `D0` until the architecture, stack, URL contract, theming, and hosting model are settled.
