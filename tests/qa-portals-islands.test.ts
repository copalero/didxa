import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAllPortals, buildPortal } from '../src/builder/build.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function makeWorkspaceTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(REPO_ROOT, prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeFile(filePath: string, content: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('1. Three-portal isolation (alpha, beta, gamma)', () => {
  it('builds three distinct portals simultaneously with zero cross-portal leakage in HTML, CSS, feeds, or sitemaps', async () => {
    const root = await makeTempDir('didxa-qa-three-portals-');
    const contentRoot = path.join(root, 'content-root');
    const outRoot = path.join(root, 'dist');

    const portalSpecs = [
      {
        id: 'alpha',
        title: 'Alpha Journal',
        tagline: 'Morning light for alpha readers.',
        description: 'Alpha description unique token ALPHA_DESC_901.',
        baseUrl: 'https://alpha.example.org',
        language: 'en',
        colorScheme: 'light' as const,
        expectedMetaColorScheme: 'light',
        footerNote: 'ALPHA_FOOTER_SIG_111',
        nav: [
          { label: 'Alpha Home', href: '/' },
          { label: 'Alpha Essays', href: '/essays/' },
          { label: 'Alpha Feed', href: '/feed.xml' },
        ],
        cssToken: '--alpha-accent: #c1440e;',
        docPath: 'content/essays/alpha-essay.md',
        docUrl: '/essays/alpha-essay/',
        docTitle: 'Alpha Soliloquy',
        docSlug: 'alpha-essay',
        docKind: 'essay',
        docBody: 'UNIQUE_BODY_ALPHA_777',
      },
      {
        id: 'beta',
        title: 'Beta Nocturne',
        tagline: 'Deep midnight notes for beta visitors.',
        description: 'Beta description unique token BETA_DESC_902.',
        baseUrl: 'https://beta.example.net',
        language: 'es',
        colorScheme: 'dark' as const,
        expectedMetaColorScheme: 'dark',
        footerNote: 'BETA_FOOTER_SIG_222',
        nav: [
          { label: 'Beta Inicio', href: '/' },
          { label: 'Beta Notas', href: '/posts/' },
          { label: 'Beta Atom', href: '/feed.xml' },
        ],
        cssToken: '--beta-accent: #2b1d4a;',
        docPath: 'content/posts/beta-dispatch.md',
        docUrl: '/posts/beta-dispatch/',
        docTitle: 'Beta Dispatch',
        docSlug: 'beta-dispatch',
        docKind: 'post',
        docBody: 'UNIQUE_BODY_BETA_888',
      },
      {
        id: 'gamma',
        title: 'Gamma Observatory',
        tagline: 'Adaptive daylight and twilight for gamma.',
        description: 'Gamma description unique token GAMMA_DESC_903.',
        baseUrl: 'https://gamma.example.io',
        language: 'fr',
        colorScheme: 'auto' as const,
        expectedMetaColorScheme: 'light dark',
        footerNote: 'GAMMA_FOOTER_SIG_333',
        nav: [
          { label: 'Gamma Accueil', href: '/' },
          { label: 'Gamma Versions', href: '/releases/' },
          { label: 'Gamma Flux', href: '/feed.xml' },
        ],
        cssToken: '--gamma-accent: #1b6b5c;',
        docPath: 'content/releases/gamma-v1.md',
        docUrl: '/releases/gamma-cli/v1.0.0/',
        docTitle: 'Gamma CLI v1.0.0',
        docSlug: 'gamma-cli-v1',
        docKind: 'release',
        project: 'gamma-cli',
        version: 'v1.0.0',
        docBody: 'UNIQUE_BODY_GAMMA_999',
      },
    ];

    for (const spec of portalSpecs) {
      const portalDir = path.join(contentRoot, 'portals', spec.id);
      const navYaml = spec.nav
        .map((n) => `  - label: "${n.label}"\n    href: "${n.href}"`)
        .join('\n');
      await writeFile(
        path.join(portalDir, 'portal.yaml'),
        [
          `id: ${spec.id}`,
          `title: "${spec.title}"`,
          `tagline: "${spec.tagline}"`,
          `description: "${spec.description}"`,
          `baseUrl: "${spec.baseUrl}"`,
          `language: "${spec.language}"`,
          `colorScheme: ${spec.colorScheme}`,
          `footerNote: "${spec.footerNote}"`,
          'nav:',
          navYaml,
          '',
        ].join('\n')
      );
      await writeFile(
        path.join(portalDir, 'theme', 'theme.css'),
        `:root {\n  ${spec.cssToken}\n}\n`
      );
      const extraFrontmatter =
        spec.docKind === 'release'
          ? `project: ${spec.project}\nversion: ${spec.version}\n`
          : '';
      await writeFile(
        path.join(portalDir, spec.docPath),
        [
          '---',
          `title: "${spec.docTitle}"`,
          `kind: ${spec.docKind}`,
          `slug: ${spec.docSlug}`,
          `summary: "Summary for ${spec.id}."`,
          'publishedAt: "2026-12-20"',
          extraFrontmatter.trimEnd(),
          '---',
          '',
          `Body paragraph containing ${spec.docBody}.`,
          '',
        ]
          .filter((line) => line !== undefined)
          .join('\n')
      );
    }

    // Build via buildAllPortals AND also verify concurrent Promise.all buildPortal isolation
    const results = await buildAllPortals({ contentRoot, outRoot });
    expect(results.map((r) => r.portal.id)).toEqual(['alpha', 'beta', 'gamma']);
    for (const res of results) {
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);
    }

    // Also run simultaneous Promise.all builds into separate output dirs to confirm no shared mutable state
    const parallelOutRoot = path.join(root, 'dist-parallel');
    const parallelResults = await Promise.all(
      portalSpecs.map((spec) =>
        buildPortal(
          path.join(contentRoot, 'portals', spec.id),
          path.join(parallelOutRoot, spec.id)
        )
      )
    );
    expect(parallelResults).toHaveLength(3);
    for (const res of parallelResults) {
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);
    }

    for (const baseOut of [outRoot, parallelOutRoot]) {
      for (const spec of portalSpecs) {
        const portalOut = path.join(baseOut, spec.id);
        const indexHtml = await fs.readFile(path.join(portalOut, 'index.html'), 'utf8');
        const docHtml = await fs.readFile(
          path.join(portalOut, spec.docUrl.replace(/^\/+/, ''), 'index.html'),
          'utf8'
        );
        const notFoundHtml = await fs.readFile(path.join(portalOut, '404.html'), 'utf8');
        const themeCss = await fs.readFile(path.join(portalOut, 'assets', 'theme.css'), 'utf8');
        const atomXml = await fs.readFile(path.join(portalOut, 'feed.xml'), 'utf8');
        const jsonFeed = await fs.readFile(path.join(portalOut, 'feed.json'), 'utf8');
        const sitemapXml = await fs.readFile(path.join(portalOut, 'sitemap.xml'), 'utf8');

        // Own portal markers present
        expect(indexHtml).toContain(
          `<html lang="${spec.language}" data-color-scheme="${spec.colorScheme}">`
        );
        expect(indexHtml).toContain(
          `<meta name="color-scheme" content="${spec.expectedMetaColorScheme}">`
        );
        expect(indexHtml).toContain(spec.title);
        expect(indexHtml).toContain(spec.footerNote);
        for (const navItem of spec.nav) {
          expect(indexHtml).toContain(navItem.label);
        }
        expect(docHtml).toContain(spec.docBody);
        expect(docHtml).toContain(`<link rel="canonical" href="${spec.baseUrl}${spec.docUrl}">`);
        expect(themeCss).toContain(spec.cssToken);
        expect(atomXml).toContain(spec.baseUrl);
        expect(atomXml).toContain(spec.docTitle);
        expect(jsonFeed).toContain(spec.baseUrl);
        expect(jsonFeed).toContain(spec.docTitle);
        expect(sitemapXml).toContain(`${spec.baseUrl}${spec.docUrl}`);

        // Zero cross-portal leakage from the other two portals
        const allArtifacts = [
          indexHtml,
          docHtml,
          notFoundHtml,
          themeCss,
          atomXml,
          jsonFeed,
          sitemapXml,
        ].join('\n');

        for (const other of portalSpecs) {
          if (other.id === spec.id) continue;
          expect(allArtifacts).not.toContain(other.title);
          expect(allArtifacts).not.toContain(other.baseUrl);
          expect(allArtifacts).not.toContain(other.footerNote);
          expect(allArtifacts).not.toContain(other.cssToken);
          expect(allArtifacts).not.toContain(other.docTitle);
          expect(allArtifacts).not.toContain(other.docBody);
          expect(allArtifacts).not.toContain(other.nav[0].label);
        }
      }
    }
  });
});

describe('2. Self-hosted WOFF2 font end-to-end build', () => {
  it('copies WOFF2 files, generates fonts.css with @font-face, links fonts.css before theme.css, and passes internal link check', async () => {
    const root = await makeTempDir('didxa-qa-fonts-');
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: typography',
        'title: "Typography Portal"',
        'baseUrl: "https://typo.example.org"',
        'colorScheme: light',
        '',
      ].join('\n')
    );
    await writeFile(
      path.join(portalDir, 'theme', 'theme.css'),
      `:root { --dx-font-serif: 'Lora', Georgia, serif; }\n`
    );

    const regularBytes = Buffer.from('wOF2-dummy-lora-regular-bytes');
    const boldItalicBytes = Buffer.from('wOF2-dummy-lora-bold-italic-bytes');
    await writeFile(path.join(portalDir, 'theme', 'fonts', 'Lora-Regular.woff2'), regularBytes);
    await writeFile(
      path.join(portalDir, 'theme', 'fonts', 'Lora-BoldItalic.woff2'),
      boldItalicBytes
    );

    await writeFile(
      path.join(portalDir, 'content', 'essays', 'specimen.md'),
      [
        '---',
        'title: "Type Specimen"',
        'kind: essay',
        'slug: specimen',
        'publishedAt: "2026-12-21"',
        '---',
        '',
        'The quick brown fox jumps over the lazy dog.',
        '',
      ].join('\n')
    );

    const result = await buildPortal(portalDir, outDir);

    // Internal link check & build issues must have 0 errors
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

    // WOFF2 files copied intact
    const copiedRegular = await fs.readFile(
      path.join(outDir, 'assets', 'fonts', 'Lora-Regular.woff2')
    );
    const copiedBoldItalic = await fs.readFile(
      path.join(outDir, 'assets', 'fonts', 'Lora-BoldItalic.woff2')
    );
    expect(copiedRegular.equals(regularBytes)).toBe(true);
    expect(copiedBoldItalic.equals(boldItalicBytes)).toBe(true);

    // fonts.css generated with @font-face rules
    const fontsCss = await fs.readFile(path.join(outDir, 'assets', 'fonts.css'), 'utf8');
    expect(fontsCss).toContain('@font-face {');
    expect(fontsCss).toContain("font-family: 'Lora';");
    expect(fontsCss).toContain("src: url('./fonts/Lora-Regular.woff2') format('woff2');");
    expect(fontsCss).toContain('font-weight: 400;');
    expect(fontsCss).toContain('font-style: normal;');
    expect(fontsCss).toContain("src: url('./fonts/Lora-BoldItalic.woff2') format('woff2');");
    expect(fontsCss).toContain('font-weight: 700;');
    expect(fontsCss).toContain('font-style: italic;');
    expect(fontsCss).toContain('font-display: swap;');

    // <link rel="stylesheet" href="/assets/fonts.css"> appears BEFORE /assets/theme.css in HTML
    for (const relPath of ['index.html', 'essays/specimen/index.html', '404.html']) {
      const html = await fs.readFile(path.join(outDir, relPath), 'utf8');
      const baseIdx = html.indexOf('<link rel="stylesheet" href="/assets/base.css">');
      const fontsIdx = html.indexOf('<link rel="stylesheet" href="/assets/fonts.css">');
      const themeIdx = html.indexOf('<link rel="stylesheet" href="/assets/theme.css">');
      expect(baseIdx).toBeGreaterThan(-1);
      expect(fontsIdx).toBeGreaterThan(baseIdx);
      expect(themeIdx).toBeGreaterThan(fontsIdx);
    }
  });
});

