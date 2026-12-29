import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_ENTRY = path.join(REPO_ROOT, 'dist-engine', 'cli', 'index.js');
const EXAMPLES_CONTENT = path.join(REPO_ROOT, 'examples', 'content');

const PERSONAL_PORT = 14573;
const SISTER_SHROOMY_PORT = 14574;

interface RawHttpResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function rawHttpGet(port: number, rawPath: string): Promise<RawHttpResponse> {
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
  getLogs: () => { stdout: string; stderr: string },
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
        const logs = getLogs();
        throw new Error(
          `didxa dev exited prematurely (code=${String(exitCode)}, signal=${String(exitSignal)})\nstdout:\n${logs.stdout}\nstderr:\n${logs.stderr}`
        );
      }
      const ready = await Promise.all(
        ports.map(async (port) => {
          try {
            const res = await rawHttpGet(port, '/');
            return res.statusCode === 200;
          } catch {
            return false;
          }
        })
      );
      if (ready.every(Boolean)) {
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    const logs = getLogs();
    throw new Error(
      `Timed out waiting for didxa dev ports [${ports.join(', ')}]\nstdout:\n${logs.stdout}\nstderr:\n${logs.stderr}`
    );
  } finally {
    child.off('exit', onExit);
  }
}

async function terminateChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  await new Promise<void>((resolve) => {
    const forceKillTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore if already exited
      }
    }, 3_000);

    child.once('exit', () => {
      clearTimeout(forceKillTimer);
      resolve();
    });

    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(forceKillTimer);
      resolve();
    }
  });
}

interface DevServerContext {
  child: ChildProcess;
  tmpOut: string;
  getLogs: () => { stdout: string; stderr: string };
}

async function withDevServer(fn: (ctx: DevServerContext) => Promise<void>): Promise<void> {
  const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-qa-wave3-http-'));
  const child = spawn(
    process.execPath,
    [
      CLI_ENTRY,
      'dev',
      '--content',
      EXAMPLES_CONTENT,
      '--out',
      tmpOut,
      '--port',
      String(PERSONAL_PORT),
    ],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  const getLogs = () => ({ stdout, stderr });

  try {
    await waitForPorts([PERSONAL_PORT, SISTER_SHROOMY_PORT], child, getLogs);
    await fn({ child, tmpOut, getLogs });
  } finally {
    await terminateChild(child);
    await fs.rm(tmpOut, { recursive: true, force: true });
  }
}

describe('Wave 3 Front 3 — Live didxa dev HTTP Concurrency & Chaos Stress QA', () => {
  it('handles a 100-request concurrent burst across both portals with accurate status codes and MIME types', async () => {
    await withDevServer(async ({ child, getLogs }) => {
      interface BurstTarget {
        port: number;
        route: string;
        expectedStatus: 200 | 404;
        expectedContentType: string;
        expectedBodySubstring?: string;
      }

      const roomRes = await fetch(`http://localhost:${SISTER_SHROOMY_PORT}/rooms/prayer-room/`);
      const roomHtml = await roomRes.text();
      const islandRoute =
        roomHtml.match(/(\/assets\/islands\/prayer-room\/index-[A-Za-z0-9_-]+\.js)/)?.[1] ??
        '/assets/islands/prayer-room/index.js';

      const validRoutes: BurstTarget[] = [
        // personal (14573)
        {
          port: PERSONAL_PORT,
          route: '/',
          expectedStatus: 200,
          expectedContentType: 'text/html',
        },
        {
          port: PERSONAL_PORT,
          route: '/essays/why-self-owned-publishing/',
          expectedStatus: 200,
          expectedContentType: 'text/html',
        },
        {
          port: PERSONAL_PORT,
          route: '/assets/theme.css',
          expectedStatus: 200,
          expectedContentType: 'text/css',
        },
        {
          port: PERSONAL_PORT,
          route: '/feed.xml',
          expectedStatus: 200,
          expectedContentType: 'application/xml',
        },
        {
          port: PERSONAL_PORT,
          route: '/feed.json',
          expectedStatus: 200,
          expectedContentType: 'application/json',
        },
        {
          port: PERSONAL_PORT,
          route: '/sitemap.xml',
          expectedStatus: 200,
          expectedContentType: 'application/xml',
        },
        // sister-shroomy (14574)
        {
          port: SISTER_SHROOMY_PORT,
          route: '/',
          expectedStatus: 200,
          expectedContentType: 'text/html',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: '/rooms/prayer-room/',
          expectedStatus: 200,
          expectedContentType: 'text/html',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: islandRoute,
          expectedStatus: 200,
          expectedContentType: 'text/javascript',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: '/assets/theme.css',
          expectedStatus: 200,
          expectedContentType: 'text/css',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: '/feed.xml',
          expectedStatus: 200,
          expectedContentType: 'application/xml',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: '/feed.json',
          expectedStatus: 200,
          expectedContentType: 'application/json',
        },
        {
          port: SISTER_SHROOMY_PORT,
          route: '/sitemap.xml',
          expectedStatus: 200,
          expectedContentType: 'application/xml',
        },
      ];

      // Build exactly 100 concurrent requests: 80 valid across all target routes + 20 missing routes
      const requests: BurstTarget[] = [];
      for (let i = 0; i < 80; i++) {
        requests.push(validRoutes[i % validRoutes.length]);
      }
      for (let i = 0; i < 20; i++) {
        requests.push({
          port: i % 2 === 0 ? PERSONAL_PORT : SISTER_SHROOMY_PORT,
          route: `/missing-${i}/`,
          expectedStatus: 404,
          expectedContentType: 'text/html',
          expectedBodySubstring: 'Page Not Found',
        });
      }

      expect(requests).toHaveLength(100);

      const results = await Promise.all(
        requests.map(async (target) => {
          const url = `http://localhost:${target.port}${target.route}`;
          const res = await fetch(url);
          const body = await res.text();
          return {
            target,
            url,
            status: res.status,
            contentType: res.headers.get('content-type') ?? '',
            body,
          };
        })
      );

      for (const result of results) {
        expect(result.status, `Unexpected status for ${result.url}`).toBe(
          result.target.expectedStatus
        );
        expect(
          result.contentType,
          `Unexpected Content-Type for ${result.url}`
        ).toContain(result.target.expectedContentType);
        expect(result.body.length, `Empty body for ${result.url}`).toBeGreaterThan(0);

        if (result.target.expectedBodySubstring) {
          expect(
            result.body,
            `Expected themed 404 HTML for ${result.url}`
          ).toContain(result.target.expectedBodySubstring);
        }
      }

      // Confirm process stayed alive with no uncaught errors or unhandled rejections
      expect(child.exitCode).toBeNull();
      const { stderr } = getLogs();
      expect(stderr).not.toMatch(/UnhandledPromiseRejection|ERR_UNHANDLED_REJECTION|TypeError|URIError/i);
    });
  }, 30_000);

  it('survives adversarial HTTP probes without crashing or leaking files', async () => {
    await withDevServer(async ({ child, getLogs }) => {
      const packageJsonContent = await fs.readFile(path.join(REPO_ROOT, 'package.json'), 'utf8');
      const leakMarkers = ['"devDependencies"', '"build:engine"', '"didxa"'];
      for (const marker of leakMarkers) {
        expect(packageJsonContent).toContain(marker);
      }

      // 1. Malformed percent-encoding -> HTTP 400
      for (const port of [PERSONAL_PORT, SISTER_SHROOMY_PORT]) {
        for (const malformedPath of ['/%E0%A4%A', '/%2']) {
          const res = await rawHttpGet(port, malformedPath);
          expect(res.statusCode, `Expected 400 for ${malformedPath} on port ${port}`).toBe(400);
        }
      }

      // 2. Null-byte paths -> 400/403/404, server stays alive
      for (const port of [PERSONAL_PORT, SISTER_SHROOMY_PORT]) {
        for (const nullPath of ['/%00', '/index.html%00.png']) {
          const res = await rawHttpGet(port, nullPath);
          expect(
            [400, 403, 404],
            `Expected 400/403/404 for ${nullPath} on port ${port}`
          ).toContain(res.statusCode);
        }
      }

      // 3. Double-encoded & backslash traversal -> 403/404, never leaks package.json
      const traversalPaths = [
        '/%2e%2e/%2e%2e/package.json',
        '/%2e%2e/%2e%2e/%2e%2e/%2e%2e/package.json',
        '/%252e%252e/%252e%252e/package.json',
        '/\\..\\..\\package.json',
      ];
      for (const port of [PERSONAL_PORT, SISTER_SHROOMY_PORT]) {
        for (const traversalPath of traversalPaths) {
          const res = await rawHttpGet(port, traversalPath);
          expect(
            [403, 404],
            `Expected 403/404 for ${traversalPath} on port ${port}`
          ).toContain(res.statusCode);
          for (const marker of leakMarkers) {
            expect(
              res.body,
              `Response leaked package.json marker ${marker} for ${traversalPath}`
            ).not.toContain(marker);
          }
        }
      }

      // 4. 4 KB very long URL path -> 404/414, server stays alive
      const longFlatPath = '/' + 'a'.repeat(4096);
      const longSegmentedPath = '/' + Array.from({ length: 64 }, () => 'segment0'.repeat(8)).join('/');
      for (const port of [PERSONAL_PORT, SISTER_SHROOMY_PORT]) {
        for (const longPath of [longFlatPath, longSegmentedPath]) {
          const res = await rawHttpGet(port, longPath);
          expect(
            [404, 414],
            `Expected 404/414 for ${longPath.length}-byte path on port ${port}`
          ).toContain(res.statusCode);
        }
      }

      // 5. Final liveness check: GET http://localhost:14573/ must return HTTP 200
      const livenessRes = await fetch(`http://localhost:${PERSONAL_PORT}/`);
      expect(livenessRes.status).toBe(200);
      expect(livenessRes.headers.get('content-type') ?? '').toContain('text/html');
      const livenessHtml = await livenessRes.text();
      expect(livenessHtml.length).toBeGreaterThan(0);

      // Confirm child process is still running cleanly with no unhandled rejections
      expect(child.exitCode).toBeNull();
      const { stderr } = getLogs();
      expect(stderr).not.toMatch(/UnhandledPromiseRejection|ERR_UNHANDLED_REJECTION|TypeError|URIError/i);
    });
  }, 30_000);
});
