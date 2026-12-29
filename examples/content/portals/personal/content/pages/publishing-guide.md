---
title: Publishing with Didxa
kind: page
slug: publishing-guide
summary: How to write in Google Drive and Google Docs, publish to any Didxa portal, and start a new project effortlessly.
publishedAt: 2026-12-29
tags:
  - guide
  - authoring
---

Didxa is designed so you can focus on writing—whether in **Google Docs** or directly in Markdown—and publish cleanly across any number of self-owned portals.

## Publishing from Google Drive & Google Docs

You can draft in Google Docs and publish to Didxa either with an AI assistant or directly on your own.

### 1. Organize Your Drafts in Google Drive (Optional, Recommended)

A simple folder structure in Google Drive makes drafts effortless to find later:

```text
Didxa/
  <portal-id>/
    Drafts/        # Works in progress (Google Docs)
    Published/     # Synced copies of live pieces
    Media/         # Source audio, video, or high-res visuals
```

### 2. AI-Assisted Publishing (Antigravity or Any Connected Assistant)

If you are working in **Antigravity** (or another AI coding assistant with Google Drive, Google Docs, and GitHub connected):

1. Write naturally in Google Docs using standard headings (`Heading 2`, `Heading 3`), lists, links, and blockquotes.
2. Open a chat and paste the Google Doc URL (or Drive folder) with a one-line prompt:

```text
Publish this Google Doc (<Google Doc URL>) to the "<portal-id>" portal in Didxa as an <essay|post|page>. Export it to Markdown, add clean Didxa frontmatter, co-locate any images in a page bundle, run `didxa check` and `didxa build --update-ledger`, and push the changes.
```

3. To update an already-published piece later, share the revised Google Doc link and specify its live URL (for example, `/essays/<slug>/`). Keeping the same slug preserves every inbound link; if you rename a slug, Didxa's URL ledger reminds you to add an `aliases:` redirect so no link ever breaks.

### 3. Direct Manual Export (No AI Required)

1. In Google Docs, select **File → Download → Markdown (`.md`)**.
2. Save the file inside your content repository at:
   - `portals/<portal-id>/content/essays/<slug>.md` (long-form essays)
   - `portals/<portal-id>/content/posts/<slug>.md` (blog posts)
   - `portals/<portal-id>/content/pages/<slug>.md` (standalone pages)
   - `portals/<portal-id>/content/releases/<slug>.md` (software releases)
   - *With images:* use a page bundle (`<slug>/index.md`) and drop the image files right next to `index.md`.
3. Add a minimal YAML frontmatter header at the top of the file (only `title` is required; remove any duplicate `# Title` line exported from Google Docs):

```yaml
---
title: "Your Title"
summary: "One-sentence summary for cards, SEO, and feeds."
publishedAt: 2026-12-29
tags: [writing]
---
```

4. Preview, validate, and build:

```bash
didxa dev --content /path/to/didxa-content
didxa check --content /path/to/didxa-content
didxa build --content /path/to/didxa-content --out dist --update-ledger
```

## Starting a New Project or Portal Later

Didxa separates the **engine** (`copalero/didxa`) from your **content** (for example, a private `didxa-content` repository), so spinning up a brand-new site or revisiting months later takes only a few lines.

### From the Command Line

```bash
npm install github:copalero/didxa
npx didxa init my-portal --content . \
  --title "My New Portal" --base-url "https://example.org"
npx didxa new essay "First Essay" --portal my-portal --content .
npx didxa dev --content . --out dist
```

### From Antigravity (or Another AI Assistant)

Create or open a project with `copalero/didxa` (and your content repo) attached, then paste:

```text
I'm using Didxa (`copalero/didxa`) for a new publishing project. Read `AGENTS.md`, `README.md`, and `docs/authoring.md` first, then help me:
1. Initialize a new portal `<portal-id>` with `didxa init` (or connect to my existing content repo).
2. Publish my first draft from <Google Doc URL or local file>.
3. Verify with `didxa check` and `didxa build --update-ledger` before committing and pushing.
```

## Day-to-Day Command Reference

- `didxa new <essay|post|release|room|page> "<Title>" --portal <id>` — scaffold a dated draft.
- `didxa dev` — live preview with drafts enabled and auto-rebuild on save.
- `didxa check` — validate internal links, feeds, and persistent URL ledger without modifying `dist/`.
- `didxa build --update-ledger` — production build that locks newly published URLs into `url-ledger.json`.
- `didxa archive` — export a self-contained offline `.tar.gz` snapshot with a SHA-256 manifest.
