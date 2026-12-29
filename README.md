# Didxa

**Didxa** is a self-owned, minimalistic, multi-portal publishing system (`copalero/didxa`) built to publish multiple distinct personas (e.g., personal essays & software releases, nonprofit **Sister Shroomy**, linguistic projects) from one unified TypeScript engine—with full Markdown AST control, zero-JS static prose pages, full-bleed interactive multimedia rooms (`layout: canvas`), and build-enforced persistent URLs.

## Quickstart

```bash
npm install
npm test              # Run unit + end-to-end multi-portal tests
npm run demo:build    # Build Personal + Sister Shroomy into dist/
npm run demo:dev      # Live preview with auto-rebuild on save (one port per portal)
npm run demo:check    # Non-destructive link, feed, and URL-ledger validation
```

## CLI Commands

```bash
didxa init <portal-id> [--content <dir>] [--title "..."] [--base-url "https://..."]
didxa new  <essay|post|release|room|page> "<title>" [--portal <id>] [--content <dir>]
didxa dev  [portal] [--content <dir>] [--out <dir>] [--port 4173]
didxa check [portal] [--content <dir>]
didxa build [portal] [--content <dir>] [--out <dir>] [--drafts] [--update-ledger]
didxa archive [portal] [--content <dir>] [--out <dir>] [--archive-dir <dir>]
didxa media push [portal] [--content <dir>] [--dry-run]
```

Run `didxa --help` (or `didxa <command> --help`) for full option descriptions and R2 environment variables.

## Authoring & Theming

See the 1-page **[Authoring & Theming Cheat Sheet](docs/authoring.md)** for folder layout, frontmatter keys, self-hosted fonts, CSS tokens, interactive rooms, and URL-ledger recovery.

## Design & Planning Docs

- [docs/authoring.md](docs/authoring.md) — 1-Page Authoring, Theming & Troubleshooting Cheat Sheet
- [docs/spec.md](docs/spec.md) — v1.0 Architecture & Design Document
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-007`)
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker
