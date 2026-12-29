import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHIVE_MANIFEST_FILENAME,
  archivePortalOutput,
  type ArchiveManifest,
} from '../src/archive/snapshot.js';
import { buildPortal } from '../src/builder/build.js';
import {
  MEDIA_MANIFEST_FILENAME,
  pushMediaToR2,
  resolveMediaUrl,
  type MediaManifest,
  type R2Config,
} from '../src/media/r2.js';

const execFileAsync = promisify(execFile);
const CLI_ENTRY = path.resolve(process.cwd(), 'dist-engine/cli/index.js');
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

async function walkFiles(dir: string, out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

async function runCompiledCli(
  args: string[]
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_ENTRY, ...args], {
      cwd: process.cwd(),
      env: { ...process.env },
    });
    return { exitCode: 0, stdout, stderr };
  } catch (err: unknown) {
    const e = err as { code?: number | string; stdout?: string; stderr?: string };
    return {
      exitCode: typeof e.code === 'number' ? e.code : 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? '',
    };
  }
}

async function verifyTarballParity(
  tarballPath: string,
  expectedSnapshotName: string,
  manifest: ArchiveManifest
): Promise<{ extractDir: string; extractedPaths: string[] }> {
  const extractDir = await makeTempDir('didxa-extract-');
  await execFileAsync('tar', ['-xzf', tarballPath, '-C', extractDir]);

  const extractedRoot = path.join(extractDir, expectedSnapshotName);
  const allExtracted = await walkFiles(extractedRoot);
  const extractedMap = new Map<string, { sha256: string; size: number }>();

  for (const absPath of allExtracted) {
    const rel = path.relative(extractedRoot, absPath).replace(/\\/g, '/');
    if (rel === ARCHIVE_MANIFEST_FILENAME) continue;
    const bytes = await fs.readFile(absPath);
    extractedMap.set(rel, {
      sha256: sha256(bytes),
      size: bytes.byteLength,
    });
  }

  const manifestPaths = manifest.files.map((f) => f.path).sort();
  const extractedPaths = Array.from(extractedMap.keys()).sort();

  expect(extractedPaths).toEqual(manifestPaths);
  expect(manifest.fileCount).toBe(extractedPaths.length);

  let computedTotalBytes = 0;
  for (const entry of manifest.files) {
    const actual = extractedMap.get(entry.path);
    expect(actual, `Missing extracted file: ${entry.path}`).toBeDefined();
    expect(actual!.size, `Size mismatch for ${entry.path}`).toBe(entry.size);
    expect(actual!.sha256, `SHA-256 mismatch for ${entry.path}`).toBe(entry.sha256);
    computedTotalBytes += actual!.size;
  }
  expect(manifest.totalBytes).toBe(computedTotalBytes);

  return { extractDir, extractedPaths };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('Wave 3 Front 4 — 1. R2 Mid-Batch Failure Atomicity', () => {
  const testConfig: R2Config = {
    accountId: 'acc-chaos-001',
    bucket: 'didxa-chaos-bucket',
    accessKeyId: 'AKIAEXAMPLECHAOSKEY',
    secretAccessKey: 'super-secret-chaos-key-0123456789',
    publicBaseUrl: 'https://cdn.example.org/media/',
  };

  async function setupTenMediaFilesWithExistingManifest(portalId: string): Promise<{
    mediaDir: string;
    manifestPath: string;
    initialManifestRaw: string;
    initialManifest: MediaManifest;
  }> {
    const mediaDir = await makeTempDir('didxa-r2-atomicity-');
    await fs.mkdir(path.join(mediaDir, 'audio'), { recursive: true });
    await fs.mkdir(path.join(mediaDir, 'images'), { recursive: true });

    const fileSpecs = [
      { rel: 'audio/track-01.mp3', content: 'audio-payload-01', contentType: 'audio/mpeg' },
      { rel: 'audio/track-02.mp3', content: 'audio-payload-02', contentType: 'audio/mpeg' },
      { rel: 'audio/track-03.mp3', content: 'audio-payload-03', contentType: 'audio/mpeg' },
      { rel: 'audio/track-04.mp3', content: 'audio-payload-04', contentType: 'audio/mpeg' },
      { rel: 'audio/track-05.mp3', content: 'audio-payload-05', contentType: 'audio/mpeg' },
      { rel: 'images/frame-06.png', content: 'image-payload-06', contentType: 'image/png' },
      { rel: 'images/frame-07.png', content: 'image-payload-07', contentType: 'image/png' },
      { rel: 'images/frame-08.png', content: 'image-payload-08', contentType: 'image/png' },
      { rel: 'images/frame-09.png', content: 'image-payload-09', contentType: 'image/png' },
      { rel: 'images/frame-10.png', content: 'image-payload-10', contentType: 'image/png' },
    ];

    for (const spec of fileSpecs) {
      await fs.writeFile(path.join(mediaDir, spec.rel), Buffer.from(spec.content, 'utf8'));
    }

    // Seed existing manifest with 2 previously uploaded files (track-01 and track-02)
    const initialManifest: MediaManifest = {
      portalId,
      updatedAt: '2026-12-01T12:00:00.000Z',
      publicBaseUrl: 'https://cdn.example.org/media',
      files: {
        [`${portalId}/audio/track-01.mp3`]: {
          key: `${portalId}/audio/track-01.mp3`,
          relativePath: 'audio/track-01.mp3',
          sha256: sha256(Buffer.from('audio-payload-01', 'utf8')),
          size: Buffer.byteLength('audio-payload-01', 'utf8'),
          contentType: 'audio/mpeg',
          publicUrl: resolveMediaUrl(testConfig.publicBaseUrl, portalId, 'audio/track-01.mp3'),
        },
        [`${portalId}/audio/track-02.mp3`]: {
          key: `${portalId}/audio/track-02.mp3`,
          relativePath: 'audio/track-02.mp3',
          sha256: sha256(Buffer.from('audio-payload-02', 'utf8')),
          size: Buffer.byteLength('audio-payload-02', 'utf8'),
          contentType: 'audio/mpeg',
          publicUrl: resolveMediaUrl(testConfig.publicBaseUrl, portalId, 'audio/track-02.mp3'),
        },
      },
    };

    const manifestPath = path.join(mediaDir, MEDIA_MANIFEST_FILENAME);
    const initialManifestRaw = `${JSON.stringify(initialManifest, null, 2)}\n`;
    await fs.writeFile(manifestPath, initialManifestRaw, 'utf8');

    return { mediaDir, manifestPath, initialManifestRaw, initialManifest };
  }

  it('rejects cleanly on HTTP 500 at the 5th upload and leaves existing media-manifest.json untouched', async () => {
    const { mediaDir, manifestPath, initialManifestRaw, initialManifest } =
      await setupTenMediaFilesWithExistingManifest('prayer-room');

    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount++;
      if (callCount === 5) {
        return {
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
      } as Response;
    });

    await expect(
      pushMediaToR2(mediaDir, 'prayer-room', testConfig, { fetchImpl: fetchMock })
    ).rejects.toThrow(/R2 upload failed.*HTTP 500 Internal Server Error/);

    // Stopped immediately on the 5th upload (out of 8 pending uploads)
    expect(fetchMock).toHaveBeenCalledTimes(5);

    // Existing manifest on disk must be byte-for-byte untouched
    const afterRaw = await fs.readFile(manifestPath, 'utf8');
    expect(afterRaw).toBe(initialManifestRaw);
    expect(JSON.parse(afterRaw)).toEqual(initialManifest);
  });

  it('rejects cleanly on network TypeError at the 5th upload and leaves existing media-manifest.json untouched', async () => {
    const { mediaDir, manifestPath, initialManifestRaw, initialManifest } =
      await setupTenMediaFilesWithExistingManifest('prayer-room');

    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount++;
      if (callCount === 5) {
        throw new TypeError('fetch failed: ECONNRESET');
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
      } as Response;
    });

    await expect(
      pushMediaToR2(mediaDir, 'prayer-room', testConfig, { fetchImpl: fetchMock })
    ).rejects.toThrow(TypeError);

    expect(fetchMock).toHaveBeenCalledTimes(5);

    const afterRaw = await fs.readFile(manifestPath, 'utf8');
    expect(afterRaw).toBe(initialManifestRaw);
    expect(JSON.parse(afterRaw)).toEqual(initialManifest);

    // Verify clean recovery on retry: all 8 pending uploads succeed and manifest updates atomically to 10 entries
    const healthyFetch = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK' }) as Response);
    const recovery = await pushMediaToR2(mediaDir, 'prayer-room', testConfig, {
      fetchImpl: healthyFetch,
    });
    expect(healthyFetch).toHaveBeenCalledTimes(8);
    expect(recovery.unchanged).toHaveLength(2);
    expect(recovery.uploaded).toHaveLength(8);
    expect(Object.keys(recovery.manifest!.files)).toHaveLength(10);
  });
});

