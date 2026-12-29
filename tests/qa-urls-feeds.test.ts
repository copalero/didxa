import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildPortal,
  checkInternalLinks,
  formatCloudflareRedirects,
  generateAtomFeed,
  generateJsonFeed,
  generateSitemap,
  loadRedirects,
  loadUrlLedger,
  normalizeUrlPath,
  validateUrlPersistence,
  type CompiledDocument,
  type PortalConfig,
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

describe('QA Front 2 — Redirect graph edge cases', () => {
  it('allows valid multi-hop redirect chains (A -> B -> C) where C exists', () => {
    const issues = validateUrlPersistence(
      null,
      ['/', '/essays/c/'],
      [
        { from: '/essays/a/', to: '/essays/b/', status: 301 },
        { from: '/essays/b/', to: '/essays/c/', status: 301 },
      ]
    );
    expect(issues).toEqual([]);
  });

  it('allows multi-hop redirect chains terminating at an external https:// URL', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [
        { from: '/hop-1/', to: '/hop-2/', status: 301 },
        { from: '/hop-2/', to: 'https://example.org/destination', status: 302 },
      ]
    );
    expect(issues).toEqual([]);
  });

  it('flags multi-hop redirect chains terminating at a missing internal target', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [
        { from: '/hop-a/', to: '/hop-b/', status: 301 },
        { from: '/hop-b/', to: '/missing-final/', status: 301 },
      ]
    );
    expect(issues.some((i) => i.code === 'BROKEN_REDIRECT_TARGET')).toBe(true);
  });

  it('detects self-loops (A -> A), including trailing-slash variants', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [{ from: '/self', to: '/self/', status: 301 }]
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('REDIRECT_LOOP');
  });

  it('detects 2-node cycles (A -> B -> A)', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [
        { from: '/node-a/', to: '/node-b/', status: 301 },
        { from: '/node-b/', to: '/node-a/', status: 301 },
      ]
    );
    expect(issues.length).toBeGreaterThanOrEqual(2);
    expect(issues.every((i) => i.code === 'REDIRECT_LOOP')).toBe(true);
  });

  it('detects 3-node cycles (A -> B -> C -> A) and tails leading into a cycle', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [
        { from: '/tail/', to: '/a/', status: 301 },
        { from: '/a/', to: '/b/', status: 301 },
        { from: '/b/', to: '/c/', status: 301 },
        { from: '/c/', to: '/a/', status: 301 },
      ]
    );
    expect(issues.length).toBeGreaterThanOrEqual(4);
    expect(issues.every((i) => i.code === 'REDIRECT_LOOP')).toBe(true);
  });

  it('detects duplicate redirect sources including trailing-slash normalization (/old vs /old/)', () => {
    expect(normalizeUrlPath('/old')).toBe('/old/');
    expect(normalizeUrlPath('/old/')).toBe('/old/');
    expect(normalizeUrlPath('old')).toBe('/old/');

    const issues = validateUrlPersistence(
      null,
      ['/', '/target-1/', '/target-2/'],
      [
        { from: '/old', to: '/target-1', status: 301 },
        { from: '/old/', to: '/target-2/', status: 301 },
      ]
    );
    expect(issues.some((i) => i.code === 'DUPLICATE_REDIRECT')).toBe(true);
  });

  it('normalizes trailing slashes when matching redirect targets and ledger URLs', () => {
    const ledger = {
      portalId: 'test',
      updatedAt: '2026-12-28T00:00:00Z',
      urls: ['/legacy-no-slash'],
    };
    const issues = validateUrlPersistence(
      ledger,
      ['/', '/current-no-slash'],
      [{ from: '/legacy-no-slash/', to: '/current-no-slash', status: 301 }]
    );
    expect(issues).toEqual([]);
  });

  it('allows direct external https:// and http:// redirect targets', () => {
    const issues = validateUrlPersistence(
      null,
      ['/'],
      [
        { from: '/docs/', to: 'https://example.org/docs', status: 301 },
        { from: '/legacy-http/', to: 'http://example.org/old', status: 302 },
      ]
    );
    expect(issues).toEqual([]);
  });

  it('combines redirects.yaml with frontmatter aliases in a portal build and detects duplicates across them', async () => {
    await withTempDir('didxa-qa-redirects-', async (tmpDir) => {
      const portalDir = path.join(tmpDir, 'portal');
      const outDir = path.join(tmpDir, 'out');

      await writeFileEnsured(
        path.join(portalDir, 'portal.yaml'),
        'id: redirect-test\ntitle: Redirect Test\nbaseUrl: https://redirects.example.org\n'
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/essays/canonical.md'),
        `---
title: Canonical Essay
kind: essay
slug: canonical
publishedAt: 2026-12-28
aliases:
  - /alias-old
  - /alias-legacy/
---

Canonical essay body.
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'redirects.yaml'),
        `- from: /yaml-hop
  to: /alias-old/
  status: 301
- from: /external-out/
  to: https://example.org/outside
  status: 302
`
      );

      const loaded = await loadRedirects(path.join(portalDir, 'redirects.yaml'));
      expect(loaded).toEqual([
        { from: '/yaml-hop/', to: '/alias-old/', status: 301 },
        { from: '/external-out/', to: 'https://example.org/outside', status: 302 },
      ]);

      const res = await buildPortal(portalDir, outDir);
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(res.redirects).toHaveLength(4);

      const cfRedirects = await fs.readFile(path.join(outDir, '_redirects'), 'utf8');
      expect(cfRedirects).toContain('/yaml-hop/ /alias-old/ 301');
      expect(cfRedirects).toContain('/external-out/ https://example.org/outside 302');
      expect(cfRedirects).toContain('/alias-old/ /essays/canonical/ 301');
      expect(cfRedirects).toContain('/alias-legacy/ /essays/canonical/ 301');
      expect(formatCloudflareRedirects(res.redirects)).toBe(cfRedirects);

      // Now introduce a conflict between redirects.yaml (/alias-old) and frontmatter alias (/alias-old)
      await writeFileEnsured(
        path.join(portalDir, 'redirects.yaml'),
        `- from: /alias-old
  to: /essays/canonical/
  status: 301
`
      );
      const conflictRes = await buildPortal(portalDir, outDir);
      expect(conflictRes.issues.some((i) => i.code === 'DUPLICATE_REDIRECT')).toBe(true);
    });
  });
});

describe('QA Front 2 — Append-only url-ledger.json lifecycle across 3 consecutive builds', () => {
  it('enforces append-only ledger retention and fails with PERSISTENT_URL_DROPPED when redirect is removed', async () => {
    await withTempDir('didxa-qa-ledger-lifecycle-', async (tmpDir) => {
      const portalDir = path.join(tmpDir, 'portal');
      const outDir = path.join(tmpDir, 'out');
      const ledgerPath = path.join(portalDir, 'url-ledger.json');

      await writeFileEnsured(
        path.join(portalDir, 'portal.yaml'),
        'id: ledger-portal\ntitle: Ledger Portal\nbaseUrl: https://ledger.example.org\n'
      );

      // Build 1 (updateLedger: true): publishes /essays/v1/
      const v1Path = path.join(portalDir, 'content/essays/v1.md');
      await writeFileEnsured(
        v1Path,
        `---
title: Essay V1
kind: essay
slug: v1
publishedAt: 2026-12-28
---

First version of the essay.
`
      );

      const build1 = await buildPortal(portalDir, outDir, { updateLedger: true });
      expect(build1.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(build1.publishedUrls).toContain('/essays/v1/');

      const ledger1 = await loadUrlLedger(ledgerPath);
      expect(ledger1).not.toBeNull();
      expect(ledger1?.portalId).toBe('ledger-portal');
      expect(ledger1?.urls).toContain('/essays/v1/');

      // Build 2 (updateLedger: true): replaces /essays/v1/ with /essays/v2/ + 301 redirect in redirects.yaml
      await fs.rm(v1Path);
      await writeFileEnsured(
        path.join(portalDir, 'content/essays/v2.md'),
        `---
title: Essay V2
kind: essay
slug: v2
publishedAt: 2026-12-29
---

Second version of the essay.
`
      );
      const redirectsPath = path.join(portalDir, 'redirects.yaml');
      await writeFileEnsured(
        redirectsPath,
        `- from: /essays/v1/
  to: /essays/v2/
  status: 301
`
      );

      const build2 = await buildPortal(portalDir, outDir, { updateLedger: true });
      expect(build2.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(build2.publishedUrls).not.toContain('/essays/v1/');
      expect(build2.publishedUrls).toContain('/essays/v2/');

      const ledger2 = await loadUrlLedger(ledgerPath);
      expect(ledger2?.urls).toContain('/essays/v1/');
      expect(ledger2?.urls).toContain('/essays/v2/');

      // Build 3: removes the redirect from redirects.yaml -> MUST fail with PERSISTENT_URL_DROPPED
      await writeFileEnsured(redirectsPath, '[]\n');

      const build3 = await buildPortal(portalDir, outDir, { updateLedger: true });
      const droppedErrors = build3.issues.filter((i) => i.code === 'PERSISTENT_URL_DROPPED');
      expect(droppedErrors).toHaveLength(1);
      expect(droppedErrors[0].level).toBe('error');
      expect(droppedErrors[0].message).toContain('/essays/v1/');

      // Ledger must remain intact and still contain /essays/v1/
      const ledger3 = await loadUrlLedger(ledgerPath);
      expect(ledger3?.urls).toContain('/essays/v1/');
      expect(ledger3?.urls).toContain('/essays/v2/');
    });
  });
});

describe('QA Front 2 — Internal link checker edge cases', () => {
  it('accepts #hash anchors, ?query params, external protocols, local anchors, and redirect sources', () => {
    const html = `
      <nav>
        <a href="/essays/target/#section-1">Hash anchor</a>
        <a href="/essays/target?query=1">Query without trailing slash</a>
        <a href="/essays/target/?query=1&amp;ref=home#top">Query and hash</a>
        <a href="mailto:hello@example.org">Email</a>
        <a href="tel:+15551234567">Phone</a>
        <a href="https://example.org/external">External HTTPS</a>
        <a href="http://example.org/external">External HTTP</a>
        <a href="#local-anchor">Local anchor</a>
        <a href="/old-alias/">Redirect source with slash</a>
        <a href="/old-alias#frag">Redirect source without slash + hash</a>
      </nav>
    `;

    const issues = checkInternalLinks(
      [{ url: '/essays/source/', html }],
      new Set(['/', '/essays/source/', '/essays/target/']),
      [{ from: '/old-alias/', to: '/essays/target/', status: 301 }]
    );

    expect(issues).toEqual([]);
  });

  it('detects broken internal links inside nested pages (unit and end-to-end build)', async () => {
    // Unit check with nested page and query/hash on broken target
    const unitIssues = checkInternalLinks(
      [
        {
          url: '/releases/didxa/v1.0.0/',
          html: '<p><a href="/essays/nonexistent/?ref=release#details">Dead link</a></p>',
        },
      ],
      new Set(['/', '/releases/didxa/v1.0.0/']),
      []
    );
    expect(unitIssues).toHaveLength(1);
    expect(unitIssues[0].code).toBe('BROKEN_INTERNAL_LINK');
    expect(unitIssues[0].file).toBe('/releases/didxa/v1.0.0/');

    // End-to-end portal build check with nested pages, valid links, redirect link, and a broken link
    await withTempDir('didxa-qa-links-', async (tmpDir) => {
      const portalDir = path.join(tmpDir, 'portal');
      const outDir = path.join(tmpDir, 'out');

      await writeFileEnsured(
        path.join(portalDir, 'portal.yaml'),
        'id: link-test\ntitle: Link Test\nbaseUrl: https://links.example.org\n'
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/essays/target.md'),
        `---
title: Target Essay
kind: essay
slug: target
publishedAt: 2026-12-28
aliases:
  - /redirected-target/
---

## Section One

Target content.
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/releases/didxa-v1.md'),
        `---
title: Didxa v1.0.0
kind: release
slug: didxa-v1
project: didxa
version: v1.0.0
publishedAt: 2026-12-29
---

Valid links:
- [With hash](/essays/target/#section-one)
- [With query](/essays/target/?query=1)
- [Via redirect](/redirected-target/)
- [Mail](mailto:hi@example.org)
- [Phone](tel:+15550001111)
- [External](https://example.org)
- [Local](#top)

Broken link:
- [Missing](/essays/does-not-exist/#nope)
`
      );

      const res = await buildPortal(portalDir, outDir);
      const broken = res.issues.filter((i) => i.code === 'BROKEN_INTERNAL_LINK');
      expect(broken).toHaveLength(1);
      expect(broken[0].file).toBe('/releases/didxa/v1.0.0/');
      expect(broken[0].message).toContain('/essays/does-not-exist/#nope');
    });
  });
});