describe('3. Draft filtering', () => {
  it('excludes draft: true documents by default and includes them when includeDrafts: true', async () => {
    const root = await makeTempDir('didxa-qa-drafts-');
    const portalDir = path.join(root, 'portal');
    const outProd = path.join(root, 'dist-prod');
    const outPreview = path.join(root, 'dist-preview');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: drafts-test',
        'title: "Drafts Portal"',
        'baseUrl: "https://drafts.example.org"',
        '',
      ].join('\n')
    );

    await writeFile(
      path.join(portalDir, 'content', 'posts', 'published.md'),
      [
        '---',
        'title: "Public Note"',
        'kind: post',
        'slug: public-note',
        'publishedAt: "2026-12-20"',
        '---',
        '',
        'Visible to everyone.',
        '',
      ].join('\n')
    );

    await writeFile(
      path.join(portalDir, 'content', 'posts', 'secret-draft.md'),
      [
        '---',
        'title: "Secret Draft Note"',
        'kind: post',
        'slug: secret-draft',
        'draft: true',
        'publishedAt: "2026-12-22"',
        '---',
        '',
        'Not ready for publication.',
        '',
      ].join('\n')
    );

    // Default (includeDrafts omitted / false)
    const prodResult = await buildPortal(portalDir, outProd);
    expect(prodResult.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(prodResult.documents.map((d) => d.frontmatter.slug)).toEqual(['public-note']);
    expect(prodResult.publishedUrls).toContain('/posts/public-note/');
    expect(prodResult.publishedUrls).not.toContain('/posts/secret-draft/');
    expect(await exists(path.join(outProd, 'posts', 'public-note', 'index.html'))).toBe(true);
    expect(await exists(path.join(outProd, 'posts', 'secret-draft', 'index.html'))).toBe(false);

    const prodIndex = await fs.readFile(path.join(outProd, 'index.html'), 'utf8');
    const prodFeed = await fs.readFile(path.join(outProd, 'feed.xml'), 'utf8');
    const prodJsonFeed = await fs.readFile(path.join(outProd, 'feed.json'), 'utf8');
    const prodSitemap = await fs.readFile(path.join(outProd, 'sitemap.xml'), 'utf8');
    for (const output of [prodIndex, prodFeed, prodJsonFeed, prodSitemap]) {
      expect(output).not.toContain('Secret Draft Note');
      expect(output).not.toContain('secret-draft');
    }

    // Explicit includeDrafts: false behaves identically
    const prodExplicitFalse = await buildPortal(portalDir, path.join(root, 'dist-prod-false'), {
      includeDrafts: false,
    });
    expect(prodExplicitFalse.documents.map((d) => d.frontmatter.slug)).toEqual(['public-note']);

    // includeDrafts: true
    const previewResult = await buildPortal(portalDir, outPreview, { includeDrafts: true });
    expect(previewResult.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(previewResult.documents.map((d) => d.frontmatter.slug)).toEqual([
      'secret-draft',
      'public-note',
    ]);
    expect(previewResult.publishedUrls).toContain('/posts/secret-draft/');
    expect(await exists(path.join(outPreview, 'posts', 'secret-draft', 'index.html'))).toBe(true);

    const previewIndex = await fs.readFile(path.join(outPreview, 'index.html'), 'utf8');
    const previewFeed = await fs.readFile(path.join(outPreview, 'feed.xml'), 'utf8');
    const previewJsonFeed = await fs.readFile(path.join(outPreview, 'feed.json'), 'utf8');
    const previewSitemap = await fs.readFile(path.join(outPreview, 'sitemap.xml'), 'utf8');
    for (const output of [previewIndex, previewFeed, previewJsonFeed, previewSitemap]) {
      expect(output).toContain('secret-draft');
    }
  });
});

describe('4. Error handling (DUPLICATE_URL & MISSING_ISLAND_ENTRY)', () => {
  it('reports DUPLICATE_URL error when two files resolve to the same canonical URL', async () => {
    const root = await makeTempDir('didxa-qa-dup-url-');
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: dup-portal',
        'title: "Duplicate URL Portal"',
        'baseUrl: "https://dup.example.org"',
        '',
      ].join('\n')
    );

    await writeFile(
      path.join(portalDir, 'content', 'posts', 'first.md'),
      [
        '---',
        'title: "First Post"',
        'kind: post',
        'slug: same-slug',
        'publishedAt: "2026-12-20"',
        '---',
        '',
        'First content.',
        '',
      ].join('\n')
    );

    await writeFile(
      path.join(portalDir, 'content', 'posts', 'second.md'),
      [
        '---',
        'title: "Second Post"',
        'kind: post',
        'slug: same-slug',
        'publishedAt: "2026-12-21"',
        '---',
        '',
        'Second content colliding on /posts/same-slug/.',
        '',
      ].join('\n')
    );

    const result = await buildPortal(portalDir, outDir, { updateLedger: true });
    const dupErrors = result.issues.filter(
      (i) => i.level === 'error' && i.code === 'DUPLICATE_URL'
    );
    expect(dupErrors).toHaveLength(1);
    expect(dupErrors[0].message).toContain('/posts/same-slug/');
    expect(dupErrors[0].file).toContain('second.md');
    // Ledger must not be written when build has errors
    expect(await exists(path.join(portalDir, 'url-ledger.json'))).toBe(false);
  });

  it('reports MISSING_ISLAND_ENTRY error when island: points to a nonexistent file', async () => {
    const root = await makeTempDir('didxa-qa-missing-island-');
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: missing-island-portal',
        'title: "Missing Island Portal"',
        'baseUrl: "https://missing-island.example.org"',
        '',
      ].join('\n')
    );

    await writeFile(
      path.join(portalDir, 'content', 'rooms', 'broken-room.md'),
      [
        '---',
        'title: "Broken Room"',
        'kind: room',
        'slug: broken-room',
        'layout: canvas',
        'island: islands/nonexistent-entry.ts',
        '---',
        '',
        'Placeholder content.',
        '',
      ].join('\n')
    );

    const result = await buildPortal(portalDir, outDir);
    const missingErrors = result.issues.filter(
      (i) => i.level === 'error' && i.code === 'MISSING_ISLAND_ENTRY'
    );
    expect(missingErrors).toHaveLength(1);
    expect(missingErrors[0].message).toContain('islands/nonexistent-entry.ts');
    expect(missingErrors[0].file).toContain('broken-room.md');
  });
});

describe('5. Custom slug: index home page override & nested page-bundle assets', () => {
  it('replaces auto-generated listing index with custom slug: index page and copies nested page-bundle assets', async () => {
    const root = await makeTempDir('didxa-qa-index-bundle-');
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: custom-home-portal',
        'title: "Custom Home Portal"',
        'baseUrl: "https://home.example.org"',
        '',
      ].join('\n')
    );

    // Custom home page overriding `/`
    await writeFile(
      path.join(portalDir, 'content', 'pages', 'home.md'),
      [
        '---',
        'title: "Welcome Manifesto"',
        'kind: page',
        'slug: index',
        'summary: "Handcrafted landing page."',
        '---',
        '',
        'CUSTOM_HOME_OVERRIDE_CONTENT — read the [rich essay](/essays/rich/).',
        '',
      ].join('\n')
    );

    // Nested page bundle: content/essays/rich/index.md + images/photo.png
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    await writeFile(
      path.join(portalDir, 'content', 'essays', 'rich', 'index.md'),
      [
        '---',
        'title: "Rich Media Essay"',
        'kind: essay',
        'slug: rich',
        'publishedAt: "2026-12-23"',
        '---',
        '',
        'An essay with a co-located nested asset:',
        '',
        '![Field photo](/essays/rich/images/photo.png)',
        '',
      ].join('\n')
    );
    await writeFile(
      path.join(portalDir, 'content', 'essays', 'rich', 'images', 'photo.png'),
      pngBytes
    );

    const result = await buildPortal(portalDir, outDir);
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

    // Custom home page replaces auto-generated listing index
    const indexHtml = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('Welcome Manifesto');
    expect(indexHtml).toContain('CUSTOM_HOME_OVERRIDE_CONTENT');
    expect(indexHtml).not.toContain('class="dx-list"');
    expect(result.publishedUrls.filter((u) => u === '/')).toHaveLength(1);

    // Nested page-bundle asset copied to dist/essays/rich/images/photo.png
    const copiedPngPath = path.join(outDir, 'essays', 'rich', 'images', 'photo.png');
    expect(await exists(copiedPngPath)).toBe(true);
    const copiedPng = await fs.readFile(copiedPngPath);
    expect(copiedPng.equals(pngBytes)).toBe(true);

    // Source markdown itself must NOT be copied to dist
    expect(await exists(path.join(outDir, 'essays', 'rich', 'index.md'))).toBe(false);
    expect(await exists(path.join(outDir, 'essays', 'rich', 'index.html'))).toBe(true);
  });
});

