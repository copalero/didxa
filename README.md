# Didxa

**Didxa** is a self-owned, minimalistic, multi-portal publishing system (`copalero/didxa`) built to publish multiple distinct personas (e.g., personal essays & software releases, nonprofit **Sister Shroomy**, linguistic projects) from one unified TypeScript engine—with full Markdown AST control, zero-JS static prose pages, full-bleed interactive multimedia rooms (`layout: canvas`), and build-enforced persistent URLs.

## Quickstart

```bash
npm install
npm test              # Run unit + end-to-end multi-portal tests
npm run demo:build    # Build the Personal + Sister Shroomy example portals into dist/
npm run didxa -- dev --content examples/content --out dist
```

## Authoring Your Own Content (`didxa-content`)

Copy `examples/content/portals/` into your private content repo (e.g., `copalero/didxa-content`) and run:

```bash
npm run didxa -- build --content /path/to/didxa-content --out dist --update-ledger
npm run didxa -- dev   --content /path/to/didxa-content --out dist
```

- **Markdown content:** `portals/<id>/content/{essays,posts,releases,rooms}/*.md`
- **Portal config & URLs:** `portals/<id>/portal.yaml`, `redirects.yaml`, `url-ledger.json`
- **Per-portal theme:** `portals/<id>/theme/theme.css` + self-hosted `theme/fonts/`
- **Interactive multimedia pages:** Set `layout: canvas` and `island: islands/<name>.ts` in frontmatter.

## Design & Planning Docs

- [docs/spec.md](docs/spec.md) — v1.0 Architecture & Design Document
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-007`)
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker
