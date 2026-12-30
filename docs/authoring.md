# Didxa Authoring & Theming Cheat Sheet

> **Project Website:** [didxa.org](https://didxa.org/) (English) · [didxa.org/es/](https://didxa.org/es/) (Español)

Everything you need to write, edit, preview, theme, and publish directly with Markdown, Git, and the Didxa CLI.

## 1. Day-to-Day Writing & Editing (Official Workflow)

The `didxa` CLI is bundled inside `copalero/didxa` (it is not built into GitHub). You can edit and publish in two manual ways:

- **In your web browser on GitHub.com (no terminal needed):** Open your content repository on GitHub, click **Add file → Create new file** (or open an existing `.md` file and click the pencil **Edit** icon), write your Markdown, and click **Commit changes**. GitHub Actions runs `didxa check`, builds your site, and deploys automatically.
- **Locally in a Terminal (for live preview & full CLI tools):** Install **[Node.js 22+](https://nodejs.org/)** and **Git** once on your computer, open **Terminal** (macOS), **Windows Terminal / PowerShell** (Windows), or VS Code's built-in terminal, `cd` into your cloned content repository, and run `npm install` once to install the `didxa` CLI locally:

```bash
# Scaffold a new draft (sets folder, kebab-case slug, today's date, draft: true)
npx didxa new essay "My Essay Title" --portal my-portal --content .

# Live preview in your browser (includes drafts, serves _redirects locally, auto-rebuilds on save)
npx didxa dev --content . --out dist

# Validate links, feeds, and URL persistence without touching dist/
npx didxa check --content .

# Production build & lock newly published URLs into url-ledger.json
npx didxa build --content . --out dist --update-ledger
```

To edit an already-published piece, open its Markdown file in your editor (or on GitHub.com), save your changes, and commit. Keeping the same slug preserves every inbound link.

## 2. Content Folder Layout

```text
<contentRoot>/
  portals/
    <portal-id>/
      portal.yaml              # Required: id, title, baseUrl; optional: tagline, description, language, author, location, colorScheme (auto|light|dark), nav, footerNote, ogImage, history, historySince
      redirects.yaml           # Optional: permanent 301 redirect rules
      url-ledger.json          # Auto-maintained by `didxa build --update-ledger`
      content/
        essays/*.md            # -> /essays/<slug>/
        posts/*.md             # -> /posts/<slug>/
        releases/*.md          # -> /releases/<project>/<version>/
        rooms/*.md             # -> /rooms/<slug>/ (auto-infers layout: canvas)
        pages/*.md             # -> /<slug>/ (slug: index overrides home page /)
      islands/*.ts             # Vite-bundled interactive TypeScript islands
      theme/
        theme.css              # Layer-2 @layer theme token/style overrides
        fonts/*.woff2          # Auto-parsed into /assets/fonts.css (<Family>-<Weight><Style>.woff2)
        layouts.ts             # Optional bespoke HTML layout overrides
      static/                  # Copied verbatim to portal root (e.g., favicon.svg, robots.txt)
      media/                   # Heavy audio/video/images pushed to R2 via `didxa media push`
```

**Page bundles:** Place `index.md` inside `content/essays/<slug>/index.md` alongside images/diagrams; co-located non-`.md` files are copied right next to the compiled HTML.

## 3. Frontmatter Reference

Only `title` is required (`kind`, `slug`, and `layout` are inferred from the file path):

```yaml
---
title: "Why Self-Owned Publishing Matters"   # Required
summary: "Short description for cards, SEO, and feeds."
publishedAt: 2026-12-29                      # YYYY-MM-DD
updatedAt: 2026-12-30                        # Optional; shown on page when different from publishedAt
location: "Mexico City"                      # Optional; overrides portal.yaml default location
draft: true                                  # Hidden in `build`, visible with DRAFT badge in `dev`
tags: [publishing, ownership]                # Rendered as pills on document pages
aliases: ["/old-url/"]                       # Auto-generates 301 redirects
ogImage: "/images/card.png"                  # Optional per-page Open Graph image
history: true                                # Optional per-page /history/ override
# Releases only:
project: didxa
version: v0.1.0
# Interactive rooms only:
layout: canvas                               # Full-bleed viewport, zero portal chrome
island: islands/prayer-room.ts               # Relative to portal root
---
```

## 4. Creating a New Portal & Theming

```bash
didxa init linguistics --content /path/to/content-repo \
  --title "Linguistic Projects" --base-url "https://ling.example.org"
```

Override any of Didxa's 12 Layer-1 CSS tokens inside `portals/<id>/theme/theme.css`:

```css
@layer theme {
  :root {
    --dx-bg: #fafaf8;
    --dx-surface: #f2f1ec;
    --dx-fg: #181816;
    --dx-muted: #5a5953;
    --dx-accent: #2c4c7e;
    --dx-border: #dedcd3;
    --dx-font-body: system-ui, sans-serif;
    --dx-font-heading: Georgia, serif;
    --dx-font-mono: ui-monospace, monospace;
    --dx-measure: 68ch;
    --dx-space: 1.5rem;
    --dx-radius: 6px;
  }
}
```

- **Dark mode (`colorScheme: auto`):** Add overrides inside `@media (prefers-color-scheme: dark) { :root[data-color-scheme="auto"] { ... } }`.
- **Self-hosted fonts:** Drop `.woff2` files into `theme/fonts/` named `Family-Regular.woff2`, `Family-Bold.woff2`, `Family-Italic.woff2`, etc. Didxa automatically generates `/assets/fonts.css`.
- **Custom favicon & Open Graph image:** Place `static/favicon.svg` in your portal directory and set `ogImage: /images/og-default.png` in `portal.yaml`.
- **Custom print hiding:** Add class `dx-no-print` to any custom chrome element you want hidden when printing.

## 5. Renaming a Published URL (URL Ledger Recovery)

If `didxa build` reports `PERSISTENT_URL_DROPPED`:
1. Add `aliases: ["/old/url/"]` to the renamed article's frontmatter (or add a rule in `redirects.yaml`).
2. Run `didxa build --content <dir> --out dist --update-ledger`.

## 6. Heavy Media (Cloudflare R2) & Offline Archives

```bash
# Preview what will upload to R2
didxa media push [portal] --content /path/to/content-repo --dry-run

# Upload (requires R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL)
didxa media push [portal] --content /path/to/content-repo

# Create a self-contained offline snapshot (.tar.gz + SHA-256 manifest)
didxa archive [portal] --content /path/to/content-repo --archive-dir archives
```

## 7. Publishing from Google Drive & Google Docs

### Manual Export Workflow (Official)
1. In Google Docs: **File → Download → Markdown (`.md`)**.
2. Move the exported file to `portals/<portal-id>/content/<essays|posts|pages|releases>/<slug>.md` (or `<slug>/index.md` if it has images, copying image files into the same folder).
3. Clean up two common Google Docs export quirks:
   - Remove a leading `# Title` line if it duplicates the YAML `title:` field (Didxa renders `title:` as the page's `<h1>`).
   - Check that section headings start at `##` and image links point to local filenames (`./diagram.png`).
4. Add YAML frontmatter at the top (`title`, `summary`, `publishedAt`, optional `tags` / `draft`), then run `didxa dev`, `didxa check`, and `didxa build --update-ledger`.

### Automated CLI Sync (`didxa sync`)
If you keep drafts organized in Google Drive (`<portal-id>/<essays|posts|pages|releases>/`), add a `sync.yaml` file at the root of your content repository (`driveFolderId: "<folder-id>"`) and run:

```bash
didxa sync --content /path/to/content-repo --dry-run   # Preview changes
didxa sync --content /path/to/content-repo             # Pull Docs into Git Markdown
```

`didxa sync` tracks each document by `sourceDocId`, strips duplicate `# Title` headings, extracts inline images into page bundles, and preserves existing slugs across edits.

### Optional: AI-Assisted Helper
If you happen to work with an AI coding assistant connected to GitHub or Google Drive, you can optionally ask it to run these same steps—exporting a draft, adding frontmatter, and verifying with `didxa check` and `didxa build --update-ledger` before you review and commit.

## 8. Starting a New Project

```bash
npm install github:copalero/didxa
npx didxa init <portal-id> --content . --title "<Title>" --base-url "https://example.org"
npx didxa new essay "First Essay" --portal <portal-id> --content .
npx didxa dev --content . --out dist
```
