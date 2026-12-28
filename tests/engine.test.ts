import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildAllPortals,
  checkInternalLinks,
  formatCloudflareRedirects,
  renderMarkdownFile,
  resolveCanonicalUrl,
  validateUrlPersistence,
} from '../src/index.js';

describe('Markdown AST pipeline (ADR-002)', () => {
  it('parses frontmatter, GFM, and attaches deterministic heading anchor IDs', async () => {
    const md = `---
title: My Essay
kind: essay
slug: my-essay
publishedAt: 2026-12-28
---

## First Section

Hello **world**.

## First Section

Second heading with same title.
`;
    const parsed = await renderMarkdownFile(md, 'content/essays/my-essay.md');
    expect(parsed.frontmatter.title).toBe('My Essay');
    expect(parsed.frontmatter.layout).toBe('essay');
    expect(parsed.html).toContain('<h2 id="first-section">First Section</h2>');
    expect(parsed.html).toContain('<h2 id="first-section-2">First Section</h2>');
    expect(parsed.wordCount).toBeGreaterThan(5);
  });

  it('rejects release documents missing project or version', async () => {
    const md = `---
title: Bad Release
kind: release
slug: bad-release
---
Missing project and version.
`;
    await expect(renderMarkdownFile(md, 'content/releases/bad.md')).rejects.toThrow(
      /project.*version/i
    );
  });
});

describe('Dateless persistent URLs & redirect ledger (ADR-003)', () => {
  it('resolves dateless canonical URLs per content kind', () => {
    expect(resolveCanonicalUrl({ title: 'A', kind: 'post', slug: 'hello' })).toBe('/posts/hello/');
    expect(resolveCanonicalUrl({ title: 'A', kind: 'essay', slug: 'deep-dive' })).toBe('/essays/deep-dive/');
    expect(
      resolveCanonicalUrl({
        title: 'A',
        kind: 'release',
        slug: 'didxa-v1',
        project: 'didxa',
        version: 'v1.0.0',
      })
    ).toBe('/releases/didxa/v1.0.0/');
    expect(resolveCanonicalUrl({ title: 'A', kind: 'room', slug: 'prayer-room' })).toBe('/rooms/prayer-room/');
  });

  it('fails when a previously published URL disappears without a 301 redirect', () => {
    const ledger = {
      portalId: 'personal',
      updatedAt: '2026-12-28T00:00:00Z',
      urls: ['/essays/old-essay/'],
    };

    const issuesMissingRedirect = validateUrlPersistence(ledger, ['/'], []);
    expect(issuesMissingRedirect).toHaveLength(1);
    expect(issuesMissingRedirect[0].code).toBe('PERSISTENT_URL_DROPPED');

    const redirects = [{ from: '/essays/old-essay/', to: '/essays/new-essay/', status: 301 }];
    const issuesWithRedirect = validateUrlPersistence(ledger, ['/'], redirects);
    expect(issuesWithRedirect).toHaveLength(0);
    expect(formatCloudflareRedirects(redirects)).toBe('/essays/old-essay/ /essays/new-essay/ 301\n');
  });

  it('detects broken internal links', () => {
    const issues = checkInternalLinks(
      [{ url: '/', html: '<a href="/does-not-exist/">Broken</a>' }],
      new Set(['/']),
      []
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('BROKEN_INTERNAL_LINK');
  });
});

describe('Multi-portal end-to-end build (ADR-001..ADR-007)', () => {
  it('builds personal and sister-shroomy portals with isolated themes, feeds, redirects, and canvas island', async () => {
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-test-'));
    try {
      const results = await buildAllPortals({
        contentRoot: path.resolve('examples/content'),
        outRoot: tmpOut,
      });

      expect(results.map((r) => r.portal.id)).toEqual(['personal', 'sister-shroomy']);

      for (const res of results) {
        expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);
      }

      // Personal portal checks
      const personalEssay = await fs.readFile(
        path.join(tmpOut, 'personal/essays/why-self-owned-publishing/index.html'),
        'utf8'
      );
      expect(personalEssay).toContain('<h2 id="cool-uris-endure">Cool URIs Endure</h2>');
      expect(personalEssay).toContain('/assets/theme.css');
      expect(personalEssay).not.toContain('<script'); // Zero JS on prose pages (ADR-001)

      const personalRedirects = await fs.readFile(
        path.join(tmpOut, 'personal/_redirects'),
        'utf8'
      );
      expect(personalRedirects).toContain('/old-about/ /essays/why-self-owned-publishing/ 301');

      const personalFeed = await fs.readFile(path.join(tmpOut, 'personal/feed.xml'), 'utf8');
      expect(personalFeed).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
      expect(personalFeed).toContain('Why Self-Owned Publishing Matters');

      const personalJsonFeed = JSON.parse(
        await fs.readFile(path.join(tmpOut, 'personal/feed.json'), 'utf8')
      );
      expect(personalJsonFeed.version).toBe('https://jsonfeed.org/version/1.1');

      // Sister Shroomy portal + full-bleed canvas island checks
      const prayerRoom = await fs.readFile(
        path.join(tmpOut, 'sister-shroomy/rooms/prayer-room/index.html'),
        'utf8'
      );
      expect(prayerRoom).toContain('class="dx-canvas"');
      expect(prayerRoom).not.toContain('class="dx-header"'); // Zero portal chrome in canvas mode
      expect(prayerRoom).toContain('<script type="module" src="/assets/islands/prayer-room/index.js"></script>');

      const islandBundle = await fs.readFile(
        path.join(tmpOut, 'sister-shroomy/assets/islands/prayer-room/index.js'),
        'utf8'
      );
      expect(islandBundle).toContain('light-candle');
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  });
});
