<p align="left">
  <img src="site/logo.svg" alt="Didxa — Zapotec Rombo Escalonado logo" width="96" height="96">
</p>

# Didxa

> **Project Website:** [didxa.org](https://didxa.org/) (English) · [didxa.org/es/](https://didxa.org/es/) (Español)

**Didxa** is a self-owned, minimalistic, multi-portal publishing system (`copalero/didxa`) built to publish multiple distinct personas or projects (for example, essays & software releases, a community sanctuary, or linguistic documentation) from one unified TypeScript engine—with full Markdown AST control, zero-JS static prose pages, full-bleed interactive multimedia rooms (`layout: canvas`), Git-backed `/history/` pages, and build-enforced persistent URLs.

## Quickstart

```bash
npm install
npm test              # Run unit + end-to-end multi-portal tests
npm run demo:build    # Build the example portals (personal + studio) into dist/
npm run demo:dev      # Live preview with auto-rebuild on save (one port per portal)
npm run demo:check    # Non-destructive link, feed, and URL-ledger validation
```

## CLI Commands

```bash
didxa init <portal-id> [--content <dir>] [--title "..."] [--base-url "https://..."]
didxa new  <essay|post|release|room|page> "<title>" [--portal <id>] [--content <dir>]
didxa sync [portal] [--content <dir>] [--dry-run]
didxa dev  [portal] [--content <dir>] [--out <dir>] [--port 4173]
didxa check [portal] [--content <dir>]
didxa build [portal] [--content <dir>] [--out <dir>] [--drafts] [--update-ledger]
didxa deploy [portal] [--content <dir>] [--out <dir>] [--dry-run]
didxa archive [portal] [--content <dir>] [--out <dir>] [--archive-dir <dir>]
didxa media push [portal] [--content <dir>] [--dry-run]
```

Run `didxa --help` (or `didxa <command> --help`) for full option descriptions and environment variables.

## Publishing & Editing (Official Manual Workflow)

Didxa is designed to be authored, edited, and published directly with standard Markdown files and Git—no external publishing platform or AI tooling required.

### What the Didxa CLI Is & Prerequisites
The `didxa` CLI is the command-line tool bundled inside this repository (`copalero/didxa`); it is not built into GitHub.
- **To run CLI commands locally**, open a terminal app on your computer (**Terminal** on macOS, **Windows Terminal / PowerShell** on Windows, or the built-in terminal in an editor like VS Code) with **[Node.js 22+](https://nodejs.org/)** and **Git** installed. Running `npm install` inside your content repository downloads the `didxa` CLI automatically so you can run `npx didxa ...` in that terminal.
- **For everyday writing without a terminal**, once your content repository is wired up with GitHub Actions, you can create and edit Markdown files directly in any web browser on GitHub.com.

### 1. Edit & Publish in Your Browser on GitHub.com (No Terminal Needed)
1. Click **[Use the 1-Click Starter Template](https://github.com/copalero/didxa-starter/generate)** (`copalero/didxa-starter`) to create your own content repository with GitHub Pages deployment pre-wired (\$0/month, no credit card).
2. In your new repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Open `portals/my-site/content/<essays|posts|pages>/` and click **Add file → Create new file** (or click an existing `.md` file and click the pencil **Edit** icon).
4. Add minimal YAML frontmatter (only `title` is required; `kind` and `slug` are inferred from the folder path):
   ```yaml
   ---
   title: "Your Title"
   summary: "One-sentence summary for cards, SEO, and feeds."
   publishedAt: 2026-12-29
   tags: [notes]
   ---
   ```
4. Click **Commit changes**. GitHub Actions automatically runs `didxa check`, builds your static site, and deploys it in about a minute.

### 2. Write, Preview & Build Locally in a Terminal
1. Open your terminal, `cd` into your cloned content repository, and run `npm install` once.
2. Scaffold a new draft (sets folder, kebab-case slug, today's date, and `draft: true`):
   ```bash
   npx didxa new essay "Your Title" --portal <portal-id> --content .
   ```
3. Edit the Markdown file in any text editor. For posts with images, use a page bundle (`content/<kind>/<slug>/index.md`) and place image files right next to `index.md`.
4. Preview locally, validate links and URL persistence, and build:
   ```bash
   npx didxa dev --content .
   npx didxa check --content .
   npx didxa build --content . --out dist --update-ledger
   ```
5. Commit and push to Git (or run `npx didxa deploy` directly). To revise an already-published piece later, edit the same `.md` file and commit—keeping the same slug preserves every inbound link, and Didxa's URL ledger prevents accidental link rot.

### 3. Publishing from Google Docs (Manual Export or `didxa sync`)
If you prefer drafting in **Google Docs**:
1. **Direct export:** Choose **File → Download → Markdown (`.md`)** in Google Docs, place the file at `portals/<portal-id>/content/<essays|posts|pages|releases>/<slug>.md` (removing any duplicate leading `# Title`), add YAML frontmatter, and commit (or run `npx didxa check` and `npx didxa build --update-ledger` locally).
2. **CLI sync (`didxa sync`):** Configure `sync.yaml` with your Google Drive folder ID and run `npx didxa sync --content .` in your terminal to pull Google Docs into Git Markdown while preserving `sourceDocId` and canonical slugs across edits.

### Optional: AI-Assisted Publishing
If you already use an AI coding assistant with GitHub (or Google Drive) connected, you can optionally ask it to run the exact same CLI steps on your behalf—for example, formatting frontmatter, exporting a draft to Markdown, and running `didxa check` and `didxa build --update-ledger` before you review the diff. The manual CLI and Markdown workflow above remains the official, canonical way to use Didxa.

## Starting a New Project or Portal

Didxa uses a clean two-repo split: this reusable engine repo (`copalero/didxa`) plus your own separate content repo.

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

## Authoring & Theming

See the **[Authoring & Theming Cheat Sheet](docs/authoring.md)** (also included as [`/publishing-guide/`](examples/content/portals/personal/content/pages/publishing-guide.md) in the example portal) for folder layout, frontmatter keys, self-hosted fonts, CSS tokens, interactive rooms, and URL-ledger recovery.

## AI Ethics & Transparency

Didxa was built with the coding assistance of AI tools—primarily **Google Gemini** (and occasionally other AI coding assistants)—while standing firmly against the AI industry's unchecked harms. We advocate for binding limits on AI companies—including a ban on pursuing Artificial Superintelligence (ASI), global government oversight and regulation where market competition makes self-regulation impossible, mandatory environmental caps, opt-in training consent, and real labor protections—and enforce strict boundaries in Didxa itself: zero runtime AI, lightweight static output, explicit disclosure of any AI-assisted work, and an open-source codebase anyone can maintain forever without AI. *(Read the full [AI Ethics, Transparency & Systemic Demands](docs/ai-ethics.md).)*

## Community & Showcase

Built something with Didxa? Because Didxa never embeds telemetry or trackers in published sites, the best way to let us know is to share your site in **[GitHub Discussions → Show and tell](https://github.com/copalero/didxa/discussions/categories/show-and-tell)**.

## Design & Planning Docs

- [docs/authoring.md](docs/authoring.md) — Authoring, Theming & Publishing Cheat Sheet (English)
- [docs/es/authoring.md](docs/es/authoring.md) — Guía de Autoría y Publicación (Español)
- [docs/ai-ethics.md](docs/ai-ethics.md) — AI Ethics, Transparency & Systemic Demands (English)
- [docs/es/ai-ethics.md](docs/es/ai-ethics.md) — Ética de IA, transparencia y exigencias sistémicas (Español)
- [docs/spec.md](docs/spec.md) — Architecture & Design Document
- [docs/decisions.md](docs/decisions.md) — Architectural Decision Records (`ADR-000`–`ADR-009`)
- [docs/tracks.yaml](docs/tracks.yaml) — Multi-conversation workstream tracker