describe('Wave 3 Front 4 — 2. R2 resolveMediaUrl Edge Cases', () => {
  it('normalizes leading and trailing slashes across base URL, portal ID, and relative path', () => {
    expect(
      resolveMediaUrl('https://cdn.example.org///', '///sister-shroomy///', '///audio/rain.mp3///')
    ).toBe('https://cdn.example.org/sister-shroomy/audio/rain.mp3');

    expect(
      resolveMediaUrl('https://cdn.example.org', 'journal', '././audio//ambient///rain.mp3')
    ).toBe('https://cdn.example.org/journal/audio/ambient/rain.mp3');
  });

  it('normalizes Windows backslashes and mixed separators', () => {
    expect(
      resolveMediaUrl('https://cdn.example.org', 'journal', 'audio\\rain.mp3')
    ).toBe('https://cdn.example.org/journal/audio/rain.mp3');

    expect(
      resolveMediaUrl('https://cdn.example.org', 'journal', '.\\audio\\nested\\rain.mp3')
    ).toBe('https://cdn.example.org/journal/audio/nested/rain.mp3');

    expect(
      resolveMediaUrl('https://cdn.example.org', 'journal', '\\audio\\deep//mix\\rain.mp3')
    ).toBe('https://cdn.example.org/journal/audio/deep/mix/rain.mp3');
  });

  it('percent-encodes spaces, Unicode, and reserved characters per path segment', () => {
    expect(
      resolveMediaUrl('https://cdn.example.org', 'sister-shroomy', 'audio/forest rain.mp3')
    ).toBe('https://cdn.example.org/sister-shroomy/audio/forest%20rain.mp3');

    expect(
      resolveMediaUrl(
        'https://cdn.example.org',
        'linguistics',
        'audio/canción del bosque/niño 日本語.mp3'
      )
    ).toBe(
      `https://cdn.example.org/linguistics/audio/${encodeURIComponent('canción del bosque')}/${encodeURIComponent('niño 日本語.mp3')}`
    );

    expect(
      resolveMediaUrl('https://cdn.example.org', 'portal', 'audio/track #1?v=2&100%.mp3')
    ).toBe(
      `https://cdn.example.org/portal/audio/${encodeURIComponent('track #1?v=2&100%.mp3')}`
    );
  });

  it('preserves path prefixes in publicBaseUrl without double slashes', () => {
    expect(
      resolveMediaUrl('https://cdn.example.org/media/', 'sister-shroomy', 'audio\\rain.mp3')
    ).toBe('https://cdn.example.org/media/sister-shroomy/audio/rain.mp3');

    expect(
      resolveMediaUrl(
        'https://cdn.example.org/v2/static/media///',
        '/sister-shroomy/',
        'audio\\prayer room\\雨の祈り.mp3'
      )
    ).toBe(
      `https://cdn.example.org/v2/static/media/sister-shroomy/audio/prayer%20room/${encodeURIComponent('雨の祈り.mp3')}`
    );
  });
});

