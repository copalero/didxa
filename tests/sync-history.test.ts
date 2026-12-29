import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  buildPortal,
  cleanGoogleDocsMarkdown,
  createLocalDirSyncSource,
  extractInlineImages,
  getDocumentRevisions,
  syncPortalsFromSource,
} from '../src/index.js';

const execFileAsync = promisify(execFile);

describe('ADR-008: didxa sync (Google Docs -> Git Markdown)', () => {
  let tmpRoot: string;
  let contentRoot: string;
  let exportDir: string;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-sync-test-'));
    contentRoot = path.join(tmpRoot, 'content');
    exportDir = path.join(tmpRoot, 'drive-export');

    await fs.mkdir(path.join(contentRoot, 'portals', 'personal', 'content', 'essays'), {
      recursive: true,
    });
    await fs.writeFile(
      path.join(contentRoot, 'portals', 'personal', 'portal.yaml'),
      `id: personal\ntitle: "Personal"\nbaseUrl: "https://personal.example.org"\n`,
      'utf8'
    );
  });

  afterEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('cleans Google Docs export escapes and strips duplicate leading H1', () => {
    const raw = `# My Great Essay\n\nThis has \\*escaped\\* punctuation and a \\- dash.\u00a0\n\n\n\n## Section One\n\nBody text.   `;
    const cleaned = cleanGoogleDocsMarkdown(raw, 'My Great Essay');
    expect(cleaned).not.toContain('# My Great Essay');
    expect(cleaned).toContain('This has *escaped* punctuation and a - dash.');
    expect(cleaned).toContain('## Section One');
    expect(cleaned).not.toContain('\u00a0');
    expect(cleaned).not.toMatch(/\n{3,}/);
  });

  it('extracts inline base64 images into local filenames', () => {
    const tinyPng =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const md = `Intro\n\n![Diagram](data:image/png;base64,${tinyPng})\n`;
    const { markdown, images } = extractInlineImages(md);
    expect(images).toHaveLength(1);
    expect(images[0].filename).toBe('image-1.png');
    expect(images[0].data.length).toBeGreaterThan(10);
    expect(markdown).toContain('![Diagram](./image-1.png)');
  });

  it('syncs new docs as draft: true by default, extracts images to page bundle, and preserves slug/publishedAt on re-sync', async () => {
    const tinyPng =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const essayDir = path.join(exportDir, 'personal', 'essays');
    await fs.mkdir(essayDir, { recursive: true });
    await fs.writeFile(
      path.join(essayDir, 'Digital Ownership (Sample Essay).md'),
      `---\nsourceDocId: doc-123\n---\n\n# Digital Ownership\n\nFirst draft body.\n\n![Pixel](data:image/png;base64,${tinyPng})\n`,
      'utf8'
    );

    const source = createLocalDirSyncSource(exportDir);

    // Dry run makes zero writes
    const drySummary = await syncPortalsFromSource({
      contentRoot,
      source,
      dryRun: true,
      today: '2026-12-29',
    });
    expect(drySummary.created).toBe(1);
    const existsAfterDry = await fs
      .access(path.join(contentRoot, 'portals', 'personal', 'content', 'essays', 'digital-ownership', 'index.md'))
      .then(() => true)
      .catch(() => false);
    expect(existsAfterDry).toBe(false);

    // Real sync creates page bundle with draft: true and image-1.png
    const firstSync = await syncPortalsFromSource({
      contentRoot,
      source,
      today: '2026-12-29',
    });
    expect(firstSync.created).toBe(1);
    expect(firstSync.results[0].extractedImages).toBe(1);

    const bundleIndex = path.join(
      contentRoot,
      'portals',
      'personal',
      'content',
      'essays',
      'digital-ownership',
      'index.md'
    );
    const written1 = await fs.readFile(bundleIndex, 'utf8');
    expect(written1).toContain('draft: true');
    expect(written1).toContain('publishedAt: \'2026-12-29\'');
    expect(written1).toContain('sourceDocId: doc-123');
    expect(written1).toContain('![Pixel](./image-1.png)');
    expect(written1).not.toContain('# Digital Ownership');

    // Simulate publishing the piece locally and then renaming + editing the Google Doc on a later date
    await fs.writeFile(bundleIndex, written1.replace('draft: true', 'draft: false'), 'utf8');
    await fs.unlink(path.join(essayDir, 'Digital Ownership (Sample Essay).md'));
    await fs.writeFile(
      path.join(essayDir, 'Renamed Title In Drive.md'),
      `---\nsourceDocId: doc-123\n---\n\n# Renamed Title In Drive\n\nUpdated paragraph with new ideas.\n`,
      'utf8'
    );

    const secondSync = await syncPortalsFromSource({
      contentRoot,
      source,
      today: '2026-12-30',
    });
    expect(secondSync.updated).toBe(1);
    expect(secondSync.created).toBe(0);
    expect(secondSync.results[0].filePath).toBe(bundleIndex);

    const written2 = await fs.readFile(bundleIndex, 'utf8');
    expect(written2).toContain('slug: digital-ownership');
    expect(written2).toContain('publishedAt: \'2026-12-29\'');
    expect(written2).toContain('updatedAt: \'2026-12-30\'');
    expect(written2).toContain('draft: false');
    expect(written2).toContain('Updated paragraph with new ideas.');

    // Third sync with no edits is unchanged
    const thirdSync = await syncPortalsFromSource({
      contentRoot,
      source,
      today: '2026-12-31',
    });
    expect(thirdSync.unchanged).toBe(1);
    expect(thirdSync.updated).toBe(0);
  });
});

