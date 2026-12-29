# AGENTS.md — Didxa

## Project Overview
**Didxa** (`copalero/didxa`) is a self-owned, minimalistic, versatile publishing system built to manage and publish multiple distinct personas/portals (e.g., nonprofit **Sister Shroomy**, **linguistic projects**, personal essays & software releases) from one unified engine—with full control over Markdown rendering, bespoke interactive multimedia experiences (such as immersive prayer rooms), persistent URLs, and long-term sustainability.

## Source-of-Truth Docs
- [README.md](README.md) — Quickstart, CLI reference, Google Docs publishing, and new-project handoff.
- [docs/authoring.md](docs/authoring.md) — Authoring, Google Drive/Docs workflow, theming tokens, and troubleshooting cheat sheet.
- [docs/spec.md](docs/spec.md) — Living design document (vision, architecture, portals, rendering, hosting, MVP scope).
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-007`).
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker (`track-orchestrator` skill).

## Effortless Handoff & New Projects
- **Current state:** Core engine (`D0`–`D3`) is complete and tested (`npm test`); `D4` (Hosting, Domains, CI/CD) and `D5` (MVP Portals Launch) are next. Run `orchestrate` to inspect `docs/tracks.yaml`.
- **Two-repo split (`ADR-004`):** `copalero/didxa` is the reusable engine; actual portal content lives in a separate content repo (e.g., `copalero/didxa-content`).
- **Bootstrap a new portal:** `didxa init <portal-id> --content <dir> --title "<Title>" --base-url "https://..."`
- **Publish from Google Drive / Google Docs:** When given a Google Doc URL or Drive folder:
  1. Export the Doc to Markdown (via `gdocs`/`gdrive` CLI or user-provided `.md`).
  2. Strip any duplicate top-level `# Title` (rendered from YAML `title:`), add valid Didxa frontmatter (`title`, `summary`, `publishedAt`, `tags`, `draft`), and save to `portals/<portal>/content/<kind>/<slug>.md` (or `<slug>/index.md` with co-located images for page bundles).
  3. Run `didxa check --content <dir>` and `didxa build --content <dir> --out dist --update-ledger`, verify zero broken links/dropped URLs, then commit and push.

## Working Conventions
- **One decision at a time:** Walk through open architectural/editorial decisions one per turn with elaborated pros/cons, a clear recommendation, and `P1`/`P2` follow-up flags.
- **Personal side-project context:** Keep everything self-owned, portable, and free of vendor lock-in.
- **Verification:** Validate YAML (`python3 -c "import yaml; yaml.safe_load(open('docs/tracks.yaml'))"`) and run `npm test` / `npm run demo:check` before committing.
- **Track checkpoints:** Pull with `git pull --rebase`, update your track's milestones/progress in `docs/tracks.yaml`, validate, commit, and push regularly.
