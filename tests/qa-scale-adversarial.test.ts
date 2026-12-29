import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildAllPortals,
  buildPortal,
  checkInternalLinks,
  loadPortalConfig,
  loadRedirects,
  loadUrlLedger,
  renderMarkdownFile,
} from '../src/index.js';

async function withTempDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function writeFileEnsured(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

function makePortalYaml(id: string, baseUrl = `https://${id}.example.org`): string {
  return [
    `id: ${id}`,
    `title: Portal ${id}`,
    `tagline: Adversarial QA portal for ${id}`,
    `description: Testing scale and boundaries for ${id}.`,
    `baseUrl: ${baseUrl}`,
    `language: en`,
  ].join('\n') + '\n';
}

describe('QA Wave 2 Front B — 1. Scale & Performance', () => {
  it('builds 200 Markdown documents across 4 portals (50 each) in <10s with 0 errors, capped feeds, and complete sitemaps', async () => {
    await withTempDir('didxa-scale-200-', async (tmp) => {
      const contentRoot = path.join(tmp, 'site');
      const outRoot = path.join(tmp, 'dist');
      const portalIds = ['alpha', 'beta', 'gamma', 'delta'];

      for (const portalId of portalIds) {
        const portalDir = path.join(contentRoot, 'portals', portalId);
        await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml(portalId));

        // 15 essays + 15 posts + 10 releases + 10 rooms = 50 docs per portal (200 total)
        for (let i = 1; i <= 15; i++) {
          const day = String(i).padStart(2, '0');
          await writeFileEnsured(
            path.join(portalDir, 'content', 'essays', `essay-${day}.md`),
            `---
title: "Essay ${i} (${portalId})"
kind: essay
slug: essay-${day}
publishedAt: 2026-01-${day}
summary: "Summary for essay ${i}."
tags: [scale, essay]
---

# Essay ${i}

Paragraph with **bold**, *italic*, and a [home link](/).

## Section One

| Key | Value |
| --- | --- |
| Portal | ${portalId} |
| Index | ${i} |
`
          );
        }

        for (let i = 1; i <= 15; i++) {
          const day = String(i).padStart(2, '0');
          await writeFileEnsured(
            path.join(portalDir, 'content', 'posts', `post-${day}.md`),
            `---
title: "Post ${i} (${portalId})"
kind: post
slug: post-${day}
publishedAt: 2026-02-${day}
tags: [scale, post]
---

Quick dispatch #${i} on ${portalId}. See [essays](/essays/).
`
          );
        }

        for (let i = 1; i <= 10; i++) {
          const day = String(i).padStart(2, '0');
          await writeFileEnsured(
            path.join(portalDir, 'content', 'releases', `rel-${day}.md`),
            `---
title: "Tool v1.0.${i}"
kind: release
project: tool-${portalId}
version: "1.0.${i}"
publishedAt: 2026-03-${day}
---

## Changelog

- Fixed item ${i}
`
          );
        }

        for (let i = 1; i <= 10; i++) {
          const day = String(i).padStart(2, '0');
          await writeFileEnsured(
            path.join(portalDir, 'content', 'rooms', `room-${day}.md`),
            `---
title: "Room ${i}"
kind: room
slug: room-${day}
publishedAt: 2026-04-${day}
---

<div class="room-stage">Interactive room ${i}</div>
`
          );
        }
      }

      const start = performance.now();
      const results = await buildAllPortals({ contentRoot, outRoot });
      const elapsedMs = performance.now() - start;

      expect(results).toHaveLength(4);
      expect(elapsedMs).toBeLessThan(10_000);

      for (const result of results) {
        const errors = result.issues.filter((i) => i.level === 'error');
        expect(errors).toEqual([]);
        expect(result.documents).toHaveLength(50);

        const atomXml = await fs.readFile(path.join(result.outDir, 'feed.xml'), 'utf8');
        const atomEntries = atomXml.match(/<entry>/g) ?? [];
        expect(atomEntries.length).toBe(50);

        const jsonFeed = JSON.parse(
          await fs.readFile(path.join(result.outDir, 'feed.json'), 'utf8')
        );
        expect(jsonFeed.items).toHaveLength(50);

        const sitemapXml = await fs.readFile(path.join(result.outDir, 'sitemap.xml'), 'utf8');
        const sitemapLocs = sitemapXml.match(/<loc>/g) ?? [];
        // 50 docs + / + /essays/ + /posts/ + /releases/ + /rooms/ = 55 published pages
        expect(sitemapLocs.length).toBe(55);
      }
    });
  }, 15_000);

  it('caps Atom feed.xml and JSON feed.json at 50 items when a portal has >50 docs while sitemap.xml includes all pages', async () => {
    await withTempDir('didxa-feed-cap-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('captest'));

      for (let i = 1; i <= 65; i++) {
        const padded = String(i).padStart(3, '0');
        const month = i <= 31 ? '01' : i <= 59 ? '02' : '03';
        const day = String(i <= 31 ? i : i <= 59 ? i - 31 : i - 59).padStart(2, '0');
        await writeFileEnsured(
          path.join(portalDir, 'content', 'posts', `note-${padded}.md`),
          `---
title: "Note ${padded}"
kind: post
slug: note-${padded}
publishedAt: 2026-${month}-${day}
---

Body for note ${padded}.
`
        );
      }

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(result.documents).toHaveLength(65);

      const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
      expect((atomXml.match(/<entry>/g) ?? []).length).toBe(50);

      const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
      expect(jsonFeed.items).toHaveLength(50);
      // Newest item should be first
      expect(jsonFeed.items[0].title).toBe('Note 065');

      const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
      const sitemapLocs = sitemapXml.match(/<loc>/g) ?? [];
      // 65 posts + / + /essays/ + /posts/ + /releases/ = 69
      expect(sitemapLocs.length).toBe(69);
    });
  });
});