describe('Wave 3 Front 4 — 3. Archive Chaos & Read-Only/Empty Files', () => {
  it('overwrites same-day snapshot dir & tarball cleanly with 0-byte, deeply nested, and 0o444 read-only files and preserves 100% SHA-256 parity', async () => {
    const workDir = await makeTempDir('didxa-archive-chaos-');
    const portalDir = path.join(workDir, 'portals', 'chaos-portal');
    const outDir = path.join(workDir, 'dist', 'chaos-portal');
    const archiveDir = path.join(workDir, 'archives');

    await fs.mkdir(path.join(portalDir, 'content', 'essays'), { recursive: true });
    await fs.mkdir(path.join(portalDir, 'static', 'a', 'b', 'c', 'd', 'e', 'f', 'g'), {
      recursive: true,
    });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: chaos-portal',
        'title: Chaos Portal',
        'baseUrl: https://chaos.example.org',
        'description: Archive chaos test portal',
      ].join('\n') + '\n',
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'content', 'essays', 'archive-note.md'),
      [
        '---',
        'title: Archive Note',
        'kind: essay',
        'slug: archive-note',
        'publishedAt: "2026-06-15"',
        '---',
        '',
        'Testing deterministic archival with read-only and empty files.',
      ].join('\n') + '\n',
      'utf8'
    );

    // 0-byte empty files (root and deeply nested)
    await fs.writeFile(path.join(portalDir, 'static', 'empty.txt'), Buffer.alloc(0));
    await fs.writeFile(
      path.join(portalDir, 'static', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'empty-deep.bin'),
      Buffer.alloc(0)
    );

    // Deeply nested non-empty file
    const deepLeafStatic = path.join(
      portalDir,
      'static',
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'deep-leaf.txt'
    );
    await fs.writeFile(deepLeafStatic, 'deep-leaf-v1\n', 'utf8');

    // Read-only (0o444) files at root and nested levels
    const roRoot = path.join(portalDir, 'static', 'readonly-root.txt');
    const roNested = path.join(portalDir, 'static', 'a', 'b', 'c', 'readonly-nested.json');
    await fs.writeFile(roRoot, 'immutable-root-fixture\n', 'utf8');
    await fs.writeFile(roNested, '{"immutable":true}\n', 'utf8');
    await fs.chmod(roRoot, 0o444);
    await fs.chmod(roNested, 0o444);

    // Build portal
    const buildResult = await buildPortal(portalDir, outDir);
    expect(buildResult.issues.filter((i) => i.level === 'error')).toEqual([]);

    // Confirm built output actually retains 0o444 mode on copied read-only files
    const builtRoStat = await fs.stat(path.join(outDir, 'readonly-root.txt'));
    expect(builtRoStat.mode & 0o777).toBe(0o444);

    // First same-day archive run
    const firstArchive = await archivePortalOutput(outDir, 'chaos-portal', archiveDir);
    expect(firstArchive.tarballPath).not.toBeNull();
    expect((await fs.stat(firstArchive.tarballPath!)).size).toBeGreaterThan(0);

    // Verify first snapshot dir indeed holds 0o444 read-only files prior to overwrite
    const snapRoStat = await fs.stat(path.join(firstArchive.snapshotDir, 'readonly-root.txt'));
    expect(snapRoStat.mode & 0o777).toBe(0o444);

    // Mutate deeply nested file in outDir before the second same-day archive run
    const builtDeepLeaf = path.join(outDir, 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'deep-leaf.txt');
    await fs.writeFile(builtDeepLeaf, 'deep-leaf-v2-overwritten\n', 'utf8');

    // Second same-day archive run — must cleanly overwrite existing snapshotDir (with 0o444 files) & .tar.gz
    const secondArchive = await archivePortalOutput(outDir, 'chaos-portal', archiveDir);
    expect(secondArchive.snapshotDir).toBe(firstArchive.snapshotDir);
    expect(secondArchive.tarballPath).toBe(firstArchive.tarballPath);
    expect(secondArchive.tarballPath).not.toBeNull();

    // Parse archive-manifest.json from disk and verify 100% SHA-256 parity with extracted .tar.gz
    const diskManifest = JSON.parse(
      await fs.readFile(secondArchive.manifestPath, 'utf8')
    ) as ArchiveManifest;
    expect(diskManifest).toEqual(secondArchive.manifest);

    const snapshotName = path.basename(secondArchive.snapshotDir);
    const { extractDir } = await verifyTarballParity(
      secondArchive.tarballPath!,
      snapshotName,
      diskManifest
    );

    // Verify 0-byte empty files have exact empty SHA-256 and size 0
    const emptyRootEntry = diskManifest.files.find((f) => f.path === 'empty.txt');
    const emptyDeepEntry = diskManifest.files.find(
      (f) => f.path === 'a/b/c/d/e/f/g/empty-deep.bin'
    );
    expect(emptyRootEntry).toEqual({ path: 'empty.txt', sha256: EMPTY_SHA256, size: 0 });
    expect(emptyDeepEntry).toEqual({
      path: 'a/b/c/d/e/f/g/empty-deep.bin',
      sha256: EMPTY_SHA256,
      size: 0,
    });

    // Verify the second run's updated content is in the extracted tarball (proving clean overwrite)
    const extractedDeepContent = await fs.readFile(
      path.join(extractDir, snapshotName, 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'deep-leaf.txt'),
      'utf8'
    );
    expect(extractedDeepContent).toBe('deep-leaf-v2-overwritten\n');

    // Verify read-only files survived intact in the extracted tarball
    const extractedRoContent = await fs.readFile(
      path.join(extractDir, snapshotName, 'readonly-root.txt'),
      'utf8'
    );
    expect(extractedRoContent).toBe('immutable-root-fixture\n');
  });
});