describe('ADR-008: Git-backed per-article /history/ pages', () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-history-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('emits /history/ pages with commit diffs, links from article, and keeps /history/ out of url-ledger', async () => {
    const repoDir = path.join(tmpRoot, 'repo');
    const portalDir = path.join(repoDir, 'portals', 'personal');
    const outDir = path.join(tmpRoot, 'dist', 'personal');
    await fs.mkdir(path.join(portalDir, 'content', 'essays'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      `id: personal\ntitle: "Personal"\nbaseUrl: "https://personal.example.org"\n`,
      'utf8'
    );

    const essayPath = path.join(portalDir, 'content', 'essays', 'living-essay.md');
    await fs.writeFile(
      essayPath,
      `---\ntitle: "A Living Essay"\npublishedAt: 2026-12-28\n---\n\nInitial version of the essay.\n`,
      'utf8'
    );

    const noHistoryPath = path.join(portalDir, 'content', 'essays', 'private-history.md');
    await fs.writeFile(
      noHistoryPath,
      `---\ntitle: "No History Essay"\npublishedAt: 2026-12-28\nhistory: false\n---\n\nOpted out of history.\n`,
      'utf8'
    );

    await execFileAsync('git', ['init'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.email', 'test@example.org'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.name', 'Test Author'], { cwd: repoDir });
    await execFileAsync('git', ['add', '.'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'Initial draft of living essay'], { cwd: repoDir });

    await fs.writeFile(
      essayPath,
      `---\ntitle: "A Living Essay"\npublishedAt: 2026-12-28\nupdatedAt: 2026-12-29\n---\n\nInitial version of the essay.\n\nSecond paragraph added after reflection.\n`,
      'utf8'
    );
    await execFileAsync('git', ['add', '.'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'Add second reflection paragraph'], { cwd: repoDir });

    const revs = await getDocumentRevisions(essayPath);
    expect(revs).toHaveLength(2);
    expect(revs[0].subject).toBe('Add second reflection paragraph');
    expect(revs[0].addedLines).toBeGreaterThan(0);
    expect(revs[0].diff).toContain('+Second paragraph added after reflection.');

    const res = await buildPortal(portalDir, outDir, { updateLedger: true });
    const errors = res.issues.filter((i) => i.level === 'error');
    expect(errors).toHaveLength(0);

    // Article links to /essays/living-essay/history/
    const articleHtml = await fs.readFile(path.join(outDir, 'essays', 'living-essay', 'index.html'), 'utf8');
    expect(articleHtml).toContain('/essays/living-essay/history/');
    expect(articleHtml).toContain('Revision history (2)');

    // History page exists and contains both commits + diff
    const historyHtml = await fs.readFile(
      path.join(outDir, 'essays', 'living-essay', 'history', 'index.html'),
      'utf8'
    );
    expect(historyHtml).toContain('Revision History');
    expect(historyHtml).toContain('Add second reflection paragraph');
    expect(historyHtml).toContain('Initial draft of living essay');
    expect(historyHtml).toContain('Second paragraph added after reflection.');
    expect(historyHtml).toContain('← Back to article');

    // Opt-out essay has no /history/ page
    const noHistoryExists = await fs
      .access(path.join(outDir, 'essays', 'private-history', 'history', 'index.html'))
      .then(() => true)
      .catch(() => false);
    expect(noHistoryExists).toBe(false);

    // Auxiliary /history/ URL is not locked into url-ledger.json
    const ledger = JSON.parse(await fs.readFile(path.join(portalDir, 'url-ledger.json'), 'utf8'));
    expect(ledger.urls).toContain('/essays/living-essay/');
    expect(ledger.urls).not.toContain('/essays/living-essay/history/');
  });

  it('gracefully skips /history/ pages outside a Git repository', async () => {
    const portalDir = path.join(tmpRoot, 'nongit', 'portals', 'personal');
    const outDir = path.join(tmpRoot, 'nongit-dist');
    await fs.mkdir(path.join(portalDir, 'content', 'posts'), { recursive: true });
    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      `id: personal\ntitle: "Personal"\nbaseUrl: "https://personal.example.org"\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'content', 'posts', 'plain.md'),
      `---\ntitle: "Plain Post"\npublishedAt: 2026-12-29\n---\n\nHello.\n`,
      'utf8'
    );

    const res = await buildPortal(portalDir, outDir);
    expect(res.issues.filter((i) => i.level === 'error')).toHaveLength(0);
    const articleHtml = await fs.readFile(path.join(outDir, 'posts', 'plain', 'index.html'), 'utf8');
    expect(articleHtml).not.toContain('Revision history');
  });

  it('respects historySince cutoff, per-portal static/favicon.svg, and ogImage', async () => {
    const repoDir = path.join(tmpRoot, 'meta-repo');
    const portalDir = path.join(repoDir, 'portals', 'brand');
    const outDir = path.join(tmpRoot, 'meta-dist');
    await fs.mkdir(path.join(portalDir, 'content', 'posts'), { recursive: true });
    await fs.mkdir(path.join(portalDir, 'static'), { recursive: true });
    await fs.writeFile(
      path.join(portalDir, 'static', 'favicon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14"/></svg>',
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      `id: brand\ntitle: "Brand"\nbaseUrl: "https://brand.example.org"\nogImage: "/images/card.png"\nhistorySince: "2026-06-01T00:00:00Z"\n`,
      'utf8'
    );
    const postPath = path.join(portalDir, 'content', 'posts', 'launch.md');
    await fs.writeFile(
      postPath,
      `---\ntitle: "Launch"\npublishedAt: 2026-06-02\n---\n\nScaffold draft.\n`,
      'utf8'
    );

    await execFileAsync('git', ['init'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.email', 'test@example.org'], { cwd: repoDir });
    await execFileAsync('git', ['config', 'user.name', 'Test Author'], { cwd: repoDir });
    await execFileAsync('git', ['add', '.'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'Old scaffold commit'], {
      cwd: repoDir,
      env: { ...process.env, GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' },
    });

    await fs.writeFile(
      postPath,
      `---\ntitle: "Launch"\npublishedAt: 2026-06-02\n---\n\nClean launch copy.\n`,
      'utf8'
    );
    await execFileAsync('git', ['add', '.'], { cwd: repoDir });
    await execFileAsync('git', ['commit', '-m', 'Publish launch post'], {
      cwd: repoDir,
      env: { ...process.env, GIT_AUTHOR_DATE: '2026-06-02T12:00:00Z', GIT_COMMITTER_DATE: '2026-06-02T12:00:00Z' },
    });

    const res = await buildPortal(portalDir, outDir);
    expect(res.issues.filter((i) => i.level === 'error')).toHaveLength(0);

    const postHtml = await fs.readFile(path.join(outDir, 'posts', 'launch', 'index.html'), 'utf8');
    expect(postHtml).toContain('href="/favicon.svg"');
    expect(postHtml).toContain('property="og:image" content="https://brand.example.org/images/card.png"');
    expect(postHtml).toContain('name="twitter:card" content="summary_large_image"');

    const historyHtml = await fs.readFile(
      path.join(outDir, 'posts', 'launch', 'history', 'index.html'),
      'utf8'
    );
    expect(historyHtml).toContain('Publish launch post');
    expect(historyHtml).not.toContain('Old scaffold commit');
  });
});