describe('QA Wave 2 Front B — 2. Empty Portal (0 docs)', () => {
  it('builds cleanly with an empty content/ directory (home page, empty feeds, 0 errors)', async () => {
    await withTempDir('didxa-empty-content-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('empty-dir'));
      await fs.mkdir(path.join(portalDir, 'content'), { recursive: true });

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues).toEqual([]);
      expect(result.documents).toHaveLength(0);

      const homeHtml = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
      expect(homeHtml).toContain('Portal empty-dir');

      const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
      expect(atomXml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
      expect(atomXml).not.toContain('<entry>');
      expect(atomXml).toMatch(/<updated>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z<\/updated>/);

      const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
      expect(jsonFeed.items).toEqual([]);

      const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
      expect(sitemapXml).toContain('<loc>https://empty-dir.example.org/</loc>');
    });
  });

  it('builds cleanly when content/ directory is completely missing', async () => {
    await withTempDir('didxa-missing-content-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('no-content'));

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues).toEqual([]);
      expect(result.documents).toHaveLength(0);

      const homeHtml = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
      expect(homeHtml).toContain('Portal no-content');

      const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
      expect(jsonFeed.items).toEqual([]);
    });
  });
});

describe('QA Wave 2 Front B — 3. Markdown & Frontmatter Adversarial Inputs', () => {
  it('handles Windows CRLF (\\r\\n) line endings in frontmatter and body', async () => {
    const crlfDoc = [
      '---',
      'title: Windows CRLF Essay',
      'kind: essay',
      'slug: windows-crlf-essay',
      'publishedAt: 2026-05-10',
      'tags:',
      '  - windows',
      '  - crlf',
      '---',
      '',
      '## First Heading',
      '',
      'Line one with CRLF.',
      '',
      '- item A',
      '- item B',
      '',
    ].join('\r\n');

    const parsed = await renderMarkdownFile(crlfDoc, '/tmp/content/essays/crlf.md');
    expect(parsed.frontmatter.title).toBe('Windows CRLF Essay');
    expect(parsed.frontmatter.slug).toBe('windows-crlf-essay');
    expect(parsed.frontmatter.publishedAt).toBe('2026-05-10');
    expect(parsed.frontmatter.tags).toEqual(['windows', 'crlf']);
    expect(parsed.html).toContain('<h2 id="first-heading">First Heading</h2>');
    expect(parsed.html).not.toContain('\r');
  });

  it('parses UTF-8 BOM (\\uFEFF) prefixed frontmatter without choking', async () => {
    // BUG PROBE: gray-matter checks raw string startsWith('---'); a leading UTF-8 BOM
    // causes frontmatter to be ignored and throws "Missing required frontmatter title".
    const bomDoc =
      '\uFEFF---\ntitle: BOM Prefixed Essay\nkind: essay\nslug: bom-prefixed-essay\n---\n\nHello with UTF-8 BOM.\n';

    const parsed = await renderMarkdownFile(bomDoc, '/tmp/content/essays/bom.md');
    expect(parsed.frontmatter.title).toBe('BOM Prefixed Essay');
    expect(parsed.frontmatter.slug).toBe('bom-prefixed-essay');
    expect(parsed.html).toContain('Hello with UTF-8 BOM.');
  });

  it('keeps Atom and JSON feed dates valid ISO when publishedAt is "not-a-real-date"', async () => {
    await withTempDir('didxa-bad-date-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('baddate'));
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'bad-date.md'),
        `---
title: Bad Date Essay
kind: essay
slug: bad-date
publishedAt: "not-a-real-date"
---

Body text.
`
      );

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

      const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
      const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
      const updatedMatches = [...atomXml.matchAll(/<updated>([^<]+)<\/updated>/g)].map((m) => m[1]);
      expect(updatedMatches.length).toBeGreaterThanOrEqual(2);
      for (const dt of updatedMatches) {
        expect(dt).toMatch(isoRegex);
      }

      const jsonFeed = JSON.parse(await fs.readFile(path.join(outDir, 'feed.json'), 'utf8'));
      expect(jsonFeed.items).toHaveLength(1);
      expect(jsonFeed.items[0].date_published).toMatch(isoRegex);
    });
  });

  it('handles draft: "false" (string) as published vs draft: true as excluded', async () => {
    await withTempDir('didxa-draft-types-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('drafts'));
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'string-false.md'),
        `---
title: String False Draft
kind: essay
slug: string-false
draft: "false"
---

Published because draft is string "false".
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'real-draft.md'),
        `---
title: Real Boolean Draft
kind: essay
slug: real-draft
draft: true
---

Hidden draft.
`
      );

      const result = await buildPortal(portalDir, outDir, { includeDrafts: false });
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(result.documents.map((d) => d.frontmatter.slug)).toEqual(['string-false']);

      const withDrafts = await buildPortal(portalDir, outDir, { includeDrafts: true });
      expect(withDrafts.documents.map((d) => d.frontmatter.slug).sort()).toEqual([
        'real-draft',
        'string-false',
      ]);
    });
  });

  it('strips multiple trailing slashes from baseUrl across canonical, og:url, feed.xml, feed.json, and sitemap.xml', async () => {
    await withTempDir('didxa-trailing-slash-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(
        path.join(portalDir, 'portal.yaml'),
        makePortalYaml('slashes', 'https://example.org///')
      );
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'clean-url.md'),
        `---
title: Clean URL Test
kind: essay
slug: clean-url
publishedAt: 2026-06-01
---

Checking canonical URLs.
`
      );

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

      const essayHtml = await fs.readFile(
        path.join(outDir, 'essays', 'clean-url', 'index.html'),
        'utf8'
      );
      expect(essayHtml).toContain('<link rel="canonical" href="https://example.org/essays/clean-url/">');
      expect(essayHtml).toContain('<meta property="og:url" content="https://example.org/essays/clean-url/">');
      expect(essayHtml).not.toContain('https://example.org//');

      const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
      expect(atomXml).toContain('https://example.org/essays/clean-url/');
      expect(atomXml).not.toContain('https://example.org//');

      const jsonFeedRaw = await fs.readFile(path.join(outDir, 'feed.json'), 'utf8');
      expect(jsonFeedRaw).not.toContain('https://example.org//');
      const jsonFeed = JSON.parse(jsonFeedRaw);
      expect(jsonFeed.home_page_url).toBe('https://example.org/');
      expect(jsonFeed.feed_url).toBe('https://example.org/feed.json');
      expect(jsonFeed.items[0].url).toBe('https://example.org/essays/clean-url/');

      const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
      expect(sitemapXml).toContain('<loc>https://example.org/essays/clean-url/</loc>');
      expect(sitemapXml).not.toContain('https://example.org//');
    });
  });
});

describe('QA Wave 2 Front B — 4. Malformed Config / Ledger / Redirects Error Handling', () => {
  it('throws a clear error when portal.yaml is missing baseUrl', async () => {
    await withTempDir('didxa-no-baseurl-', async (tmp) => {
      await writeFileEnsured(
        path.join(tmp, 'portal.yaml'),
        'id: broken\ntitle: Missing Base URL\n'
      );
      await expect(loadPortalConfig(tmp)).rejects.toThrow(/baseUrl/);
    });
  });

  it('handles empty redirects.yaml and custom 302/308 redirect statuses cleanly', async () => {
    await withTempDir('didxa-redirects-valid-', async (tmp) => {
      const emptyPath = path.join(tmp, 'empty-redirects.yaml');
      await writeFileEnsured(emptyPath, '');
      expect(await loadRedirects(emptyPath)).toEqual([]);

      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('redir'));
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'target.md'),
        `---
title: Target Essay
kind: essay
slug: target
---

Target body.
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'redirects.yaml'),
        `redirects:
  - from: /temp-old
    to: /essays/target/
    status: 302
  - from: /perm-old/
    to: /essays/target/
    status: 308
`
      );

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
      const cfRedirects = await fs.readFile(path.join(outDir, '_redirects'), 'utf8');
      expect(cfRedirects).toContain('/temp-old/ /essays/target/ 302');
      expect(cfRedirects).toContain('/perm-old/ /essays/target/ 308');
    });
  });

  it('rejects malformed redirects.yaml entries missing "from" or "to" instead of silently coercing to "/undefined/"', async () => {
    // BUG PROBE: loadRedirects() does `normalizeUrlPath(String(entry.from))` and `String(entry.to).trim()`,
    // silently turning missing fields into "/undefined/" instead of throwing a clear validation error.
    await withTempDir('didxa-redirects-bad-', async (tmp) => {
      const missingFromPath = path.join(tmp, 'missing-from.yaml');
      await writeFileEnsured(missingFromPath, '- to: /essays/target/\n');
      await expect(loadRedirects(missingFromPath)).rejects.toThrow(/from|invalid|redirect/i);

      const missingToPath = path.join(tmp, 'missing-to.yaml');
      await writeFileEnsured(missingToPath, '- from: /old-path/\n');
      await expect(loadRedirects(missingToPath)).rejects.toThrow(/to|invalid|redirect/i);
    });
  });

  it('throws a clear error on corrupted url-ledger.json (invalid JSON) instead of silently ignoring dropped URLs', async () => {
    await withTempDir('didxa-bad-ledger-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('corrupt'));
      await writeFileEnsured(path.join(portalDir, 'url-ledger.json'), '{not valid json!!!');

      await expect(loadUrlLedger(path.join(portalDir, 'url-ledger.json'))).rejects.toThrow();
      await expect(buildPortal(portalDir, outDir)).rejects.toThrow();
    });
  });

  it('throws a clear validation error when url-ledger.json is valid JSON but missing the "urls" array', async () => {
    // BUG PROBE: loadUrlLedger() casts JSON.parse() directly to UrlLedger without checking Array.isArray(urls),
    // causing an obscure TypeError ("previousLedger.urls is not iterable") later in validateUrlPersistence.
    await withTempDir('didxa-malformed-ledger-', async (tmp) => {
      const ledgerPath = path.join(tmp, 'url-ledger.json');
      await writeFileEnsured(ledgerPath, JSON.stringify({ portalId: 'broken' }));
      await expect(loadUrlLedger(ledgerPath)).rejects.toThrow(/urls|ledger|invalid/i);
    });
  });
});

describe('QA Wave 2 Front B — 5. Relative Links & Image Src Checking', () => {
  it('copies valid co-located page-bundle image ./diagram.svg to output directory with 0 errors', async () => {
    await withTempDir('didxa-colocated-img-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('media'));
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'with-diagram', 'index.md'),
        `---
title: Essay With Diagram
kind: essay
---

Here is a co-located diagram:

![Architecture diagram](./diagram.svg)
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'with-diagram', 'diagram.svg'),
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'
      );

      const result = await buildPortal(portalDir, outDir);
      expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);

      const copiedSvg = await fs.readFile(
        path.join(outDir, 'essays', 'with-diagram', 'diagram.svg'),
        'utf8'
      );
      expect(copiedSvg).toContain('<svg');
    });
  });

  it('flags broken relative links (./missing/ and ../nonexistent/) in essay content', async () => {
    // BUG PROBE: checkInternalLinks() in src/router/urls.ts:223 has `if (!cleanPath.startsWith('/')) continue;`
    // which silently skips all relative links (./..., ../..., bare paths).
    await withTempDir('didxa-broken-rel-link-', async (tmp) => {
      const portalDir = path.join(tmp, 'portal');
      const outDir = path.join(tmp, 'dist');
      await writeFileEnsured(path.join(portalDir, 'portal.yaml'), makePortalYaml('rellinks'));
      await writeFileEnsured(
        path.join(portalDir, 'content', 'essays', 'broken-rel.md'),
        `---
title: Broken Relative Link Essay
kind: essay
slug: broken-rel
---

See [missing sibling](./does-not-exist/) and [missing parent](../ghost-essay/).
`
      );

      const result = await buildPortal(portalDir, outDir);
      const brokenLinks = result.issues.filter((i) => i.code === 'BROKEN_INTERNAL_LINK');
      expect(brokenLinks.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('flags broken local image src attributes (both /assets/missing.svg and ./missing.svg)', async () => {
    // BUG PROBE: checkInternalLinks() in src/router/urls.ts:205 only scans `href="..."`
    // and never checks `src="..."` on <img>, <audio>, <video>, or <script> tags.
    const issues = checkInternalLinks(
      [
        {
          url: '/essays/img-test/',
          html: '<p><img src="/assets/missing.svg" alt="x"><img src="./missing-local.png" alt="y"></p>',
        },
      ],
      new Set(['/', '/essays/img-test/']),
      []
    );
    expect(issues.length).toBeGreaterThanOrEqual(2);
  });
});