describe('Wave 3 Front 4 — 4. Full Compiled CLI Publish → Ledger → Break → Redirect → Archive Lifecycle', () => {
  it('executes full lifecycle via node dist-engine/cli/index.js', async () => {
    const workDir = await makeTempDir('didxa-cli-lifecycle-');
    const contentRoot = path.join(workDir, 'content-repo');
    const portalDir = path.join(contentRoot, 'portals', 'field-notes');
    const outRoot = path.join(workDir, 'dist');
    const archiveDir = path.join(workDir, 'archives');

    await fs.mkdir(path.join(portalDir, 'content', 'essays'), { recursive: true });
    await fs.mkdir(path.join(portalDir, 'static'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      [
        'id: field-notes',
        'title: Field Notes',
        'baseUrl: https://notes.example.org',
        'description: Full CLI lifecycle test portal',
      ].join('\n') + '\n',
      'utf8'
    );

    const firstEssayPath = path.join(portalDir, 'content', 'essays', 'old-essay.md');
    await fs.writeFile(
      firstEssayPath,
      [
        '---',
        'title: Old Essay',
        'kind: essay',
        'slug: old-essay',
        'publishedAt: "2026-01-10"',
        '---',
        '',
        'This essay will later be retired and redirected.',
      ].join('\n') + '\n',
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'content', 'essays', 'new-essay.md'),
      [
        '---',
        'title: New Essay',
        'kind: essay',
        'slug: new-essay',
        'publishedAt: "2026-02-10"',
        '---',
        '',
        'This essay becomes the permanent redirect destination.',
      ].join('\n') + '\n',
      'utf8'
    );

    await fs.writeFile(path.join(portalDir, 'static', 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

    // Step 1: build --update-ledger -> exit 0, creates url-ledger.json
    const step1 = await runCompiledCli([
      'build',
      '--content',
      contentRoot,
      '--out',
      outRoot,
      '--update-ledger',
    ]);
    expect(step1.exitCode, `Step 1 stderr: ${step1.stderr}`).toBe(0);

    const ledgerPath = path.join(portalDir, 'url-ledger.json');
    const ledgerAfterStep1 = JSON.parse(await fs.readFile(ledgerPath, 'utf8')) as {
      portalId: string;
      urls: string[];
    };
    expect(ledgerAfterStep1.portalId).toBe('field-notes');
    expect(ledgerAfterStep1.urls).toContain('/essays/old-essay/');
    expect(ledgerAfterStep1.urls).toContain('/essays/new-essay/');

    // Step 2: Delete an essay without redirect -> check exits 1 with PERSISTENT_URL_DROPPED
    await fs.rm(firstEssayPath);

    const step2 = await runCompiledCli(['check', '--content', contentRoot, '--out', outRoot]);
    expect(step2.exitCode).toBe(1);
    expect(step2.stderr).toContain('PERSISTENT_URL_DROPPED');
    expect(step2.stderr).toContain('/essays/old-essay/');

    // Step 3: Add 301 redirect in redirects.yaml -> check exits 0 & build --update-ledger exits 0
    await fs.writeFile(
      path.join(portalDir, 'redirects.yaml'),
      [
        'redirects:',
        '  - from: /essays/old-essay/',
        '    to: /essays/new-essay/',
        '    status: 301',
      ].join('\n') + '\n',
      'utf8'
    );

    const step3Check = await runCompiledCli(['check', '--content', contentRoot, '--out', outRoot]);
    expect(step3Check.exitCode, `Step 3 check stderr: ${step3Check.stderr}`).toBe(0);

    const step3Build = await runCompiledCli([
      'build',
      '--content',
      contentRoot,
      '--out',
      outRoot,
      '--update-ledger',
    ]);
    expect(step3Build.exitCode, `Step 3 build stderr: ${step3Build.stderr}`).toBe(0);

    // Verify Cloudflare _redirects emitted and ledger remains append-only
    const redirectsOut = await fs.readFile(path.join(outRoot, 'field-notes', '_redirects'), 'utf8');
    expect(redirectsOut).toContain('/essays/old-essay/');
    expect(redirectsOut).toContain('/essays/new-essay/');
    expect(redirectsOut).toContain('301');

    const ledgerAfterStep3 = JSON.parse(await fs.readFile(ledgerPath, 'utf8')) as {
      urls: string[];
    };
    expect(ledgerAfterStep3.urls).toContain('/essays/old-essay/');
    expect(ledgerAfterStep3.urls).toContain('/essays/new-essay/');

    // Step 4: archive exits 0 and produces verified snapshot + .tar.gz
    const step4 = await runCompiledCli([
      'archive',
      '--content',
      contentRoot,
      '--out',
      outRoot,
      '--archive-dir',
      archiveDir,
    ]);
    expect(step4.exitCode, `Step 4 stderr: ${step4.stderr}`).toBe(0);
    expect(step4.stdout).toContain('[field-notes] Archived');

    const archiveEntries = await fs.readdir(archiveDir);
    const tarballName = archiveEntries.find(
      (name) => name.startsWith('field-notes-') && name.endsWith('.tar.gz')
    );
    expect(tarballName).toBeDefined();

    const snapshotName = tarballName!.replace(/\.tar\.gz$/, '');
    const snapshotDir = path.join(archiveDir, snapshotName);
    const manifestPath = path.join(snapshotDir, ARCHIVE_MANIFEST_FILENAME);
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as ArchiveManifest;

    expect(manifest.portalId).toBe('field-notes');
    expect(manifest.fileCount).toBeGreaterThan(0);

    const { extractedPaths } = await verifyTarballParity(
      path.join(archiveDir, tarballName!),
      snapshotName,
      manifest
    );
    expect(extractedPaths).toContain('_redirects');
    expect(extractedPaths).toContain('essays/new-essay/index.html');
    expect(extractedPaths).toContain('robots.txt');
    expect(extractedPaths).not.toContain('essays/old-essay/index.html');
  });
});
