# AGENTS.md — Didxa

## Project Overview
**Didxa** (`copalero/didxa`) is a self-owned, minimalistic, versatile publishing system built to manage and publish multiple distinct personas/portals (e.g., nonprofit **Sister Shroomy**, **linguistic projects**, personal essays & software releases) from one unified engine—with full control over Markdown rendering, bespoke interactive multimedia experiences (such as immersive prayer rooms), persistent URLs, and long-term sustainability.

## Source-of-Truth Docs
- [docs/spec.md](docs/spec.md) — Living design document (vision, architecture, portals, rendering, hosting, MVP scope).
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (ADRs) settled during design and implementation.
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker (`track-orchestrator` skill).

## Working Conventions
- **Design before code:** Do not scaffold application code until Track `D0` (Design Document & Core Architecture Decisions) is marked `done` in `docs/tracks.yaml`.
- **One decision at a time:** Walk through open architectural/editorial decisions one per turn with elaborated pros/cons, a clear recommendation, and `P1`/`P2` follow-up flags.
- **Personal side-project context:** Keep everything self-owned, portable, and free of vendor lock-in.
- **Verification:** Validate YAML (`python3 -c "import yaml; yaml.safe_load(open('docs/tracks.yaml'))"`) and run tests/linters before committing.
- **Track checkpoints:** Pull with `git pull --rebase`, update your track's milestones/progress in `docs/tracks.yaml`, validate, commit, and push regularly.
