import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildPortal, loadPortalConfig } from '../src/builder/build.js';
import { renderMarkdownFile } from '../src/markdown/pipeline.js';
import { generateAtomFeed } from '../src/feeds/generators.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve(process.cwd(), 'dist-engine/cli/index.js');

async function withTempDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe('UI/UX & Authoring Ergonomics Improvements', () => {
  it('renders active nav aria-current, draft badge, tags, updatedAt, prev/next nav, responsive tables, and clean 404', async () => {
    await withTempDir('didxa-ui-ux-', async (root) => {
      const portalDir = path.join(root, 'portal');
      const outDir = path.join(root, 'dist');
      await fs.mkdir(path.join(portalDir, 'content', 'essays'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'portal.yaml'),
        'id: ux\ntitle: "UX Portal"\nbaseUrl: "https://ux.example.org"\ncolorScheme: auto\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'content', 'essays', 'older.md'),
        `---
title: Older Essay
publishedAt: 2026-01-01
updatedAt: 2026-02-01
tags: [design, typography]
---
Older body.

| A | B |
|---|---|
| 1 | 2 |
`,
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'content', 'essays', 'newer.md'),
        `---
title: Newer Draft Essay
publishedAt: 2026-03-01
draft: yes
---
Draft body.
`,
        'utf8'
      );

      const res = await buildPortal(portalDir, outDir, { includeDrafts: true });
      expect(res.issues.filter((i) => i.level === 'error')).toEqual([]);

      const olderHtml = await fs.readFile(path.join(outDir, 'essays/older/index.html'), 'utf8');
      expect(olderHtml).toContain('href="/essays/" aria-current="page"');
      expect(olderHtml).toContain('Updated <time datetime="2026-02-01">2026-02-01</time>');
      expect(olderHtml).toContain('#design');
      expect(olderHtml).toContain('#typography');
      expect(olderHtml).toContain('← Newer');
      expect(olderHtml).toContain('Newer Draft Essay');
      expect(olderHtml).toContain('<div class="dx-table-wrap"><table>');

      const newerHtml = await fs.readFile(path.join(outDir, 'essays/newer/index.html'), 'utf8');
      expect(newerHtml).toContain('dx-badge--draft');
      expect(newerHtml).toContain('Older →');

      const notFoundHtml = await fs.readFile(path.join(outDir, '404.html'), 'utf8');
      expect(notFoundHtml).toContain('noindex');
      expect(notFoundHtml).toContain('dx-return-link');
      expect(notFoundHtml).not.toContain('min read');
    });
  });

  it('safely skips unfinished drafts on prod build and warns on unknown keys & invalid dates', async () => {
    const parsedBadMeta = await renderMarkdownFile(
      `---
title: Typo Check
date: 2026-12-29
publishedAt: TBD
---
Hello.
`,
      'content/posts/typo.md'
    );
    expect(parsedBadMeta.warnings?.some((w) => w.code === 'UNKNOWN_FRONTMATTER_KEY')).toBe(true);
    expect(parsedBadMeta.warnings?.some((w) => w.code === 'INVALID_DATE')).toBe(true);

    // Unfinished draft missing title should not break prod build when skipDrafts is true
    const skipped = await renderMarkdownFile(
      `---
draft: yes
---
Rough notes without a title yet.
`,
      'content/posts/rough.md',
      { skipDrafts: true }
    );
    expect(skipped.skippedDraft).toBe(true);

    // YAML parse errors include the source file path
    await expect(
      renderMarkdownFile('---\ntitle: Unquoted: Colon: Error\n---\nBody.', 'content/posts/broken-yaml.md')
    ).rejects.toThrow(/content\/posts\/broken-yaml\.md/);
  });

  it('supports didxa init, didxa new, non-destructive didxa check, --help on subcommands, and rejects unknown flags', async () => {
    await withTempDir('didxa-cli-ux-', async (root) => {
      // 1. didxa init scaffolds a valid portal (even with quotes in title)
      const initOut = await execFileAsync('node', [
        CLI_PATH,
        'init',
        'linguistics',
        '--content',
        root,
        '--title',
        'Linguistic "Field" Notes',
        '--base-url',
        'https://ling.example.org',
      ]);
      expect(initOut.stdout).toContain('Initialized portal "linguistics"');

      // 2. didxa new scaffolds an essay draft
      const newOut = await execFileAsync('node', [
        CLI_PATH,
        'new',
        'essay',
        'Zapotec Tone Systems',
        '--portal',
        'linguistics',
        '--content',
        root,
      ]);
      expect(newOut.stdout).toContain('zapotec-tone-systems.md');

      // 3. didxa check is non-destructive (does not wipe an existing dist/ marker)
      const distDir = path.join(root, 'dist');
      await fs.mkdir(distDir, { recursive: true });
      await fs.writeFile(path.join(distDir, 'keep.txt'), 'untouched', 'utf8');
      await execFileAsync('node', [CLI_PATH, 'check', '--content', root, '--out', distDir]);
      expect(await fs.readFile(path.join(distDir, 'keep.txt'), 'utf8')).toBe('untouched');

      // 4. didxa build --help prints help instead of running build
      const helpOut = await execFileAsync('node', [CLI_PATH, 'build', '--help']);
      expect(helpOut.stdout).toContain('Didxa Publishing Engine CLI');

      // 5. Unknown flags fail fast instead of being silently ignored
      await expect(
        execFileAsync('node', [CLI_PATH, 'build', '--unknown-flag', '--content', root])
      ).rejects.toThrow(/Unknown flag: --unknown-flag/);

      // 6. Combining --drafts with --update-ledger is rejected
      await expect(
        execFileAsync('node', [CLI_PATH, 'build', '--drafts', '--update-ledger', '--content', root, '--out', distDir])
      ).rejects.toThrow(/Cannot combine --drafts with --update-ledger/);
    });
  });

  it('blocks gray-matter JS eval RCE, validates portal.yaml, skips static symlinks, and prevents lone surrogates in Atom XML', async () => {
    // 1. gray-matter ---js engine is disabled
    await expect(
      renderMarkdownFile(
        `---js\n{ title: (globalThis.__rce = "pwned") }\n---\nBody`,
        'content/posts/rce.md'
      )
    ).rejects.toThrow(/JavaScript frontmatter engine is disabled/);
    expect((globalThis as Record<string, unknown>).__rce).toBeUndefined();

    // 2. portal.yaml rejects path-traversal id, javascript: baseUrl, and javascript: nav href
    await withTempDir('didxa-sec-', async (root) => {
      const badIdDir = path.join(root, 'bad-id');
      await fs.mkdir(badIdDir, { recursive: true });
      await fs.writeFile(
        path.join(badIdDir, 'portal.yaml'),
        'id: "../../escape"\ntitle: Bad\nbaseUrl: https://example.org\n',
        'utf8'
      );
      await expect(loadPortalConfig(badIdDir)).rejects.toThrow(/Invalid portal "id"/);

      const badNavDir = path.join(root, 'bad-nav');
      await fs.mkdir(badNavDir, { recursive: true });
      await fs.writeFile(
        path.join(badNavDir, 'portal.yaml'),
        'id: good\ntitle: Good\nbaseUrl: https://example.org\nnav:\n  - label: XSS\n    href: "javascript:alert(1)"\n',
        'utf8'
      );
      await expect(loadPortalConfig(badNavDir)).rejects.toThrow(/Invalid nav href/);

      // 3. Symlink in static/ is skipped and does not disclose external files
      const secretPath = path.join(root, 'secret.txt');
      await fs.writeFile(secretPath, 'TOP_SECRET', 'utf8');
      const symPortal = path.join(root, 'sym-portal');
      const symOut = path.join(root, 'sym-out');
      await fs.mkdir(path.join(symPortal, 'static'), { recursive: true });
      await fs.mkdir(path.join(symPortal, 'content'), { recursive: true });
      await fs.writeFile(
        path.join(symPortal, 'portal.yaml'),
        'id: sym\ntitle: Sym\nbaseUrl: https://sym.example.org\n',
        'utf8'
      );
      await fs.symlink(secretPath, path.join(symPortal, 'static', 'leaked.txt'));
      await buildPortal(symPortal, symOut);
      await expect(fs.access(path.join(symOut, 'leaked.txt'))).rejects.toThrow();
    });

    // 4. Atom XML avoids lone UTF-16 surrogates when astral emoji spans index 219-220
    const emojiText = 'a'.repeat(219) + '🕯️' + 'b'.repeat(20);
    const atom = generateAtomFeed(
      { id: 'test', title: 'Test', tagline: '', description: '', baseUrl: 'https://test.example.org' },
      [
        {
          portalId: 'test',
          sourcePath: 'content/posts/emoji.md',
          frontmatter: { title: 'Emoji', kind: 'post', slug: 'emoji', publishedAt: '2026-12-29' },
          url: '/posts/emoji/',
          html: '<p>Emoji</p>',
          plainText: emojiText,
          wordCount: 1,
          readingTimeMinutes: 1,
        },
      ]
    );
    expect(atom).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(atom).toContain('<content type="html" xml:base="https://test.example.org/posts/emoji/">');
  });
});
