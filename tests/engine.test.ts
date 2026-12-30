import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildAllPortals,
  buildPortal,
  checkInternalLinks,
  formatCloudflareRedirects,
  loadUrlLedger,
  renderMarkdownFile,
  resolveCanonicalUrl,
  validateUrlPersistence,
  writeUrlLedger,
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
    expect(resolveCanonicalUrl({ title: 'A', kind: 'room', slug: 'exhibition' })).toBe('/rooms/exhibition/');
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
    const issuesWithRedirect = validateUrlPersistence(
      ledger,
      ['/', '/essays/new-essay/'],
      redirects
    );
    expect(issuesWithRedirect).toHaveLength(0);
    expect(formatCloudflareRedirects(redirects)).toBe('/essays/old-essay/ /essays/new-essay/ 301\n');
  });

  it('detects redirect loops and broken internal redirect targets while allowing external redirects', () => {
    const loopIssues = validateUrlPersistence(null, ['/'], [
      { from: '/a/', to: '/b/', status: 301 },
      { from: '/b/', to: '/a/', status: 301 },
    ]);
    expect(loopIssues.some((i) => i.code === 'REDIRECT_LOOP')).toBe(true);

    const brokenTargetIssues = validateUrlPersistence(null, ['/'], [
      { from: '/legacy/', to: '/does-not-exist/', status: 301 },
    ]);
    expect(brokenTargetIssues.some((i) => i.code === 'BROKEN_REDIRECT_TARGET')).toBe(true);

    const externalTargetIssues = validateUrlPersistence(null, ['/'], [
      { from: '/github/', to: 'https://github.com/copalero/didxa', status: 301 },
    ]);
    expect(externalTargetIssues).toHaveLength(0);
  });

  it('keeps url-ledger.json strictly append-only across updates', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-ledger-'));
    try {
      const ledgerPath = path.join(tmpDir, 'url-ledger.json');
      await writeUrlLedger(ledgerPath, 'personal', ['/', '/essays/first/']);
      const first = await loadUrlLedger(ledgerPath);
      await writeUrlLedger(ledgerPath, 'personal', ['/', '/essays/second/'], first);
      const merged = await loadUrlLedger(ledgerPath);
      expect(merged?.urls).toEqual(['/', '/essays/first/', '/essays/second/']);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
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
  it('builds personal and studio portals with isolated themes, 404.html, feeds, redirects, and canvas island', async () => {
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-test-'));
    try {
      const results = await buildAllPortals({
        contentRoot: path.resolve('examples/content'),
        outRoot: tmpOut,
      });

      expect(results.map((r) => r.portal.id)).toEqual(['personal', 'studio']);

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
      expect(personalEssay).toContain('id="dx-theme-toggle"');
      expect(personalEssay).not.toContain('<script type="module"'); // Zero JS bundles on prose pages (ADR-001)

      const personal404 = await fs.readFile(path.join(tmpOut, 'personal/404.html'), 'utf8');
      expect(personal404).toContain('Page Not Found');
      expect(personal404).toContain('/assets/theme.css');

      const personalSitemap = await fs.readFile(path.join(tmpOut, 'personal/sitemap.xml'), 'utf8');
      expect(personalSitemap).not.toContain('404.html');

      const personalRedirects = await fs.readFile(
        path.join(tmpOut, 'personal/_redirects'),
        'utf8'
      );
      expect(personalRedirects).toContain('/old-about/ /essays/why-self-owned-publishing/ 301');

      const personalFeed = await fs.readFile(path.join(tmpOut, 'personal/feed.xml'), 'utf8');
      expect(personalFeed).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
      expect(personalFeed).toContain('Why Self-Owned Publishing Matters');

      const personalRobots = await fs.readFile(path.join(tmpOut, 'personal/robots.txt'), 'utf8');
      expect(personalRobots).toContain('Sitemap: ');

      const personalJsonFeed = JSON.parse(
        await fs.readFile(path.join(tmpOut, 'personal/feed.json'), 'utf8')
      );
      expect(personalJsonFeed.version).toBe('https://jsonfeed.org/version/1.1');

      // Studio Atelier portal + themed 404 + full-bleed canvas island checks
      const studio404 = await fs.readFile(path.join(tmpOut, 'studio/404.html'), 'utf8');
      expect(studio404).toContain('st-sidebar');
      expect(studio404).toContain('Page Not Found');

      const prayerRoom = await fs.readFile(
        path.join(tmpOut, 'studio/rooms/exhibition/index.html'),
        'utf8'
      );
      expect(prayerRoom).toContain('class="dx-canvas"');
      expect(prayerRoom).not.toContain('class="dx-header"'); // Zero portal chrome in canvas mode
      const islandMatch = prayerRoom.match(
        /<script type="module" src="(\/assets\/islands\/exhibition\/index-[A-Za-z0-9_-]+\.js)"><\/script>/
      );
      expect(islandMatch).not.toBeNull();

      const islandBundle = await fs.readFile(
        path.join(tmpOut, 'studio', islandMatch![1].replace(/^\//, '')),
        'utf8'
      );
      expect(islandBundle).toContain('exh-canvas');
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  });

  it('copies co-located page-bundle assets and infers slug from bundle folder name', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-bundle-'));
    try {
      const portalDir = path.join(tmpRoot, 'portal');
      const bundleDir = path.join(portalDir, 'content/essays/visual-essay');
      const outDir = path.join(tmpRoot, 'out');
      await fs.mkdir(bundleDir, { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'portal.yaml'),
        'id: test\ntitle: Test\nbaseUrl: https://test.example.org\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(bundleDir, 'index.md'),
        '---\ntitle: Visual Essay\nkind: essay\n---\n\n![Diagram](./diagram.svg)\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(bundleDir, 'diagram.svg'),
        '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        'utf8'
      );

      const res = await buildPortal(portalDir, outDir);
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(res.documents[0].url).toBe('/essays/visual-essay/');
      const copiedSvg = await fs.readFile(
        path.join(outDir, 'essays/visual-essay/diagram.svg'),
        'utf8'
      );
      expect(copiedSvg).toContain('<svg');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('supports minimalCss on layout: canvas, static index.html directory links, and dynamic island chunks', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-m0-'));
    try {
      const portalDir = path.join(tmpRoot, 'portal');
      const outDir = path.join(tmpRoot, 'out');
      await fs.mkdir(path.join(portalDir, 'content/rooms'), { recursive: true });
      await fs.mkdir(path.join(portalDir, 'islands'), { recursive: true });
      await fs.mkdir(path.join(portalDir, 'static/rooms/sanctuary/prayers'), { recursive: true });
      await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });

      await fs.writeFile(
        path.join(portalDir, 'portal.yaml'),
        'id: sanctuary\ntitle: Sanctuary\nbaseUrl: https://studio.example.org\n',
        'utf8'
      );
      await fs.writeFile(path.join(portalDir, 'theme/theme.css'), 'body { color: #eee; }\n', 'utf8');
      await fs.writeFile(
        path.join(portalDir, 'static/rooms/sanctuary/prayers/index.html'),
        '<!doctype html><html><body><h1>Prayers</h1></body></html>',
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'islands/lazy-3d.ts'),
        'export function boot3D() { return "3d-sphere-ready"; }\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'islands/sanctuary.ts'),
        'export async function upgrade() { const m = await import("./lazy-3d.ts"); return m.boot3D(); }\nconsole.log("tier1-ready", typeof upgrade);\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'content/rooms/sanctuary.md'),
        '---\ntitle: Sanctuary\nkind: room\nslug: sanctuary\nlayout: canvas\nminimalCss: true\nisland: islands/sanctuary.ts\n---\n\n<a href="/rooms/sanctuary/prayers/">Prayers</a>\n',
        'utf8'
      );

      const res = await buildPortal(portalDir, outDir);
      expect(res.issues).toEqual([]);
      expect(res.portalDir).toBe(path.resolve(portalDir));

      const html = await fs.readFile(path.join(outDir, 'rooms/sanctuary/index.html'), 'utf8');
      expect(html).not.toContain('/assets/base.css');
      expect(html).not.toContain('/assets/theme.css');

      const doc = res.documents.find((d) => d.url === '/rooms/sanctuary/');
      expect(doc?.islandScriptUrl).toMatch(/^\/assets\/islands\/sanctuary\/index-[A-Za-z0-9_-]+\.js$/);

      const chunksDir = path.join(outDir, 'assets/islands/sanctuary/chunks');
      const chunks = await fs.readdir(chunksDir);
      expect(chunks.some((c) => c.startsWith('lazy-3d-') && c.endsWith('.js'))).toBe(true);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
