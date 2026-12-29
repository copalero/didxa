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

## Publishing from Google Drive & Google Docs

You can write naturally in **Google Docs** and publish to any Didxa portal in two ways:

### Option A — AI-Assisted (Antigravity or any assistant with Google Drive & Docs connected)
1. Draft your piece in **Google Docs** using normal headings, lists, links, and quotes. (Organizing drafts under `Didxa/<portal>/Drafts` in Google Drive makes them easy to find later.)
2. Open a chat with **Google Drive / Google Docs** and **GitHub** connected, and send:
   ```text
   Publish this Google Doc (<Google Doc URL>) to the "<portal-id>" portal in Didxa as an <essay|post|page>. Export it to Markdown, add clean Didxa frontmatter, co-locate any images in a page bundle, run `didxa check` and `didxa build --update-ledger`, and push the changes.
   ```
3. To revise an already-published piece later, share the updated Google Doc link and ask to update `/<section>/<slug>/`. Didxa's URL ledger guarantees existing links stay intact.

### Option B — Direct Manual Export (No AI Required)
1. In Google Docs, choose **File → Download → Markdown (`.md`)**.
2. Move the file into your content repo at `portals/<portal-id>/content/<essays|posts|pages|releases>/<slug>.md` (or `<slug>/index.md` if it includes images, placing image files right next to `index.md`).
3. Add a minimal YAML frontmatter block at the top (only `title` is required; `kind` and `slug` are inferred from the path):
   ```yaml
   ---
   title: "Your Title"
   summary: "One-sentence summary for cards, SEO, and feeds."
   publishedAt: 2026-12-29
   tags: [notes]
   ---
   ```
4. Preview, validate, and build:
   ```bash
   didxa dev --content /path/to/didxa-content
   didxa check --content /path/to/didxa-content
   didxa build --content /path/to/didxa-content --out dist --update-ledger
   ```

## Starting a New Project or Revisiting Later

Didxa uses a clean two-repo split: this engine repo (`copalero/didxa`) plus your content repo (for example, `copalero/didxa-content`).

### Via CLI
```bash
# 1. Install Didxa in your content repo (or run from a local clone)
npm install github:copalero/didxa

# 2. Scaffold a brand-new portal
npx didxa init my-portal --content . \
  --title "My Portal" --base-url "https://example.org"

# 3. Create your first piece and preview locally
npx didxa new essay "First Essay" --portal my-portal --content .
npx didxa dev --content . --out dist
```

### Via Antigravity (or another AI coding assistant)
Attach `copalero/didxa` (and your content repo, if separate) to a new project or conversation and paste:

```text
I'm using Didxa (`copalero/didxa`) to publish a new project/portal. Read `AGENTS.md`, `README.md`, and `docs/authoring.md` first, then help me:
1. Initialize a new portal `<portal-id>` (or attach to my existing content repo) with `didxa init`.
2. Publish my first draft from <Google Doc URL or local file>.
3. Verify with `didxa check` and `didxa build --update-ledger` before committing and pushing.
```

To resume engine/infra work on `copalero/didxa` itself, open a chat in the **Didxa** project and say **`orchestrate`** to pull up the live `docs/tracks.yaml` board.

## Authoring & Theming

See the **[Authoring, Google Docs & Handoff Cheat Sheet](docs/authoring.md)** (also published as the public-facing [`/publishing-guide/`](examples/content/portals/personal/content/pages/publishing-guide.md) page in the example portal) for folder layout, frontmatter keys, self-hosted fonts, CSS tokens, interactive rooms, and URL-ledger recovery.

## AI Ethics & Transparency

Didxa was built with the assistance of **Google Gemini**. I share serious concerns about AI's environmental footprint and its impact on human employment and creativity, and I use Gemini strictly to bridge technical or financial gaps that would otherwise be out of reach—never to replace human creators or generate filler content. Didxa itself uses zero runtime AI and compiles to lightweight static pages. *(Read the full [AI Ethics & Transparency Statement](docs/ai-ethics.md).)*

## Design & Planning Docs

- [docs/authoring.md](docs/authoring.md) — Authoring, Google Docs, Theming & Handoff Cheat Sheet
- [docs/ai-ethics.md](docs/ai-ethics.md) — AI Ethics & Transparency Statement
- [docs/spec.md](docs/spec.md) — v1.0 Architecture & Design Document
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-007`)
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker
