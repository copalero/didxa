import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import {
  ARCHIVE_MANIFEST_FILENAME,
  archivePortalOutput,
  type ArchiveManifest,
} from '../src/archive/snapshot.js';
import { buildAllPortals } from '../src/builder/build.js';
import {
  MEDIA_MANIFEST_FILENAME,
  planMediaSync,
  pushMediaToR2,
  resolveMediaUrl,
  type R2Config,
} from '../src/media/r2.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_ENTRY = path.join(REPO_ROOT, 'dist-engine', 'cli', 'index.js');
const EXAMPLES_CONTENT = path.join(REPO_ROOT, 'examples', 'content');

interface CliRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

async function runCli(args: string[], cwd = REPO_ROOT): Promise<CliRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_ENTRY, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function sha256(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function rawHttpGet(
  port: number,
  rawPath: string
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForPorts(
  ports: number[],
  child: ChildProcess,
  timeoutMs = 20_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let exitCode: number | null = null;
  let exitSignal: NodeJS.Signals | null = null;
  const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
    exitCode = code;
    exitSignal = signal;
  };
  child.once('exit', onExit);

  try {
    while (Date.now() < deadline) {
      if (exitCode !== null || exitSignal !== null) {
        throw new Error(
          `didxa dev exited prematurely (code=${String(exitCode)}, signal=${String(exitSignal)})`
        );
      }
      const statuses = await Promise.all(
        ports.map(async (p) => {
          try {
            const res = await rawHttpGet(p, '/');
            return res.statusCode === 200;
          } catch {
            return false;
          }
        })
      );
      if (statuses.every(Boolean)) {
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for ports: ${ports.join(', ')}`);
  } finally {
    child.off('exit', onExit);
  }
}

async function terminateProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed) {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 3_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

describe('QA Front 4 — Compiled CLI subprocess tests', () => {
  it('`help` exits 0 and prints usage', async () => {
    const res = await runCli(['help']);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain('Usage:');
    expect(res.stdout).toContain('didxa build');
    expect(res.stdout).toContain('didxa check');
    expect(res.stdout).toContain('didxa dev');
    expect(res.stdout).toContain('didxa archive');
    expect(res.stdout).toContain('didxa media push');
  });

  it('`build --content examples/content --out <tmp>` exits 0 and produces personal/ and sister-shroomy/', async () => {
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-cli-build-'));
    try {
      const res = await runCli(['build', '--content', EXAMPLES_CONTENT, '--out', tmpOut]);
      expect(res.code).toBe(0);

      const personalIndex = await fs.readFile(path.join(tmpOut, 'personal', 'index.html'), 'utf8');
      const shroomyIndex = await fs.readFile(
        path.join(tmpOut, 'sister-shroomy', 'index.html'),
        'utf8'
      );
      expect(personalIndex).toContain('Lorenzo');
      expect(shroomyIndex).toContain('Sister Mushroom');
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  }, 30_000);

  it('`check` on a temp portal with a broken internal link exits 1 and prints BROKEN_INTERNAL_LINK', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-cli-check-'));
    const contentRoot = path.join(tmpRoot, 'content');
    const outRoot = path.join(tmpRoot, 'out');
    const portalDir = path.join(contentRoot, 'portals', 'broken-portal');
    try {
      await fs.mkdir(path.join(portalDir, 'content', 'posts'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'portal.yaml'),
        [
          'id: broken-portal',
          'title: Broken Portal',
          'baseUrl: https://broken.example.org',
          'language: en',
        ].join('\n'),
        'utf8'
      );
      await fs.writeFile(
        path.join(portalDir, 'content', 'posts', 'bad-link.md'),
        [
          '---',
          'title: Broken Link Post',
          'slug: bad-link',
          'type: post',
          'date: 2026-12-29',
          '---',
          '',
          'This links to [a missing page](/posts/does-not-exist/).',
          '',
        ].join('\n'),
        'utf8'
      );

      const res = await runCli(['check', '--content', contentRoot, '--out', outRoot]);
      expect(res.code).toBe(1);
      expect(res.stderr).toContain('BROKEN_INTERNAL_LINK');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  }, 20_000);

  it('unknown command exits 1', async () => {
    const res = await runCli(['totally-unknown-cmd']);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('Unknown command');
  });

  it('nonexistent `--portal` exits 1', async () => {
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-cli-portal-'));
    try {
      const res = await runCli([
        'build',
        '--portal',
        'nonexistent-portal',
        '--content',
        EXAMPLES_CONTENT,
        '--out',
        tmpOut,
      ]);
      expect(res.code).toBe(1);
      expect(res.stderr).toMatch(/not found/i);
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  });
});

describe('QA Front 4 — Live `didxa dev` multi-portal HTTP server', () => {
  it('serves both portals, assets, themed 404, and blocks path traversal', async () => {
    const basePort = 14373;
    const personalPort = basePort;
    const shroomyPort = basePort + 1;
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-dev-'));
    let child: ChildProcess | null = null;
    let stderr = '';

    try {
      child = spawn(
        process.execPath,
        [
          CLI_ENTRY,
          'dev',
          '--content',
          EXAMPLES_CONTENT,
          '--out',
          tmpOut,
          '--port',
          String(basePort),
        ],
        {
          cwd: REPO_ROOT,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      await waitForPorts([personalPort, shroomyPort], child, 25_000);

      // 1. HTTP 200 on personal portal root
      const personalRoot = await fetch(`http://localhost:${personalPort}/`);
      expect(personalRoot.status).toBe(200);
      expect(personalRoot.headers.get('content-type')).toContain('text/html');
      const personalHtml = await personalRoot.text();
      expect(personalHtml).toContain('Lorenzo');

      // 2. HTTP 200 on personal portal theme.css
      const personalTheme = await fetch(`http://localhost:${personalPort}/assets/theme.css`);
      expect(personalTheme.status).toBe(200);
      expect(personalTheme.headers.get('content-type')).toContain('text/css');

      // 3. HTTP 200 on sister-shroomy root
      const shroomyRoot = await fetch(`http://localhost:${shroomyPort}/`);
      expect(shroomyRoot.status).toBe(200);
      const shroomyHtml = await shroomyRoot.text();
      expect(shroomyHtml).toContain('Sister Mushroom');

      // 4. HTTP 200 on prayer-room page and its island JS bundle
      const prayerRoom = await fetch(`http://localhost:${shroomyPort}/rooms/prayer-room/`);
      expect(prayerRoom.status).toBe(200);
      const prayerRoomHtml = await prayerRoom.text();
      const islandMatch = prayerRoomHtml.match(
        /(\/assets\/islands\/prayer-room\/index-[A-Za-z0-9_-]+\.js)/
      );
      expect(islandMatch).not.toBeNull();

      const islandJs = await fetch(`http://localhost:${shroomyPort}${islandMatch![1]}`);
      expect(islandJs.status).toBe(200);
      expect(islandJs.headers.get('content-type')).toContain('javascript');
      expect((await islandJs.text()).length).toBeGreaterThan(0);

      // 5. HTTP 404 returns themed 404.html ("Page Not Found")
      const notFound = await fetch(`http://localhost:${personalPort}/no-such-page/`);
      expect(notFound.status).toBe(404);
      expect(notFound.headers.get('content-type')).toContain('text/html');
      const notFoundHtml = await notFound.text();
      expect(notFoundHtml).toContain('Page Not Found');

      // 6. Path-traversal probe returns 403 or 404 and NEVER leaks package.json
      const traversal = await rawHttpGet(personalPort, '/..%2F..%2Fpackage.json');
      expect([403, 404]).toContain(traversal.statusCode);
      expect(traversal.body).not.toContain('"name": "didxa"');
      expect(traversal.body).not.toContain('"dependencies"');

      expect(stderr).toBe('');
    } finally {
      if (child) {
        await terminateProcess(child);
      }
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  }, 35_000);

  it('blocks sibling-directory prefix traversal (../personal-secret/secret.txt)', async () => {
    const basePort = 14383;
    const personalPort = basePort;
    const shroomyPort = basePort + 1;
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-dev-traversal-'));
    let child: ChildProcess | null = null;

    try {
      child = spawn(
        process.execPath,
        [
          CLI_ENTRY,
          'dev',
          '--content',
          EXAMPLES_CONTENT,
          '--out',
          tmpOut,
          '--port',
          String(basePort),
        ],
        {
          cwd: REPO_ROOT,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );

      await waitForPorts([personalPort, shroomyPort], child, 25_000);

      const siblingDir = path.join(tmpOut, 'personal-secret');
      await fs.mkdir(siblingDir, { recursive: true });
      await fs.writeFile(path.join(siblingDir, 'secret.txt'), 'TOP_SECRET_LEAK', 'utf8');

      const siblingTraversal = await rawHttpGet(
        personalPort,
        '/..%2Fpersonal-secret%2Fsecret.txt'
      );
      expect([403, 404]).toContain(siblingTraversal.statusCode);
      expect(siblingTraversal.body).not.toContain('TOP_SECRET_LEAK');
    } finally {
      if (child) {
        await terminateProcess(child);
      }
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  }, 35_000);
});

describe('QA Front 4 — R2 media edge cases', () => {
  const testConfig: R2Config = {
    accountId: 'acc-qa-001',
    bucket: 'didxa-qa-media',
    accessKeyId: 'AKIAQATESTKEY123456',
    secretAccessKey: 'qaSecretAccessKeyExample1234567890abcdef',
    publicBaseUrl: 'https://media.didxa.example',
  };

  it('handles filenames with spaces, Unicode characters, and nested subdirectories', async () => {
    const tmpMedia = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-r2-unicode-'));
    try {
      const nestedDir = path.join(tmpMedia, 'audio', '2026', 'field recordings');
      await fs.mkdir(nestedDir, { recursive: true });

      const rainBytes = Buffer.from('fake-mp3-ambient-rain');
      const zapotecBytes = Buffer.from('fake-ogg-diidxa-n');
      const nestedBytes = Buffer.from('fake-wav-nested');

      await fs.writeFile(path.join(tmpMedia, 'ambient rain.mp3'), rainBytes);
      await fs.writeFile(path.join(tmpMedia, 'diidxa-ñ.ogg'), zapotecBytes);
      await fs.writeFile(path.join(nestedDir, 'bell chime.wav'), nestedBytes);

      const seenRequests: Array<{ url: string; method?: string; contentType: string }> = [];
      const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = init?.headers as Record<string, string>;
        seenRequests.push({
          url: String(input),
          method: init?.method,
          contentType: headers['Content-Type'],
        });
        return new Response(null, { status: 200, statusText: 'OK' });
      }) as unknown as typeof fetch;

      const result = await pushMediaToR2(tmpMedia, 'sister-shroomy', testConfig, {
        fetchImpl: mockFetch,
      });

      expect(result.uploaded).toHaveLength(3);
      expect(seenRequests).toHaveLength(3);

      // Verify percent-encoded URLs for spaces and Unicode characters
      const urls = seenRequests.map((r) => r.url);
      expect(urls).toContain(
        'https://acc-qa-001.r2.cloudflarestorage.com/didxa-qa-media/sister-shroomy/ambient%20rain.mp3'
      );
      expect(urls).toContain(
        'https://acc-qa-001.r2.cloudflarestorage.com/didxa-qa-media/sister-shroomy/diidxa-%C3%B1.ogg'
      );
      expect(urls).toContain(
        'https://acc-qa-001.r2.cloudflarestorage.com/didxa-qa-media/sister-shroomy/audio/2026/field%20recordings/bell%20chime.wav'
      );

      // Verify resolved public URLs match resolveMediaUrl
      expect(resolveMediaUrl(testConfig.publicBaseUrl, 'sister-shroomy', 'ambient rain.mp3')).toBe(
        'https://media.didxa.example/sister-shroomy/ambient%20rain.mp3'
      );
      expect(resolveMediaUrl(testConfig.publicBaseUrl, 'sister-shroomy', 'diidxa-ñ.ogg')).toBe(
        'https://media.didxa.example/sister-shroomy/diidxa-%C3%B1.ogg'
      );

      // Verify manifest persisted and second run sees all 3 as unchanged
      const manifestRaw = await fs.readFile(path.join(tmpMedia, MEDIA_MANIFEST_FILENAME), 'utf8');
      const manifest = JSON.parse(manifestRaw);
      expect(Object.keys(manifest.files)).toHaveLength(3);
      expect(manifest.files['sister-shroomy/ambient rain.mp3'].sha256).toBe(sha256(rainBytes));
      expect(manifest.files['sister-shroomy/diidxa-ñ.ogg'].sha256).toBe(sha256(zapotecBytes));

      const secondPlan = await planMediaSync(tmpMedia, 'sister-shroomy', manifest);
      expect(secondPlan.toUpload).toHaveLength(0);
      expect(secondPlan.unchanged).toHaveLength(3);
      expect(secondPlan.deleted).toHaveLength(0);
    } finally {
      await fs.rm(tmpMedia, { recursive: true, force: true });
    }
  });

  it('propagates non-2xx HTTP errors from fetchImpl without writing manifest', async () => {
    const tmpMedia = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-r2-err-'));
    try {
      await fs.writeFile(path.join(tmpMedia, 'track.mp3'), Buffer.from('audio-data'));

      const failingFetch = vi.fn(async () => {
        return new Response('Access Denied', { status: 403, statusText: 'Forbidden' });
      }) as unknown as typeof fetch;

      await expect(
        pushMediaToR2(tmpMedia, 'personal', testConfig, { fetchImpl: failingFetch })
      ).rejects.toThrow(/R2 upload failed.*HTTP 403 Forbidden/);

      // Manifest should NOT have been created on failure
      await expect(fs.access(path.join(tmpMedia, MEDIA_MANIFEST_FILENAME))).rejects.toThrow();
    } finally {
      await fs.rm(tmpMedia, { recursive: true, force: true });
    }
  });

  it('handles missing and empty media/ directories gracefully', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-r2-empty-'));
    const missingDir = path.join(tmpRoot, 'does-not-exist');
    const emptyDir = path.join(tmpRoot, 'empty-media');
    try {
      await fs.mkdir(emptyDir, { recursive: true });

      const missingPlan = await planMediaSync(missingDir, 'personal');
      expect(missingPlan.toUpload).toEqual([]);
      expect(missingPlan.unchanged).toEqual([]);
      expect(missingPlan.deleted).toEqual([]);

      const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;

      const dryMissing = await pushMediaToR2(missingDir, 'personal', testConfig, {
        dryRun: true,
        fetchImpl: mockFetch,
      });
      expect(dryMissing.uploaded).toEqual([]);
      expect(dryMissing.plan.toUpload).toEqual([]);
      expect(mockFetch).not.toHaveBeenCalled();

      const emptyPush = await pushMediaToR2(emptyDir, 'personal', testConfig, {
        fetchImpl: mockFetch,
      });
      expect(emptyPush.uploaded).toEqual([]);
      expect(emptyPush.manifest?.files).toEqual({});
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('QA Front 4 — Archive tarball round-trip integrity', () => {
  it('extracts .tar.gz with tar -xzf and verifies every file SHA-256 against archive-manifest.json', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-archive-'));
    const outRoot = path.join(tmpRoot, 'dist');
    const archiveDir = path.join(tmpRoot, 'archives');
    const extractDir = path.join(tmpRoot, 'extracted');

    try {
      const results = await buildAllPortals({
        contentRoot: EXAMPLES_CONTENT,
        outRoot,
        portalId: 'sister-shroomy',
      });
      expect(results).toHaveLength(1);

      const archived = await archivePortalOutput(results[0].outDir, 'sister-shroomy', archiveDir);
      expect(archived.tarballPath).not.toBeNull();
      expect(archived.manifest.fileCount).toBeGreaterThan(0);

      await fs.mkdir(extractDir, { recursive: true });
      await execFileAsync('tar', ['-xzf', archived.tarballPath!, '-C', extractDir]);

      const snapshotName = path.basename(archived.snapshotDir);
      const extractedSnapshotDir = path.join(extractDir, snapshotName);
      const extractedManifestRaw = await fs.readFile(
        path.join(extractedSnapshotDir, ARCHIVE_MANIFEST_FILENAME),
        'utf8'
      );
      const extractedManifest = JSON.parse(extractedManifestRaw) as ArchiveManifest;

      expect(extractedManifest.portalId).toBe('sister-shroomy');
      expect(extractedManifest.fileCount).toBe(extractedManifest.files.length);
      expect(extractedManifest.files.length).toBeGreaterThan(0);

      let recomputedTotalBytes = 0;
      for (const entry of extractedManifest.files) {
        const extractedFilePath = path.join(extractedSnapshotDir, entry.path);
        const bytes = await fs.readFile(extractedFilePath);
        recomputedTotalBytes += bytes.byteLength;
        expect(bytes.byteLength).toBe(entry.size);
        expect(sha256(bytes)).toBe(entry.sha256);
      }

      expect(recomputedTotalBytes).toBe(extractedManifest.totalBytes);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  }, 30_000);
});
