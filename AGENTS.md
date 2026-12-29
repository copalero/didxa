# AGENTS.md — Didxa

## Project Overview
**Didxa** (`copalero/didxa`) is a self-owned, minimalistic, versatile publishing system built to manage and publish multiple distinct personas/portals (for example, essays & software releases, a community sanctuary, or linguistic projects) from one unified engine—with full control over Markdown rendering, bespoke interactive multimedia experiences (such as immersive rooms), persistent URLs, and long-term sustainability.

## Source-of-Truth Docs
- **Project Website:** [didxa.org](https://didxa.org/) (English) · [didxa.org/es/](https://didxa.org/es/) (Español) — standalone HTML summary in `site/`.
- [README.md](README.md) — Quickstart, CLI reference, manual publishing workflow, and new-project setup.
- [docs/authoring.md](docs/authoring.md) — Authoring, Google Drive/Docs export & `didxa sync`, theming tokens, and troubleshooting cheat sheet.
- [docs/spec.md](docs/spec.md) — Living design document (vision, architecture, portals, rendering, hosting, MVP scope).
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-009`).
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker (`track-orchestrator` skill).

## Effortless Handoff & New Projects
- **Current state:** Core engine (`D0`–`D5`) is complete and tested (`npm test`); v0.2 tracks (`D7`–`D9`) are ready. Run `orchestrate` to inspect `docs/tracks.yaml`.
- **Two-repo split (`ADR-004`):** `copalero/didxa` is the reusable engine; actual portal content lives in a separate content repo. Keep this engine repo free of personal site names, domains, or persona-specific assets.
- **Manual-first documentation:** Always present the manual CLI/Markdown publishing workflow as the official primary method, with any AI-assisted workflow framed as a gentle, optional convenience.
- **Bootstrap a new portal:** `didxa init <portal-id> --content <dir> --title "<Title>" --base-url "https://example.org"`

## Working Conventions
- **One decision at a time:** Walk through open architectural/editorial decisions one per turn with elaborated pros/cons, a clear recommendation, and `P1`/`P2` follow-up flags.
- **Personal side-project context:** Keep everything self-owned, portable, and free of vendor lock-in.
- **Verification:** Validate YAML (`ruby -ryaml -e "YAML.load_file('docs/tracks.yaml')"`) and run `npm test` / `npm run demo:check` before committing.
- **Track checkpoints:** Pull with `git pull --rebase`, update your track's milestones/progress in `docs/tracks.yaml`, validate, commit, and push regularly.