describe('QA Front 2 — Feeds & Sitemap correctness', () => {
  it('escapes XML entities (&, <, >, ") in Atom /feed.xml and /sitemap.xml', () => {
    const portal: PortalConfig = {
      id: 'xml-test',
      title: 'Didxa & "Friends" <Portal>',
      tagline: 'Notes <with> & "quotes"',
      description: 'Desc & <more>',
      baseUrl: 'https://example.org',
    };

    const docs: CompiledDocument[] = [
      {
        portalId: 'xml-test',
        sourcePath: 'content/essays/special.md',
        frontmatter: {
          title: 'A & B < C > "D"',
          kind: 'essay',
          slug: 'special',
          summary: 'Summary with & <tag> and "quotes"',
          publishedAt: '2026-12-28',
        },
        url: '/essays/special/?a=1&b=2',
        html: '<p>Body</p>',
        plainText: 'Body',
        wordCount: 1,
        readingTimeMinutes: 1,
      },
      {
        portalId: 'xml-test',
        sourcePath: 'content/pages/about.md',
        frontmatter: {
          title: 'About Page',
          kind: 'page',
          slug: 'about',
        },
        url: '/about/',
        html: '<p>About</p>',
        plainText: 'About',
        wordCount: 1,
        readingTimeMinutes: 1,
      },
    ];

    const atom = generateAtomFeed(portal, docs);
    expect(atom).toContain('<title>Didxa &amp; &quot;Friends&quot; &lt;Portal&gt;</title>');
    expect(atom).toContain('<subtitle>Notes &lt;with&gt; &amp; &quot;quotes&quot;</subtitle>');
    expect(atom).toContain('<title>A &amp; B &lt; C &gt; &quot;D&quot;</title>');
    expect(atom).toContain('<summary>Summary with &amp; &lt;tag&gt; and &quot;quotes&quot;</summary>');
    expect(atom).toContain('https://example.org/essays/special/?a=1&amp;b=2');
    // No raw unescaped ampersands
    expect(atom).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#39;)/);
    // Excludes kind: page
    expect(atom).not.toContain('About Page');

    const jsonFeedRaw = generateJsonFeed(portal, docs);
    const jsonFeed = JSON.parse(jsonFeedRaw);
    expect(jsonFeed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(jsonFeed.title).toBe('Didxa & "Friends" <Portal>');
    expect(Array.isArray(jsonFeed.items)).toBe(true);
    expect(jsonFeed.items).toHaveLength(1);
    expect(jsonFeed.items[0].title).toBe('A & B < C > "D"');
    expect(jsonFeed.items[0].summary).toBe('Summary with & <tag> and "quotes"');

    const sitemap = generateSitemap(portal, [
      '/',
      '/essays/a&b<c>"d"/',
    ]);
    expect(sitemap).toContain('<loc>https://example.org/</loc>');
    expect(sitemap).toContain(
      '<loc>https://example.org/essays/a&amp;b&lt;c&gt;&quot;d&quot;/</loc>'
    );
    expect(sitemap).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#39;)/);
  });

  it('excludes kind: page from feeds and excludes draft: true and 404.html from feeds and sitemap in full build', async () => {
    await withTempDir('didxa-qa-feeds-e2e-', async (tmpDir) => {
      const portalDir = path.join(tmpDir, 'portal');
      const outDir = path.join(tmpDir, 'out');

      await writeFileEnsured(
        path.join(portalDir, 'portal.yaml'),
        `id: feeds-portal
title: 'Feeds & "XML" <Test>'
tagline: 'Tag & <line>'
description: 'Portal description'
baseUrl: https://feeds.example.org
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/essays/published-essay.md'),
        `---
title: 'Published & <Escaped> "Essay"'
kind: essay
slug: published-essay
summary: 'Check & < > " escaping'
publishedAt: 2026-12-28
tags:
  - qa
---

Published body.
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/pages/about.md'),
        `---
title: About Us
kind: page
slug: about
---

Static about page.
`
      );
      await writeFileEnsured(
        path.join(portalDir, 'content/essays/secret-draft.md'),
        `---
title: Secret Draft Essay
kind: essay
slug: secret-draft
draft: true
publishedAt: 2026-12-29
---

Unpublished draft content.
`
      );

      const res = await buildPortal(portalDir, outDir);
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);

      const feedXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
      const feedJsonRaw = await fs.readFile(path.join(outDir, 'feed.json'), 'utf8');
      const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');

      // Atom feed assertions
      expect(feedXml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
      expect(feedXml).toContain('Published &amp; &lt;Escaped&gt; &quot;Essay&quot;');
      expect(feedXml).toContain('Check &amp; &lt; &gt; &quot; escaping');
      expect(feedXml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#39;)/);
      expect(feedXml).not.toContain('About Us');
      expect(feedXml).not.toContain('/about/');
      expect(feedXml).not.toContain('Secret Draft Essay');
      expect(feedXml).not.toContain('secret-draft');
      expect(feedXml).not.toContain('404.html');
      expect(feedXml).not.toContain('Page Not Found');

      // JSON Feed 1.1 assertions
      const feedJson = JSON.parse(feedJsonRaw);
      expect(feedJson.version).toBe('https://jsonfeed.org/version/1.1');
      expect(Array.isArray(feedJson.items)).toBe(true);
      expect(feedJson.items).toHaveLength(1);
      expect(feedJson.items[0].id).toBe('https://feeds.example.org/essays/published-essay/');
      expect(feedJson.items[0].title).toBe('Published & <Escaped> "Essay"');
      expect(feedJson.items[0].tags).toEqual(['qa']);
      expect(feedJsonRaw).not.toContain('About Us');
      expect(feedJsonRaw).not.toContain('Secret Draft Essay');
      expect(feedJsonRaw).not.toContain('404.html');

      // Sitemap assertions: includes published essay and kind: page, excludes draft and 404.html
      expect(sitemapXml).toContain('<loc>https://feeds.example.org/essays/published-essay/</loc>');
      expect(sitemapXml).toContain('<loc>https://feeds.example.org/about/</loc>');
      expect(sitemapXml).not.toContain('secret-draft');
      expect(sitemapXml).not.toContain('404.html');
    });
  });
});
