import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildPortal } from '../src/builder/build.js';

const tmpDirs: string[] = [];

afterEach(async () => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('Structured metadata, JSON-LD, and tag archive pages', () => {
  it('renders verdict, facts, author/reviewer, references, FAQ JSON-LD, and /tags/ archives', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-tags-'));
    tmpDirs.push(root);
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');
    await fs.mkdir(path.join(portalDir, 'content', 'posts'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: reference',
        'title: Reference Portal',
        'tagline: Evidence-backed guides',
        'description: Structured reference',
        'baseUrl: https://reference.example.org',
        'history: false',
      ].join('\n'),
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'tags.yaml'),
      [
        'alpha:',
        '  title: Alpha Compound (Example)',
        '  category: Compounds',
        '  description: Overview of Alpha interactions.',
      ].join('\n'),
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'content', 'posts', 'sample-report.md'),
      `---
title: Alpha and Beta Interaction Report
kind: post
slug: alpha-beta-report
publishedAt: "2026-12-29"
summary: Structured interaction summary for Alpha and Beta.
verdict:
  status: dangerous
  label: Dangerous — Do Not Mix
  summary: Avoid combining Alpha with Beta.
facts:
  - label: Date
    value: "2026-12-29"
  - label: Primary
    value: Alpha
    tags: [alpha]
  - label: Secondary
    value: Beta
    tags: [beta]
author:
  name: Dr. A. Researcher
  credentials: PharmD
  verifiedPseudonym: true
reviewer:
  name: Dr. B. Clinician
  credentials: MD
  reviewedAt: "2026-12-29"
faq:
  - question: Can you mix Alpha and Beta?
    answer: No. Combining Alpha and Beta carries high risk.
references:
  - title: Interaction Pharmacology Study
    authors: Smith J et al.
    source: Journal of Pharmacology
    year: "2024"
    doi: 10.1000/example
---

Detailed report body here.
`,
      'utf8'
    );

    const res = await buildPortal(portalDir, outDir);
    const errors = res.issues.filter((i) => i.level === 'error');
    expect(errors).toEqual([]);

    const postHtml = await fs.readFile(path.join(outDir, 'posts', 'alpha-beta-report', 'index.html'), 'utf8');
    expect(postHtml).toContain('dx-verdict--dangerous');
    expect(postHtml).toContain('Dangerous — Do Not Mix');
    expect(postHtml).toContain('dx-facts');
    expect(postHtml).toContain('href="/tags/alpha/"');
    expect(postHtml).toContain('href="/tags/beta/"');
    expect(postHtml).toContain('Dr. A. Researcher');
    expect(postHtml).toContain('Verified pseudonym');
    expect(postHtml).toContain('Dr. B. Clinician');
    expect(postHtml).toContain('"@type":"FAQPage"');
    expect(postHtml).toContain('Can you mix Alpha and Beta?');
    expect(postHtml).toContain('Interaction Pharmacology Study');

    const tagIndexHtml = await fs.readFile(path.join(outDir, 'tags', 'index.html'), 'utf8');
    expect(tagIndexHtml).toContain('Alpha Compound (Example)');
    expect(tagIndexHtml).toContain('/tags/alpha/');
    expect(tagIndexHtml).toContain('/tags/beta/');

    const alphaTagHtml = await fs.readFile(path.join(outDir, 'tags', 'alpha', 'index.html'), 'utf8');
    expect(alphaTagHtml).toContain('Alpha Compound (Example)');
    expect(alphaTagHtml).toContain('Overview of Alpha interactions.');
    expect(alphaTagHtml).toContain('Alpha and Beta Interaction Report');
    expect(alphaTagHtml).toContain('Dangerous — Do Not Mix');
  });

  it('supports portal-level default location and per-document location overrides without warnings', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-loc-'));
    tmpDirs.push(root);
    const portalDir = path.join(root, 'portal');
    const outDir = path.join(root, 'dist');
    await fs.mkdir(path.join(portalDir, 'content', 'essays'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: journal',
        'title: Minimal Journal',
        'tagline: Notes',
        'description: Journal notes',
        'baseUrl: https://journal.example.org',
        'author: Example Author',
        'location: Portland',
        'history: false',
      ].join('\n'),
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'content', 'essays', 'default-place.md'),
      `---
title: Written at Home
publishedAt: "2026-12-28"
---

Body text.
`,
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'content', 'essays', 'on-the-road.md'),
      `---
title: Written on the Road
publishedAt: "2026-12-29"
location: Oaxaca
---

Dispatches from away.
`,
      'utf8'
    );

    const res = await buildPortal(portalDir, outDir);
    expect(res.issues).toEqual([]);
    expect(res.portal.location).toBe('Portland');

    const defaultHtml = await fs.readFile(path.join(outDir, 'essays', 'default-place', 'index.html'), 'utf8');
    expect(defaultHtml).toContain('<span class="dx-location">Portland</span>');

    const overrideHtml = await fs.readFile(path.join(outDir, 'essays', 'on-the-road', 'index.html'), 'utf8');
    expect(overrideHtml).toContain('<span class="dx-location">Oaxaca</span>');
    expect(overrideHtml).not.toContain('<span class="dx-location">Portland</span>');
  });
});
