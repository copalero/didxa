import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildPortal,
  checkInternalLinks,
  renderMarkdownFile,
  type RedirectRule,
} from '../src/index.js';

const tempRoots: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

async function writeFileEnsuringDir(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

async function walkRelativeFiles(rootDir: string): Promise<string[]> {
  const results: string[] = [];
  async function walk(currentDir: string): Promise<void> {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        results.push(path.relative(rootDir, fullPath).split(path.sep).join('/'));
      }
    }
  }
  await walk(rootDir);
  return results.sort();
}

afterAll(async () => {
  await Promise.all(
    tempRoots.map((dir) => fs.rm(dir, { recursive: true, force: true }).catch(() => {}))
  );
});

describe('Wave 3 Front 1: Concurrency, Massive Scale & ReDoS Stress QA', () => {
  describe('1. Parallel Build Concurrency & Determinism', () => {
    it(
      'builds 6 portals concurrently (including Vite islands) with byte-for-byte determinism across runs',
      async () => {
        const workspace = await makeTempDir('didxa-qa-w3-concurrency-');
        const portalsRoot = path.join(workspace, 'portals');
        const outRootA = path.join(workspace, 'out-run-a');
        const outRootB = path.join(workspace, 'out-run-b');

        const portalSpecs = [
          { id: 'alpha', hasIsland: true, colorScheme: 'light' },
          { id: 'beta', hasIsland: true, colorScheme: 'dark' },
          { id: 'gamma', hasIsland: true, colorScheme: 'auto' },
          { id: 'delta', hasIsland: false, colorScheme: 'light' },
          { id: 'epsilon', hasIsland: false, colorScheme: 'dark' },
          { id: 'zeta', hasIsland: false, colorScheme: 'auto' },
        ] as const;

        // Scaffold 6 distinct temporary portals
        await Promise.all(
          portalSpecs.map(async (spec, idx) => {
            const portalDir = path.join(portalsRoot, spec.id);
            await writeFileEnsuringDir(
              path.join(portalDir, 'portal.yaml'),
              [
                `id: ${spec.id}`,
                `title: Portal ${spec.id.toUpperCase()}`,
                `tagline: Deterministic build portal #${idx + 1}`,
                `description: Concurrent stress fixture for ${spec.id}`,
                `baseUrl: https://${spec.id}.example.org`,
                `language: en`,
                `colorScheme: ${spec.colorScheme}`,
              ].join('\n') + '\n'
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'theme', 'theme.css'),
              `:root {\n  --accent: #${(idx + 1).toString().repeat(3)};\n  --portal-index: ${idx};\n}\n`
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'static', 'robots.txt'),
              `User-agent: *\nAllow: /\n# ${spec.id}\n`
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'redirects.yaml'),
              [
                `- from: /old-${spec.id}-essay/`,
                `  to: /essays/intro-${spec.id}/`,
                `  status: 301`,
                `- from: /legacy/${spec.id}/`,
                `  to: /posts/note-${spec.id}/`,
                `  status: 302`,
              ].join('\n') + '\n'
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'content', 'essays', `intro-${spec.id}.md`),
              `---
title: Introduction to ${spec.id}
kind: essay
slug: intro-${spec.id}
publishedAt: 2026-01-${String(idx + 10).padStart(2, '0')}
updatedAt: 2026-02-${String(idx + 10).padStart(2, '0')}
summary: Essay summary for ${spec.id}
aliases:
  - /alias-${spec.id}/
---

## Overview

Welcome to **${spec.id}**. Read the [companion note](/posts/note-${spec.id}/) and [release](/releases/${spec.id}-cli/v1.0.0/).

## Repeated Heading

Paragraph one in ${spec.id}.

## Repeated Heading

Paragraph two in ${spec.id}.
`
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'content', 'posts', `note-${spec.id}.md`),
              `---
title: Field Note ${spec.id}
kind: post
slug: note-${spec.id}
publishedAt: 2026-03-${String(idx + 10).padStart(2, '0')}
summary: Note summary for ${spec.id}
---

Back to [intro](/essays/intro-${spec.id}/) or [old link](/old-${spec.id}-essay/).
`
            );

            await writeFileEnsuringDir(
              path.join(portalDir, 'content', 'releases', `rel-${spec.id}.md`),
              `---
title: ${spec.id} CLI v1.0.0
kind: release
slug: ${spec.id}-cli-v1
project: ${spec.id}-cli
version: v1.0.0
publishedAt: 2026-04-${String(idx + 10).padStart(2, '0')}
summary: Initial release for ${spec.id}
---

Changelog for ${spec.id} v1.0.0.
`
            );

            if (spec.hasIsland) {
              await writeFileEnsuringDir(
                path.join(portalDir, 'islands', `room-${spec.id}`, 'style.css'),
                `.island-${spec.id} { display: grid; gap: ${idx + 4}px; }\n`
              );

              await writeFileEnsuringDir(
                path.join(portalDir, 'islands', `room-${spec.id}`, 'main.ts'),
                `import './style.css';
export function mountRoom(root: HTMLElement): string {
  const label = 'room-${spec.id}-${idx}';
  root.dataset.room = label;
  return label;
}
`
              );

              await writeFileEnsuringDir(
                path.join(portalDir, 'content', 'rooms', `sanctuary-${spec.id}.md`),
                `---
title: Sanctuary ${spec.id}
kind: room
slug: sanctuary-${spec.id}
publishedAt: 2026-05-${String(idx + 10).padStart(2, '0')}
island: islands/room-${spec.id}/main.ts
summary: Interactive room for ${spec.id}
---

<div class="island-${spec.id}" data-mount="sanctuary"></div>
`
              );
            }
          })
        );

        // Run 1: all 6 portals concurrently via Promise.all
        const run1Results = await Promise.all(
          portalSpecs.map((spec) =>
            buildPortal(path.join(portalsRoot, spec.id), path.join(outRootA, spec.id))
          )
        );

        // Run 2: all 6 portals concurrently into a second output root
        const run2Results = await Promise.all(
          portalSpecs.map((spec) =>
            buildPortal(path.join(portalsRoot, spec.id), path.join(outRootB, spec.id))
          )
        );

        for (let i = 0; i < portalSpecs.length; i++) {
          const spec = portalSpecs[i];
          const res1 = run1Results[i];
          const res2 = run2Results[i];

          expect(res1.issues, `Run 1 issues for ${spec.id}`).toEqual([]);
          expect(res2.issues, `Run 2 issues for ${spec.id}`).toEqual([]);
          expect(res1.portal.id).toBe(spec.id);
          expect(res2.portal.id).toBe(spec.id);

          const dirA = path.join(outRootA, spec.id);
          const dirB = path.join(outRootB, spec.id);

          const filesA = await walkRelativeFiles(dirA);
          const filesB = await walkRelativeFiles(dirB);
          expect(filesA, `File inventory mismatch for ${spec.id}`).toEqual(filesB);

          // Ensure island outputs actually exist for island-enabled portals
          if (spec.hasIsland) {
            expect(
              filesA.some((f) =>
                new RegExp(`^assets/islands/sanctuary-${spec.id}/index-[A-Za-z0-9_-]+\\.js$`).test(f)
              )
            ).toBe(true);
            expect(
              filesA.some(
                (f) => f.startsWith(`assets/islands/sanctuary-${spec.id}/`) && f.endsWith('.css')
              )
            ).toBe(true);
          }

          // Byte-for-byte determinism across HTML, CSS, sitemap, _redirects, feeds, and island bundles
          for (const relFile of filesA) {
            const bufA = await fs.readFile(path.join(dirA, relFile));
            const bufB = await fs.readFile(path.join(dirB, relFile));
            expect(
              Buffer.compare(bufA, bufB),
              `Non-deterministic output detected in ${spec.id}/${relFile}`
            ).toBe(0);
          }
        }
      },
      30_000
    );
  });

  describe('2. 500-Document Scale + 200-Entry Redirect Graph', () => {
    it(
      'builds a 500-document portal with nested page bundles and 200-entry multi-hop redirects in <15s with 0 errors',
      async () => {
        const workspace = await makeTempDir('didxa-qa-w3-scale-');
        const portalDir = path.join(workspace, 'mega-portal');
        const outDir = path.join(workspace, 'out');

        await writeFileEnsuringDir(
          path.join(portalDir, 'portal.yaml'),
          [
            'id: mega-portal',
            'title: Mega Scale Portal',
            'tagline: 500-document stress test',
            'description: Scale benchmark portal with 500 docs and 200 redirects',
            'baseUrl: https://mega.example.org',
            'language: en',
            'colorScheme: auto',
          ].join('\n') + '\n'
        );

        await writeFileEnsuringDir(
          path.join(portalDir, 'theme', 'theme.css'),
          ':root { --accent: #0f766e; }\n'
        );

        const writeTasks: Array<Promise<void>> = [];
        const expectedDocUrls: string[] = [];

        const makeDate = (index: number): string => {
          const base = Date.UTC(2024, 0, 1) + index * 86_400_000;
          return new Date(base).toISOString().slice(0, 10);
        };

        // 125 essays: 50 nested page bundles with co-located assets + 75 flat files
        for (let i = 0; i < 125; i++) {
          const slug = `essay-${String(i).padStart(3, '0')}`;
          const date = makeDate(i);
          expectedDocUrls.push(`/essays/${slug}/`);

          if (i < 50) {
            const bundleDir = path.join(portalDir, 'content', 'essays', slug);
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(bundleDir, 'diagram.svg'),
                `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>\n`
              )
            );
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(bundleDir, 'media', 'notes.txt'),
                `Co-located nested asset for ${slug}\n`
              )
            );
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(bundleDir, 'index.md'),
                `---
title: Bundle Essay ${i}
kind: essay
slug: ${slug}
publishedAt: ${date}
summary: Nested bundle essay #${i}
tags:
  - scale
  - bundle
---

## Section One

This essay references its co-located ![diagram](./diagram.svg) and [notes](./media/notes.txt).
Cross-link to [post 0](/posts/post-000/) and [legacy hop](/legacy/chain-${i % 30}/hop-1/).
`
              )
            );
          } else {
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(portalDir, 'content', 'essays', `${slug}.md`),
                `---
title: Flat Essay ${i}
kind: essay
slug: ${slug}
publishedAt: ${date}
summary: Flat essay #${i}
---

## Thesis

Flat essay #${i} linking to [previous essay](/essays/essay-${String(i - 1).padStart(3, '0')}/).
`
              )
            );
          }
        }

        // 150 posts
        for (let i = 0; i < 150; i++) {
          const slug = `post-${String(i).padStart(3, '0')}`;
          const date = makeDate(125 + i);
          expectedDocUrls.push(`/posts/${slug}/`);
          writeTasks.push(
            writeFileEnsuringDir(
              path.join(portalDir, 'content', 'posts', `${slug}.md`),
              `---
title: Dispatch Post ${i}
kind: post
slug: ${slug}
publishedAt: ${date}
summary: Post dispatch #${i}
tags:
  - dispatches
---

Quick note #${i}. See [essay ${i % 125}](/essays/essay-${String(i % 125).padStart(3, '0')}/).
`
            )
          );
        }

        // 100 releases
        for (let i = 0; i < 100; i++) {
          const project = `pkg-${i % 10}`;
          const version = `v1.${Math.floor(i / 10)}.${i % 10}`;
          const slug = `${project}-${version.replace(/\./g, '-')}`;
          const date = makeDate(275 + i);
          expectedDocUrls.push(`/releases/${project}/${version}/`);
          writeTasks.push(
            writeFileEnsuringDir(
              path.join(portalDir, 'content', 'releases', `${slug}.md`),
              `---
title: ${project} ${version}
kind: release
slug: ${slug}
project: ${project}
version: ${version}
publishedAt: ${date}
summary: Release ${version} of ${project}
---

### Changes

- Shipped ${project} ${version}.
- Related [post](/posts/post-${String(i % 150).padStart(3, '0')}/).
`
            )
          );
        }

        // 75 rooms (canvas layout, mix of nested bundles and flat files)
        for (let i = 0; i < 75; i++) {
          const slug = `room-${String(i).padStart(3, '0')}`;
          const date = makeDate(375 + i);
          expectedDocUrls.push(`/rooms/${slug}/`);
          if (i < 25) {
            const roomDir = path.join(portalDir, 'content', 'rooms', slug);
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(roomDir, 'ambient.svg'),
                `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>\n`
              )
            );
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(roomDir, 'index.md'),
                `---
title: Interactive Room ${i}
kind: room
slug: ${slug}
publishedAt: ${date}
summary: Immersive canvas room #${i}
---

<section data-room="${slug}"><img src="./ambient.svg" alt="Ambient graphic" /></section>
`
              )
            );
          } else {
            writeTasks.push(
              writeFileEnsuringDir(
                path.join(portalDir, 'content', 'rooms', `${slug}.md`),
                `---
title: Room ${i}
kind: room
slug: ${slug}
publishedAt: ${date}
summary: Canvas room #${i}
---

<section data-room="${slug}"><a href="/rooms/">All rooms</a></section>
`
              )
            );
          }
        }

        // 50 static pages (excluded from feeds, included in sitemap)
        for (let i = 0; i < 50; i++) {
          const slug = `page-${String(i).padStart(3, '0')}`;
          const date = makeDate(450 + i);
          expectedDocUrls.push(`/${slug}/`);
          writeTasks.push(
            writeFileEnsuringDir(
              path.join(portalDir, 'content', 'pages', `${slug}.md`),
              `---
title: Reference Page ${i}
kind: page
slug: ${slug}
publishedAt: ${date}
summary: Static page #${i}
---

Reference page #${i} linking back to [Home](/).
`
            )
          );
        }

        // 200-entry redirects.yaml:
        // - 30 multi-hop chains of depth 4 (120 rules)
        // - 60 direct internal redirects (60 rules)
        // - 20 external redirects (20 rules)
        const redirectLines: string[] = [];
        for (let c = 0; c < 30; c++) {
          const targetEssay = `/essays/essay-${String(c).padStart(3, '0')}/`;
          redirectLines.push(
            `- from: /legacy/chain-${c}/hop-1/`,
            `  to: /legacy/chain-${c}/hop-2/`,
            `  status: 301`,
            `- from: /legacy/chain-${c}/hop-2/`,
            `  to: /legacy/chain-${c}/hop-3/`,
            `  status: 301`,
            `- from: /legacy/chain-${c}/hop-3/`,
            `  to: /legacy/chain-${c}/hop-4/`,
            `  status: 301`,
            `- from: /legacy/chain-${c}/hop-4/`,
            `  to: ${targetEssay}`,
            `  status: 301`
          );
        }
        for (let d = 0; d < 60; d++) {
          redirectLines.push(
            `- from: /old-post-${d}/`,
            `  to: /posts/post-${String(d).padStart(3, '0')}/`,
            `  status: ${d % 2 === 0 ? 301 : 302}`
          );
        }
        for (let e = 0; e < 20; e++) {
          redirectLines.push(
            `- from: /external-${e}/`,
            `  to: https://archive.example.org/item/${e}`,
            `  status: 302`
          );
        }
        writeTasks.push(
          writeFileEnsuringDir(
            path.join(portalDir, 'redirects.yaml'),
            redirectLines.join('\n') + '\n'
          )
        );

        await Promise.all(writeTasks);

        // Execute timed build
        const startMs = performance.now();
        const result = await buildPortal(portalDir, outDir);
        const elapsedMs = performance.now() - startMs;

        expect(result.issues, `Unexpected build issues: ${JSON.stringify(result.issues.slice(0, 5))}`).toEqual([]);
        expect(result.documents).toHaveLength(500);
        expect(result.redirects).toHaveLength(200);
        expect(elapsedMs, `500-document build took ${elapsedMs.toFixed(1)}ms (> 15000ms)`).toBeLessThan(15_000);

        // Verify feeds cap at 50 items
        const atomXml = await fs.readFile(path.join(outDir, 'feed.xml'), 'utf8');
        const atomEntries = atomXml.match(/<entry>/g) ?? [];
        expect(atomEntries).toHaveLength(50);

        const jsonFeedRaw = await fs.readFile(path.join(outDir, 'feed.json'), 'utf8');
        const jsonFeed = JSON.parse(jsonFeedRaw) as { items: Array<{ id: string }> };
        expect(jsonFeed.items).toHaveLength(50);

        // Verify sitemap contains all published URLs (500 docs + home + 4 section listings = 505)
        const sitemapXml = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
        const locMatches = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
        expect(locMatches).toHaveLength(result.publishedUrls.length);
        expect(result.publishedUrls.length).toBe(505);

        const locSet = new Set(locMatches);
        for (const url of result.publishedUrls) {
          expect(locSet.has(`https://mega.example.org${url}`), `Missing sitemap URL: ${url}`).toBe(true);
        }
        for (const docUrl of expectedDocUrls) {
          expect(locSet.has(`https://mega.example.org${docUrl}`), `Missing doc URL in sitemap: ${docUrl}`).toBe(true);
        }

        // Verify _redirects emitted all 200 entries
        const cfRedirects = await fs.readFile(path.join(outDir, '_redirects'), 'utf8');
        const redirectOutputLines = cfRedirects.trim().split('\n');
        expect(redirectOutputLines).toHaveLength(200);

        // Spot-check co-located bundle assets were copied
        const bundleAsset = await fs.readFile(
          path.join(outDir, 'essays', 'essay-000', 'media', 'notes.txt'),
          'utf8'
        );
        expect(bundleAsset).toContain('essay-000');
      },
      30_000
    );
  });

  describe('3. Massive 50,000-Word Single Essay + ReDoS Stress', () => {
    it(
      'renders a ~50,000-word essay with 300 headings, 100 GFM tables, 100 code blocks, and 500 links quickly and accurately',
      async () => {
        const chunks: string[] = [
          '---',
          'title: The Great Concurrency & Linguistics Compendium',
          'kind: essay',
          'slug: great-compendium',
          'publishedAt: 2026-06-01',
          'summary: Massive 50,000-word stress essay',
          '---',
          '',
        ];

        // 22-word sentence repeated cleanly so total word count lands near ~50,000 words
        const sentence22 =
          'Self owned publishing engines preserve durable archival essays across decades while keeping typography clear semantic fast portable lightweight accessible deterministic resilient and pleasant.';

        // 100 iterations ->
        //   - 100 identical "## Repeated Heading"
        //   - 200 varied headings ("### Varied Section i" + "#### Subtopic i — Café & Naïve")
        //   - 100 GFM tables
        //   - 100 fenced code blocks
        //   - 500 links (5 per iteration: internal, relative, redirect, hash, external)
        //   - 19 * 22 = 418 prose words + ~98 words in headings/tables/code/links ≈ 516 words/iter => ~51,600 words total
        for (let i = 1; i <= 100; i++) {
          chunks.push(`## Repeated Heading`, '');
          chunks.push(Array.from({ length: 12 }, () => sentence22).join(' '), '');

          chunks.push(`### Varied Section ${i}`, '');
          chunks.push(Array.from({ length: 7 }, () => sentence22).join(' '), '');

          chunks.push(`#### Subtopic ${i} — Café & Naïve`, '');
          // 5 links per iteration (500 total)
          chunks.push(
            `Links: [Target ${i}](/essays/target-${i}/), [Relative ${i}](./asset-${i}.svg), [Legacy ${i}](/old-${i}/), [Anchor ${i}](#repeated-heading${i === 1 ? '' : `-${i}`}), and [External ${i}](https://example.org/ref/${i}).`,
            ''
          );

          // 1 GFM table per iteration (100 total)
          chunks.push(
            `| Key | Value | Notes |`,
            `| --- | --- | --- |`,
            `| row-${i}-a | alpha-${i} | deterministic entry one |`,
            `| row-${i}-b | beta-${i} | deterministic entry two |`,
            ''
          );

          // 1 fenced code block per iteration (100 total)
          chunks.push(
            '```ts',
            `export const section${i} = { index: ${i}, status: 'ok', words: 'tracked' };`,
            '```',
            ''
          );
        }

        const rawMarkdown = chunks.join('\n');

        const renderStart = performance.now();
        const parsed = await renderMarkdownFile(rawMarkdown, 'content/essays/great-compendium.md');
        const renderMs = performance.now() - renderStart;

        expect(renderMs, `renderMarkdownFile took ${renderMs.toFixed(1)}ms (> 3000ms)`).toBeLessThan(3_000);

        // Verify wordCount & readingTimeMinutes accuracy (~50,000 words)
        expect(parsed.wordCount).toBeGreaterThanOrEqual(48_000);
        expect(parsed.wordCount).toBeLessThanOrEqual(55_000);
        expect(parsed.readingTimeMinutes).toBe(Math.max(1, Math.ceil(parsed.wordCount / 220)));

        // Verify all 300 headings received unique anchor IDs
        const headingIdMatches = [...parsed.html.matchAll(/<h[2-4]\s+id="([^"]+)">/g)].map((m) => m[1]);
        expect(headingIdMatches).toHaveLength(300);
        expect(new Set(headingIdMatches).size).toBe(300);

        // Specifically verify #repeated-heading, #repeated-heading-2, ..., #repeated-heading-100
        expect(headingIdMatches).toContain('repeated-heading');
        for (let i = 2; i <= 100; i++) {
          expect(headingIdMatches).toContain(`repeated-heading-${i}`);
        }

        // Verify 100 tables and 100 code blocks rendered
        expect(parsed.html.match(/<table>/g)?.length).toBe(100);
        expect(parsed.html.match(/<pre><code/g)?.length).toBe(100);

        // Verify checkInternalLinks on this massive HTML completes in <500ms with 0 false positives
        const validPaths = new Set<string>(['/essays/great-compendium/']);
        const redirects: RedirectRule[] = [];
        for (let i = 1; i <= 100; i++) {
          validPaths.add(`/essays/target-${i}/`);
          validPaths.add(`/essays/great-compendium/asset-${i}.svg`);
          redirects.push({ from: `/old-${i}/`, to: `/essays/target-${i}/`, status: 301 });
        }

        const linkCheckStart = performance.now();
        const linkIssues = checkInternalLinks(
          [{ url: '/essays/great-compendium/', html: parsed.html }],
          validPaths,
          redirects
        );
        const linkCheckMs = performance.now() - linkCheckStart;

        expect(linkIssues).toEqual([]);
        expect(linkCheckMs, `checkInternalLinks took ${linkCheckMs.toFixed(1)}ms (> 500ms)`).toBeLessThan(500);
      },
      15_000
    );

    it(
      'resists ReDoS / catastrophic backtracking in heading slugifier, plainText extraction, and checkInternalLinks',
      async () => {
        // Adversarial patterns targeting regexes in pipeline.ts & urls.ts:
        // - Long repeated punctuation/dashes in headings (slugifyHeading)
        // - Huge unclosed angle-bracket / attribute-like runs (plainText & attrRegex)
        // - Thousands of near-matching `href=` / `src=` fragments without closing quotes
        const longPunct = '!@#$%^&*()_+='.repeat(2_000);
        const longDashes = '-'.repeat(10_000);
        const unclosedHrefSpam = 'href="no-closing-quote '.repeat(5_000);
        const unclosedSrcSpam = "src='single-quoted-attr ".repeat(5_000);
        const tagLikeNoise = '<not-a-tag '.repeat(5_000);

        const adversarialMd = `---
title: ReDoS Resilience Test
kind: essay
slug: redos-resilience-test
publishedAt: 2026-06-02
---

## ${longDashes}heading${longPunct}${longDashes}

${unclosedHrefSpam}

${unclosedSrcSpam}

${tagLikeNoise}
`;

        const t0 = performance.now();
        const parsed = await renderMarkdownFile(adversarialMd, 'content/essays/redos-resilience-test.md');
        const mdElapsed = performance.now() - t0;

        expect(mdElapsed, `Adversarial renderMarkdownFile took ${mdElapsed.toFixed(1)}ms`).toBeLessThan(2_000);
        expect(parsed.html).toContain('id="heading"');

        // Direct ReDoS stress on checkInternalLinks with massive near-miss attribute payloads
        const adversarialHtml =
          `<p>${'href="unclosed '.repeat(20_000)}</p>` +
          `<p>${'src="also-unclosed '.repeat(20_000)}</p>` +
          `<a href="/valid/">ok</a>` +
          `<img src="/valid.svg" alt="ok">`;

        const t1 = performance.now();
        const issues = checkInternalLinks(
          [{ url: '/essays/redos/', html: adversarialHtml }],
          new Set(['/valid/', '/valid.svg']),
          []
        );
        const linkElapsed = performance.now() - t1;

        expect(linkElapsed, `Adversarial checkInternalLinks took ${linkElapsed.toFixed(1)}ms`).toBeLessThan(500);
        // Note: `href="unclosed href="unclosed ` pairs up adjacent quotes as a match, so we only assert
        // zero hang / linear-time completion and valid handling (no crash/timeout).
        expect(Array.isArray(issues)).toBe(true);
      },
      15_000
    );
  });
});
