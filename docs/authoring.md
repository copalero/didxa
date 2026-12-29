# Didxa Authoring & Theming Cheat Sheet

Everything you need to write, preview, theme, and publish without reading engine source code.

## 1. Day-to-Day Writing

```bash
# Scaffold a new draft (sets folder, kebab-case slug, today's date, draft: true)
didxa new essay "My Essay Title" --portal personal --content /path/to/didxa-content

# Live preview (includes drafts, serves _redirects locally, auto-rebuilds on save)
didxa dev --content /path/to/didxa-content --out dist

# Validate links, feeds, and URL persistence without touching dist/
didxa check --content /path/to/didxa-content

# Production build & lock newly published URLs into url-ledger.json
didxa build --content /path/to/didxa-content --out dist --update-ledger
```

## 2. Content Folder Layout

```text
<contentRoot>/
  portals/
    <portal-id>/
      portal.yaml              # Required: id, title, baseUrl; optional: tagline, description, language, author, colorScheme (auto|light|dark), nav, footerNote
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
      static/                  # Copied verbatim to portal root (e.g., favicon, robots.txt)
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
draft: true                                  # Hidden in `build`, visible with DRAFT badge in `dev`
tags: [publishing, ownership]                # Rendered as pills on document pages
aliases: ["/old-url/"]                       # Auto-generates 301 redirects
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
didxa init linguistics --content /path/to/didxa-content \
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
- **Custom print hiding:** Add class `dx-no-print` to any custom chrome element you want hidden when printing.

## 5. Renaming a Published URL (URL Ledger Recovery)

If `didxa build` reports `PERSISTENT_URL_DROPPED`:
1. Add `aliases: ["/old/url/"]` to the renamed article's frontmatter (or add a rule in `redirects.yaml`).
2. Run `didxa build --content <dir> --out dist --update-ledger`.

## 6. Heavy Media (Cloudflare R2) & Offline Archives

```bash
# Preview what will upload to R2
didxa media push [portal] --content /path/to/didxa-content --dry-run

# Upload (requires R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL)
didxa media push [portal] --content /path/to/didxa-content

# Create a self-contained offline snapshot (.tar.gz + SHA-256 manifest)
didxa archive [portal] --content /path/to/didxa-content --archive-dir archives
```
