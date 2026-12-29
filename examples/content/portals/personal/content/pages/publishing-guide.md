---
title: Publishing with Didxa
kind: page
slug: publishing-guide
summary: How to write, edit, and publish to any Didxa portal using Markdown, the CLI, or Google Docs.
publishedAt: 2026-12-29
tags:
  - guide
  - authoring
---

Didxa ([didxa.org](https://didxa.org/) · [Español](https://didxa.org/es/)) is designed so you can focus on writing—directly in Markdown or in Google Docs—and publish cleanly across any number of self-owned portals with standard tools and zero lock-in.

## Day-to-Day Writing & Editing (Official Workflow)

The `didxa` CLI is bundled inside the `copalero/didxa` engine repository (it is not built into GitHub). You have two official manual ways to write and publish:

### 1. Edit & Publish in Your Browser on GitHub.com (No Terminal Required)

Once your content repository is connected to GitHub Actions, you do not need to open a terminal for everyday writing or edits:

1. Open your content repository on GitHub.com in any browser.
2. Click **Add file → Create new file** inside `portals/<portal-id>/content/<essays|posts|pages|releases>/<slug>.md` (or click an existing `.md` file and click the pencil **Edit** icon).
3. Write your Markdown with minimal YAML frontmatter (only `title` is required) and click **Commit changes**. GitHub Actions automatically validates, builds, and deploys your live site.

### 2. Write, Preview & Build Locally in a Terminal

To preview drafts locally before publishing or run full CLI commands, install **[Node.js 22+](https://nodejs.org/)** and **Git** on your computer, open **Terminal** (macOS), **Windows Terminal / PowerShell** (Windows), or your code editor's terminal, `cd` into your cloned content repository, and run `npm install` once:

1. Scaffold a new draft from the terminal:

```bash
npx didxa new essay "Your Title" --portal <portal-id> --content .
```

2. Open the generated `.md` file in any text editor and write using standard Markdown. Only `title` is required in YAML frontmatter (`kind` and `slug` are inferred from the folder path):

```yaml
---
title: "Your Title"
summary: "One-sentence summary for cards, SEO, and feeds."
publishedAt: 2026-12-29
tags: [writing]
---
```

   - `portals/<portal-id>/content/essays/<slug>.md` — long-form essays
   - `portals/<portal-id>/content/posts/<slug>.md` — blog posts
   - `portals/<portal-id>/content/pages/<slug>.md` — standalone pages
   - `portals/<portal-id>/content/releases/<slug>.md` — software releases
   - *With images:* use a page bundle (`<slug>/index.md`) and drop image files right next to `index.md`.

3. Preview locally, check links and URL persistence, and build:

```bash
npx didxa dev --content .
npx didxa check --content .
npx didxa build --content . --out dist --update-ledger
```

4. Commit and push to Git. To revise an already-published piece later, edit the same `.md` file and commit—keeping the same slug preserves every inbound link, and if you rename a slug, Didxa's URL ledger reminds you to add an `aliases:` redirect so no link ever breaks.

### 2. Publishing from Google Docs (Manual Export or `didxa sync`)

If you prefer drafting in **Google Docs**:

1. **Direct manual export:** In Google Docs, select **File → Download → Markdown (`.md`)**. Save the file inside `portals/<portal-id>/content/<kind>/<slug>.md`, remove any duplicate leading `# Title` line, add YAML frontmatter, and run `didxa check` and `didxa build --update-ledger`.
2. **CLI sync (`didxa sync`):** Organize drafts in a Google Drive folder (`<portal-id>/<essays|posts|pages|releases>/`), configure `sync.yaml` with your Drive folder ID, and run `didxa sync --content /path/to/content-repo` to pull updates straight into Git Markdown while keeping slugs intact.

## Starting a New Project or Portal

Didxa separates the **engine** (`copalero/didxa`) from your **content** repository, so spinning up a brand-new site takes only a few commands:

```bash
npm install github:copalero/didxa
npx didxa init my-portal --content . \
  --title "My New Portal" --base-url "https://example.org"
npx didxa new essay "First Essay" --portal my-portal --content .
npx didxa dev --content . --out dist
```

## Optional: Using an AI Assistant

If you already use an AI coding assistant with GitHub (or Google Drive) connected, you can optionally ask it to run the same CLI steps for you—such as formatting frontmatter, exporting a Google Doc to Markdown, and running `didxa check` and `didxa build --update-ledger` before you review the diff. The manual Markdown and CLI workflow above is always the official, self-sufficient way to publish.

## Day-to-Day Command Reference

- `didxa new <essay|post|release|room|page> "<Title>" --portal <id>` — scaffold a dated draft.
- `didxa sync` — pull Google Docs from a configured Drive folder into Git Markdown.
- `didxa dev` — live preview with drafts enabled and auto-rebuild on save.
- `didxa check` — validate internal links, feeds, and persistent URL ledger without modifying `dist/`.
- `didxa build --update-ledger` — production build that locks newly published URLs into `url-ledger.json`.
- `didxa archive` — export a self-contained offline `.tar.gz` snapshot with a SHA-256 manifest.
