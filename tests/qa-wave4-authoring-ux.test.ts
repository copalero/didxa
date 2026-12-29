import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildPortal, renderMarkdownFile } from '../src/index.js';

const tmpDirs: string[] = [];

async function makeTempPortal(
  files: Record<string, string>,
  portalYaml = `id: ux-test
title: Authoring UX Test Portal
tagline: Testing realistic human authoring patterns
description: QA Wave 4 Front 3 portal
baseUrl: https://ux-test.example.org
language: en
`
): Promise<{ root: string; portalDir: string; outDir: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-w4-ux-'));
  tmpDirs.push(root);
  const portalDir = path.join(root, 'portal');
  const outDir = path.join(root, 'dist');
  await fs.mkdir(portalDir, { recursive: true });
  await fs.writeFile(path.join(portalDir, 'portal.yaml'), portalYaml, 'utf8');

  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(portalDir, relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }

  return { root, portalDir, outDir };
}

afterEach(async () => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('Wave 4 Front 3 — 1. Same slug across different content kinds', () => {
  it('builds content/posts/hello.md and content/essays/hello.md without DUPLICATE_URL', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/hello.md': `---
title: Hello Post
publishedAt: 2026-05-01
---

A short post named hello.
`,
      'content/essays/hello.md': `---
title: Hello Essay
publishedAt: 2026-05-02
---

A long-form essay also named hello.
`,
      'content/rooms/hello.md': `---
title: Hello Room
publishedAt: 2026-05-03
---

<p>An immersive room also named hello.</p>
`,
      'content/pages/hello.md': `---
title: Hello Page
---

A standalone page also named hello.
`,
    });

    const result = await buildPortal(portalDir, outDir);

    const dupErrors = result.issues.filter((i) => i.code === 'DUPLICATE_URL');
    expect(dupErrors).toHaveLength(0);
    expect(result.issues.filter((i) => i.level === 'error')).toHaveLength(0);

    expect(result.publishedUrls).toContain('/posts/hello/');
    expect(result.publishedUrls).toContain('/essays/hello/');
    expect(result.publishedUrls).toContain('/rooms/hello/');
    expect(result.publishedUrls).toContain('/hello/');

    const postHtml = await fs.readFile(path.join(outDir, 'posts', 'hello', 'index.html'), 'utf8');
    const essayHtml = await fs.readFile(path.join(outDir, 'essays', 'hello', 'index.html'), 'utf8');
    expect(postHtml).toContain('Hello Post');
    expect(essayHtml).toContain('Hello Essay');
  });

  it('exposes island output collision when two different kinds share a slug and both attach islands', async () => {
    // src/builder/build.ts:252 calls bundleIsland(realIslandEntry, outDir, parsed.frontmatter.slug)
    // using only `slug` (not kind+slug) as islandId, with emptyOutDir: true (build.ts:116).
    const { portalDir, outDir } = await makeTempPortal({
      'islands/post-widget.ts': `export const marker = 'POST_ISLAND_MARKER'; console.log(marker);\n`,
      'islands/essay-widget.ts': `export const marker = 'ESSAY_ISLAND_MARKER'; console.log(marker);\n`,
      'content/posts/shared.md': `---
title: Shared Post
island: islands/post-widget.ts
publishedAt: 2026-05-01
---

Post with its own island.
`,
      'content/essays/shared.md': `---
title: Shared Essay
island: islands/essay-widget.ts
publishedAt: 2026-05-02
---

Essay with a different island but the same slug.
`,
    });

    const result = await buildPortal(portalDir, outDir);
    const postDoc = result.documents.find((d) => d.url === '/posts/shared/');
    const essayDoc = result.documents.find((d) => d.url === '/essays/shared/');
    expect(postDoc).toBeDefined();
    expect(essayDoc).toBeDefined();

    // Expect distinct island script URLs so one does not clobber the other
    expect(postDoc!.islandScriptUrl).not.toBe(essayDoc!.islandScriptUrl);
  });
});

describe('Wave 4 Front 3 — 2. Missing publishedAt mixed with dated documents (deterministic sorting)', () => {
  it('produces identical deterministic document ordering across repeated builds', async () => {
    const files: Record<string, string> = {
      'content/posts/alpha.md': `---
title: Alpha Undated
---
No date on alpha.
`,
      'content/posts/beta.md': `---
title: Beta Dated Newer
publishedAt: 2026-10-15
---
Dated newer.
`,
      'content/posts/gamma.md': `---
title: Gamma Undated
---
No date on gamma.
`,
      'content/posts/delta.md': `---
title: Delta Dated Older
publishedAt: 2025-01-20
---
Dated older.
`,
      'content/posts/epsilon.md': `---
title: Epsilon Same Date As Beta
publishedAt: 2026-10-15
---
Same date as beta.
`,
      'content/essays/zeta.md': `---
title: Zeta Undated Essay
---
Undated essay.
`,
    };

    const { portalDir, outDir } = await makeTempPortal(files);

    const orders: string[][] = [];
    for (let i = 0; i < 5; i++) {
      const res = await buildPortal(portalDir, outDir);
      orders.push(res.documents.map((d) => d.url));
    }

    for (const order of orders) {
      expect(order).toEqual(orders[0]);
    }

    // Dated documents come first (newest-first), undated follow in deterministic file-path order
    const firstOrder = orders[0];
    expect(firstOrder.slice(0, 2)).toEqual(['/posts/beta/', '/posts/epsilon/']);
    expect(firstOrder[2]).toBe('/posts/delta/');
    expect(firstOrder.slice(3)).toEqual(['/essays/zeta/', '/posts/alpha/', '/posts/gamma/']);
  });

  it('documents Atom feed <updated> behavior when undated documents are present', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/only-undated.md': `---
title: Timeless Note
---
No publishedAt frontmatter.
`,
    });

    await buildPortal(portalDir, outDir);
    const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
    const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));

    // Atom falls back to new Date().toISOString() via toIsoDate(undefined) (src/feeds/generators.ts:10-14)
    expect(atomXml).toMatch(/<updated>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z<\/updated>/);
    // JSON feed omits date_published when publishedAt is missing
    expect(jsonFeed.items[0].date_published).toBeUndefined();
  });
});

describe('Wave 4 Front 3 — 3. Realistic prose edge cases & canvas room HTML/CSS/SVG', () => {
  it('preserves currency ($50 and $100), curly quotes, em-dashes, nested blockquotes, footnotes, and inline <figure>', async () => {
    const md = `---
title: Realistic Literary Essay
kind: essay
publishedAt: 2026-06-10
---

The grant cost between $50 and $100 — not “cheap,” yet not ‘prohibitive’ either…

> Outer quotation from an elder:
>
> > Nested inner quotation with an em-dash — and $75 in offerings.

This claim has a citation[^1] and a second note[^note-two].

<figure class="photo-plate">
  <img src="/images/altar.svg" alt="Community altar" />
  <figcaption>Figure 1: Offerings — photographed in Oaxaca.</figcaption>
</figure>

[^1]: First footnote text with $50 mentioned.
[^note-two]: Second footnote with “curly quotes”.
`;

    const parsed = await renderMarkdownFile(md, 'content/essays/literary.md');

    // Currency must not be mangled into LaTeX math
    expect(parsed.html).toContain('$50 and $100');
    expect(parsed.html).toContain('$75');

    // Curly quotes, em-dashes, ellipsis preserved
    expect(parsed.html).toContain('—');
    expect(parsed.html).toContain('“cheap,”');
    expect(parsed.html).toContain('‘prohibitive’');
    expect(parsed.html).toContain('…');

    // Nested blockquotes
    expect(parsed.html).toMatch(/<blockquote>[\s\S]*<blockquote>[\s\S]*Nested inner quotation[\s\S]*<\/blockquote>[\s\S]*<\/blockquote>/);

    // GFM footnotes
    expect(parsed.html).toContain('data-footnote-ref');
    expect(parsed.html).toContain('data-footnotes');
    expect(parsed.html).toContain('First footnote text with $50 mentioned.');
    expect(parsed.html).toContain('Second footnote with “curly quotes”.');

    // Inline HTML <figure> and <figcaption> preserved via rehype-raw
    expect(parsed.html).toContain('<figure class="photo-plate">');
    expect(parsed.html).toContain('<figcaption>Figure 1: Offerings — photographed in Oaxaca.</figcaption>');
  });

  it('renders custom <style> and <svg> inside a layout: canvas room without portal chrome or broken link errors', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/rooms/prayer-room.md': `---
title: Quiet Prayer Room
layout: canvas
publishedAt: 2026-07-01
---

<style>
  .sanctuary { min-height: 100vh; display: grid; place-items: center; background: #141210; color: #f4efe6; }
  .candle-glow { filter: drop-shadow(0 0 12px #f5b942); }
</style>

<section class="sanctuary">
  <svg class="candle-glow" viewBox="0 0 100 100" width="120" height="120" role="img" aria-label="Candle">
    <circle cx="50" cy="40" r="14" fill="#f5b942" />
    <rect x="44" y="54" width="12" height="36" rx="2" fill="#f4efe6" />
  </svg>
  <p>Breathe in stillness.</p>
</section>
`,
    });

    const result = await buildPortal(portalDir, outDir);
    expect(result.issues.filter((i) => i.level === 'error')).toHaveLength(0);

    const html = await fs.readFile(path.join(outDir, 'rooms', 'prayer-room', 'index.html'), 'utf8');
    // Canvas mode omits portal chrome (header/footer) and wraps in #didxa-canvas-root
    expect(html).toContain('class="dx-canvas"');
    expect(html).toContain('id="didxa-canvas-root"');
    expect(html).not.toContain('class="dx-header"');
    expect(html).not.toContain('class="dx-footer"');

    // Custom <style> and <svg> preserved intact
    expect(html).toContain('<style>');
    expect(html).toContain('.sanctuary { min-height: 100vh;');
    expect(html).toContain('<svg class="candle-glow"');
    expect(html).toContain('<circle cx="50" cy="40" r="14" fill="#f5b942"></circle>');

    // Check whether <style> CSS leaked into plainText / feed summary when summary is omitted
    const roomDoc = result.documents.find((d) => d.url === '/rooms/prayer-room/')!;
    const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
    const roomFeedItem = jsonFeed.items.find((i: any) => i.url.endsWith('/rooms/prayer-room/'));
    // Expected good UX: CSS declarations inside <style> should NOT leak into plainText or feed summary
    expect(roomDoc.plainText).not.toContain('min-height: 100vh');
    expect(roomFeedItem.summary).not.toContain('.sanctuary');
  });
});

describe('Wave 4 Front 3 — 4. Case sensitivity & whitespace mistakes in frontmatter', () => {
  it('tests kind: Essay (capitalized) and kind with surrounding whitespace', async () => {
    const capitalized = `---
title: Capitalized Kind
kind: Essay
---
Body text.
`;
    const padded = `---
title: Padded Kind
kind: " essay "
---
Body text.
`;

    // Currently src/markdown/pipeline.ts:98-103 does NOT trim or lowercase rawData.kind
    await expect(renderMarkdownFile(capitalized, 'content/essays/cap-kind.md')).rejects.toThrow(
      /Invalid frontmatter "kind" \(Essay\)/
    );
    await expect(renderMarkdownFile(padded, 'content/essays/pad-kind.md')).rejects.toThrow(
      /Invalid frontmatter "kind" \( essay \)/
    );
  });

  it('tests layout: Canvas (capitalized), padded layout, and empty string layout', async () => {
    const capitalized = `---
title: Capitalized Layout
layout: Canvas
---
Body text.
`;
    const padded = `---
title: Padded Layout
layout: " canvas "
---
Body text.
`;
    const empty = `---
title: Empty Layout
layout: ""
---
Body text.
`;

    // Currently src/markdown/pipeline.ts:125-130 does NOT trim, lowercase, or treat empty string as unset
    await expect(renderMarkdownFile(capitalized, 'content/rooms/cap-layout.md')).rejects.toThrow(
      /Invalid frontmatter "layout" \(Canvas\)/
    );
    await expect(renderMarkdownFile(padded, 'content/rooms/pad-layout.md')).rejects.toThrow(
      /Invalid frontmatter "layout" \( canvas \)/
    );
    await expect(renderMarkdownFile(empty, 'content/rooms/empty-layout.md')).rejects.toThrow(
      /Invalid frontmatter "layout" \(\)/
    );
  });

  it('tests Windows backslash in island frontmatter (island: islands\\\\prayer-room.ts) on POSIX', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'islands/prayer-room.ts': `console.log('prayer room mounted');\n`,
      'content/rooms/win-island.md': `---
title: Windows Path Room
layout: canvas
island: islands\\prayer-room.ts
---

<p>Room referencing island with Windows backslash.</p>
`,
    });

    const result = await buildPortal(portalDir, outDir);

    // Expected good UX: normalizing Windows backslash to POSIX slash would find islands/prayer-room.ts
    // Assert zero errors so Vitest flags the gap if POSIX fails to resolve it
    expect(result.issues.filter((i) => i.code === 'MISSING_ISLAND_ENTRY')).toHaveLength(0);
    const roomDoc = result.documents.find((d) => d.url === '/rooms/win-island/');
    expect(roomDoc?.islandScriptUrl).toMatch(/^\/assets\/islands\/win-island\/index-[A-Za-z0-9_-]+\.js$/);
  });

  it('documents uppercase slug rejection and string draft: "true" footgun', async () => {
    const upperSlug = `---
title: Uppercase Slug
slug: My-Essay
---
Body.
`;
    // src/markdown/pipeline.ts:109-123 trims slug but does not lowercase or auto-normalize explicit slug
    await expect(renderMarkdownFile(upperSlug, 'content/essays/upper.md')).rejects.toThrow(
      /Invalid slug "My-Essay"/
    );

    const stringDraft = `---
title: Accidental Public Draft
draft: "true"
---
Author wrote draft: "true" in quotes.
`;
    // Quoted "true" must safely parse as draft: true so authors never accidentally publish drafts
    const parsed = await renderMarkdownFile(stringDraft, 'content/posts/accidental-draft.md');
    expect(parsed.frontmatter.draft).toBe(true);
  });
});

describe('Wave 4 Front 3 — 5. Frontmatter aliases (self-alias, missing leading slash, shadowing)', () => {
  it('normalizes aliases missing a leading slash (aliases: ["old-post"]) into valid 301 redirects', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/new-post.md': `---
title: New Post
publishedAt: 2026-08-01
aliases:
  - old-post
  - legacy/post.html
---

Moved here from old-post.
`,
    });

    const result = await buildPortal(portalDir, outDir);
    expect(result.issues.filter((i) => i.level === 'error')).toHaveLength(0);
    expect(result.redirects).toEqual([
      { from: '/old-post/', to: '/posts/new-post/', status: 301 },
      { from: '/legacy/post.html', to: '/posts/new-post/', status: 301 },
    ]);

    const cfRedirects = await fs.readFile(path.join(outDir, '_redirects'), 'utf8');
    expect(cfRedirects).toBe(
      '/old-post/ /posts/new-post/ 301\n/legacy/post.html /posts/new-post/ 301\n'
    );
  });

  it('catches self-alias (alias pointing to same URL as doc.url) as REDIRECT_LOOP', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/self-loop.md': `---
title: Self Alias Post
publishedAt: 2026-08-02
aliases:
  - /posts/self-loop/
---

Oops, aliased to my own canonical URL.
`,
    });

    const result = await buildPortal(portalDir, outDir);
    const loopIssues = result.issues.filter((i) => i.code === 'REDIRECT_LOOP');
    expect(loopIssues).toHaveLength(1);
    expect(loopIssues[0].message).toContain('/posts/self-loop/');

    // Also check with missing leading/trailing slash matching doc.url
    const { portalDir: p2, outDir: o2 } = await makeTempPortal({
      'content/posts/self-loop.md': `---
title: Self Alias No Slash
aliases:
  - posts/self-loop
---
Body.
`,
    });
    const r2 = await buildPortal(p2, o2);
    expect(r2.issues.some((i) => i.code === 'REDIRECT_LOOP')).toBe(true);
  });

  it('checks whether an alias shadowing another live document URL is caught as an error', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/live-a.md': `---
title: Live Post A
publishedAt: 2026-08-01
---
I am live at /posts/live-a/.
`,
      'content/posts/live-b.md': `---
title: Live Post B
publishedAt: 2026-08-02
aliases:
  - /posts/live-a/
---
I accidentally stole /posts/live-a/ as an alias.
`,
    });

    const result = await buildPortal(portalDir, outDir);
    // Expected good UX: redirecting a live published URL to another URL should be flagged as an error
    expect(result.issues.filter((i) => i.level === 'error').length).toBeGreaterThan(0);
  });
});

describe('Wave 4 Front 3 — 6. Future-dated publishedAt (e.g. 2099-01-01)', () => {
  it('documents current behavior: publishes future-dated documents immediately without scheduling', async () => {
    const { portalDir, outDir } = await makeTempPortal({
      'content/posts/present.md': `---
title: Present Post
publishedAt: 2026-08-10
---
Published today.
`,
      'content/posts/future.md': `---
title: Future Dispatch From 2099
publishedAt: 2099-01-01
---
Written for the year 2099.
`,
    });

    const result = await buildPortal(portalDir, outDir);
    expect(result.issues.filter((i) => i.level === 'error')).toHaveLength(0);

    // Didxa does NOT filter future dates as scheduled; it publishes them immediately
    expect(result.publishedUrls).toContain('/posts/future/');
    expect(result.documents[0].url).toBe('/posts/future/');
    expect(result.documents[0].frontmatter.publishedAt).toBe('2099-01-01');

    const futureHtml = await fs.readFile(path.join(outDir, 'posts', 'future', 'index.html'), 'utf8');
    expect(futureHtml).toContain('Future Dispatch From 2099');
    expect(futureHtml).toContain('<time datetime="2099-01-01">2099-01-01</time>');

    const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
    expect(sitemapXml).toContain('https://ux-test.example.org/posts/future/');

    // Side effect: Atom feed top-level <updated> becomes 2099-01-01T00:00:00.000Z
    const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
    expect(atomXml).toContain('<updated>2099-01-01T00:00:00.000Z</updated>');

    const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
    expect(jsonFeed.items[0].date_published).toBe('2099-01-01T00:00:00.000Z');
  });
});