describe('6. layout: canvas isolation with theme/layouts.ts override and Vite-bundled island', () => {
  it('bypasses theme/layouts.ts override and emits zero portal chrome on layout: canvas while mounting Vite-bundled island script', async () => {
    const root = await makeWorkspaceTempDir('.didxa-qa-canvas-island-');
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');

    await writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: sanctuary-portal',
        'title: "Sanctuary Portal"',
        'baseUrl: "https://sanctuary.example.org"',
        'colorScheme: dark',
        'footerNote: "SANCTUARY_PORTAL_FOOTER"',
        '',
      ].join('\n')
    );

    // Portal layout override in theme/layouts.ts
    await writeFile(
      path.join(portalDir, 'theme', 'layouts.ts'),
      `
export function renderDocumentPage(portal: { title: string }, doc: { frontmatter: { title: string }; html: string }): string {
  return \`<!doctype html>
<html lang="en">
  <head><title>\${doc.frontmatter.title} — \${portal.title}</title></head>
  <body data-custom-override="true">
    <header class="custom-override-header">\${portal.title}</header>
    <main>\${doc.html}</main>
    <footer class="custom-override-footer">CUSTOM_OVERRIDE_CHROME</footer>
  </body>
</html>\`;
}
`
    );

    // Regular document to verify theme/layouts.ts IS loaded and active
    await writeFile(
      path.join(portalDir, 'content', 'posts', 'regular-post.md'),
      [
        '---',
        'title: "Regular Post"',
        'kind: post',
        'slug: regular-post',
        'publishedAt: "2026-12-24"',
        '---',
        '',
        'Standard post body.',
        '',
      ].join('\n')
    );

    // Real TypeScript island entry bundled by Vite
    await writeFile(
      path.join(portalDir, 'islands', 'prayer-canvas.ts'),
      `
const root = document.getElementById('didxa-canvas-root');
if (root) {
  root.setAttribute('data-island-mounted', 'prayer-canvas-ready');
}
export const islandReady = true;
`
    );

    // Canvas page referencing the island
    await writeFile(
      path.join(portalDir, 'content', 'rooms', 'prayer-canvas.md'),
      [
        '---',
        'title: "Quiet Prayer Room"',
        'kind: room',
        'slug: prayer-canvas',
        'layout: canvas',
        'summary: "Immersive full-bleed contemplation."',
        'island: islands/prayer-canvas.ts',
        'publishedAt: "2026-12-25"',
        '---',
        '',
        '<div class="canvas-stage">Candlelight</div>',
        '',
      ].join('\n')
    );

    const result = await buildPortal(portalDir, outDir);
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

    // 1) Confirm theme/layouts.ts override WAS applied to the regular post
    const regularHtml = await fs.readFile(
      path.join(outDir, 'posts', 'regular-post', 'index.html'),
      'utf8'
    );
    expect(regularHtml).toContain('data-custom-override="true"');
    expect(regularHtml).toContain('custom-override-header');
    expect(regularHtml).toContain('CUSTOM_OVERRIDE_CHROME');

    // 2) Confirm layout: canvas BYPASSED theme/layouts.ts and emitted ZERO portal chrome
    const canvasHtml = await fs.readFile(
      path.join(outDir, 'rooms', 'prayer-canvas', 'index.html'),
      'utf8'
    );
    expect(canvasHtml).toContain('<body class="dx-canvas">');
    expect(canvasHtml).toContain(
      '<main id="didxa-canvas-root" data-portal="sanctuary-portal" data-slug="prayer-canvas">'
    );
    expect(canvasHtml).toContain('<div class="canvas-stage">Candlelight</div>');

    // Zero override markers and zero portal header/footer chrome
    expect(canvasHtml).not.toContain('data-custom-override');
    expect(canvasHtml).not.toContain('custom-override-header');
    expect(canvasHtml).not.toContain('CUSTOM_OVERRIDE_CHROME');
    expect(canvasHtml).not.toContain('dx-header');
    expect(canvasHtml).not.toContain('dx-footer');
    expect(canvasHtml).not.toContain('dx-nav');
    expect(canvasHtml).not.toContain('<header');
    expect(canvasHtml).not.toContain('<footer');
    expect(canvasHtml).not.toContain('SANCTUARY_PORTAL_FOOTER');

    // 3) Confirm Vite-bundled island script is mounted and exists on disk
    const islandMatch = canvasHtml.match(
      /<script type="module" src="(\/assets\/islands\/prayer-canvas\/index-[A-Za-z0-9_-]+\.js)"><\/script>/
    );
    expect(islandMatch).not.toBeNull();
    const bundledJsPath = path.join(outDir, islandMatch![1].replace(/^\//, ''));
    expect(await exists(bundledJsPath)).toBe(true);
    const bundledJs = await fs.readFile(bundledJsPath, 'utf8');
    expect(bundledJs).toContain('prayer-canvas-ready');
  });
});
