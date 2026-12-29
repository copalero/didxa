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
import {
  MEDIA_MANIFEST_FILENAME,
  getMediaContentType,
  planMediaSync,
  pushMediaToR2,
  resolveMediaUrl,
  signAwsV4Put,
  type MediaManifest,
  type R2Config,
} from '../src/media/r2.js';
import { renderDocumentPage, renderListingPage } from '../src/render/layouts.js';
import { generateFontsCss, loadPortalLayoutOverrides } from '../src/render/theme.js';
import type { CompiledDocument, PortalConfig } from '../src/types.js';

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function makeRepoTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(REPO_ROOT, prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function sha256(buf: Buffer | Uint8Array | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function rfc3986Encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Independent reference AWS SigV4 PUT signature calculator strictly following
 * AWS Signature Version 4 specification (ASCII code-point sorting for query params).
 */
function referenceAwsV4Signature(params: {
  url: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadSha256: string;
  contentType: string;
  region?: string;
  service?: string;
  now: Date;
}): string {
  const parsed = new URL(params.url);
  const iso = params.now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = iso.slice(0, 8);
  const region = params.region ?? 'auto';
  const service = params.service ?? 's3';

  const canonicalUri =
    parsed.pathname === '/'
      ? '/'
      : parsed.pathname
          .split('/')
          .map((seg) => rfc3986Encode(decodeURIComponent(seg)))
          .join('/');

  // AWS SigV4 requires sorting by character code point (byte order), NOT localeCompare.
  const queryPairs = Array.from(parsed.searchParams.entries())
    .map(([k, v]) => [rfc3986Encode(k), rfc3986Encode(v)] as const)
    .sort(([aK, aV], [bK, bV]) => {
      if (aK !== bK) return aK < bK ? -1 : 1;
      if (aV !== bV) return aV < bV ? -1 : 1;
      return 0;
    });
  const canonicalQueryString = queryPairs.map(([k, v]) => `${k}=${v}`).join('&');

  const headerEntries: Array<[string, string]> = [
    ['content-type', params.contentType.trim()],
    ['host', parsed.host],
    ['x-amz-content-sha256', params.payloadSha256],
    ['x-amz-date', iso],
  ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerEntries.map(([k]) => k).join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    params.payloadSha256,
  ].join('\n');

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', iso, scope, sha256(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');

  return crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
}

function extractSignature(authorizationHeader: string): string {
  const match = authorizationHeader.match(/Signature=([0-9a-f]{64})$/);
  if (!match) {
    throw new Error(`Unexpected Authorization header format: ${authorizationHeader}`);
  }
  return match[1];
}

function makePortal(overrides: Partial<PortalConfig> = {}): PortalConfig {
  return {
    id: 'qa-portal',
    title: 'QA Portal',
    tagline: 'Adversarial testing portal',
    description: 'Testing theme overrides and font generation.',
    baseUrl: 'https://qa.example.org',
    language: 'en',
    colorScheme: 'auto',
    ...overrides,
  };
}

function makeDoc(overrides: Partial<CompiledDocument> = {}): CompiledDocument {
  return {
    portalId: 'qa-portal',
    sourcePath: '/tmp/doc.md',
    frontmatter: {
      title: 'Test Document',
      kind: 'essay',
      slug: 'test-document',
      summary: 'A summary for QA.',
      publishedAt: '2026-12-29',
      ...overrides.frontmatter,
    },
    url: '/essays/test-document/',
    html: '<p>Hello adversarial QA.</p>',
    plainText: 'Hello adversarial QA.',
    wordCount: 3,
    readingTimeMinutes: 1,
    ...overrides,
  };
}

describe('1. R2 SigV4 & Media Edge Cases (src/media/r2.ts)', () => {
  const baseConfig: R2Config = {
    accountId: 'acc999888',
    bucket: 'didxa-qa-media',
    accessKeyId: 'AKIAQATESTKEY1234567',
    secretAccessKey: 'superSecretKey/With+Special=Chars999',
    publicBaseUrl: 'https://media.qa.example.org',
  };

  describe('SigV4 determinism & sensitivity', () => {
    const fixedDate = new Date('2026-12-29T16:30:00.000Z');
    const baseParams = {
      url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/audio/sample.mp3?z=last&a=first',
      accessKeyId: baseConfig.accessKeyId,
      secretAccessKey: baseConfig.secretAccessKey,
      payloadSha256: sha256('payload-v1'),
      contentType: 'audio/mpeg',
      contentLength: 10,
      now: fixedDate,
    };

    it('produces byte-for-byte identical headers and signatures for identical inputs', () => {
      const first = signAwsV4Put(baseParams);
      const second = signAwsV4Put({ ...baseParams, now: new Date(fixedDate.getTime()) });
      expect(second).toEqual(first);
    });

    it('changes signature when secretAccessKey, payloadSha256, contentType, or query params mutate', () => {
      const baseSig = extractSignature(signAwsV4Put(baseParams).Authorization);

      const diffSecret = extractSignature(
        signAwsV4Put({ ...baseParams, secretAccessKey: `${baseParams.secretAccessKey}x` })
          .Authorization
      );
      const diffPayload = extractSignature(
        signAwsV4Put({ ...baseParams, payloadSha256: sha256('payload-v2') }).Authorization
      );
      const diffContentType = extractSignature(
        signAwsV4Put({ ...baseParams, contentType: 'audio/ogg' }).Authorization
      );
      const diffQueryValue = extractSignature(
        signAwsV4Put({
          ...baseParams,
          url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/audio/sample.mp3?z=changed&a=first',
        }).Authorization
      );
      const addedQueryParam = extractSignature(
        signAwsV4Put({
          ...baseParams,
          url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/audio/sample.mp3?z=last&a=first&extra=1',
        }).Authorization
      );

      expect(diffSecret).not.toBe(baseSig);
      expect(diffPayload).not.toBe(baseSig);
      expect(diffContentType).not.toBe(baseSig);
      expect(diffQueryValue).not.toBe(baseSig);
      expect(addedQueryParam).not.toBe(baseSig);
    });

    it('canonicalizes reordered query parameters to the same signature', () => {
      const sigOrder1 = extractSignature(
        signAwsV4Put({
          ...baseParams,
          url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/file.mp3?b=2&a=1',
        }).Authorization
      );
      const sigOrder2 = extractSignature(
        signAwsV4Put({
          ...baseParams,
          url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/file.mp3?a=1&b=2',
        }).Authorization
      );
      expect(sigOrder1).toBe(sigOrder2);
    });

    it('ADVERSARIAL: sorts mixed-case query parameters by ASCII code point (B < a), not localeCompare', () => {
      // Per AWS SigV4 spec, canonical query parameters MUST be sorted by character code
      // (UTF-8 byte order): 'B' (0x42) MUST come before 'a' (0x61).
      // localeCompare sorts 'a' before 'B' in en-US locales, producing an invalid signature.
      const url =
        'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/file.mp3?a=1&B=2';
      const actualSig = extractSignature(
        signAwsV4Put({
          ...baseParams,
          url,
        }).Authorization
      );
      const expectedSig = referenceAwsV4Signature({
        ...baseParams,
        url,
      });

      expect(actualSig).toBe(expectedSig);
    });
  });

  describe('Special RFC 3986 filename characters', () => {
    it('pushes files with RFC 3986 reserved/sub-delim characters and computes matching SigV4 signatures', async () => {
      const mediaDir = await makeTempDir('didxa-r2-rfc3986-');
      const specialNames = [
        "song (live)+v2's~final.mp3",
        'track#1.ogg',
        'file%20name.wav',
      ];

      for (const name of specialNames) {
        await fs.writeFile(path.join(mediaDir, name), Buffer.from(`bytes-for-${name}`));
      }

      const calls: Array<{ url: string; headers: Record<string, string>; body: Buffer }> = [];
      const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({
          url: String(input),
          headers: (init?.headers ?? {}) as Record<string, string>,
          body: Buffer.from(init?.body as Uint8Array),
        });
        return new Response(null, { status: 200, statusText: 'OK' });
      }) as unknown as typeof fetch;

      const result = await pushMediaToR2(mediaDir, 'portal-special', baseConfig, {
        fetchImpl: mockFetch,
      });

      expect(result.uploaded).toHaveLength(3);
      expect(calls).toHaveLength(3);

      // Verify track#1.ogg has '#' percent-encoded so it is NOT parsed as a URL fragment
      const hashCall = calls.find((c) => c.url.includes('track'));
      expect(hashCall?.url).toContain('track%231.ogg');
      expect(new URL(hashCall!.url).hash).toBe('');

      // Verify file%20name.wav is double-encoded to %2520 so the literal "%20" survives
      const pctCall = calls.find((c) => c.url.includes('file'));
      expect(pctCall?.url).toContain('file%2520name.wav');

      // Verify song (live)+v2's~final.mp3 has '+' encoded as %2B and spaces as %20
      const songCall = calls.find((c) => c.url.includes('song'));
      expect(songCall?.url).toContain('song%20');
      expect(songCall?.url).toContain('%2Bv2');
      expect(songCall?.url).toContain('~final.mp3');

      // Verify resolveMediaUrl matches public URLs cleanly
      expect(
        resolveMediaUrl(baseConfig.publicBaseUrl, 'portal-special', 'track#1.ogg')
      ).toBe('https://media.qa.example.org/portal-special/track%231.ogg');
      expect(
        resolveMediaUrl(baseConfig.publicBaseUrl, 'portal-special', 'file%20name.wav')
      ).toBe('https://media.qa.example.org/portal-special/file%2520name.wav');
    });

    it('ADVERSARIAL: signAwsV4Put should not crash with URIError when URL pathname contains a literal unencoded %', () => {
      // WHATWG new URL() accepts literal '%' in pathnames (e.g. "100%_complete.mp3" or "file%ZZname.wav"),
      // so calling decodeURIComponent(segment) without guarding throws URIError: URI malformed.
      expect(() =>
        signAwsV4Put({
          url: 'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/portal/100%_complete.mp3',
          accessKeyId: baseConfig.accessKeyId,
          secretAccessKey: baseConfig.secretAccessKey,
          payloadSha256: sha256('pct-bytes'),
          contentType: 'audio/mpeg',
          now: new Date('2026-12-29T16:30:00.000Z'),
        })
      ).not.toThrow();
    });

    it('matches independent RFC 3986 SigV4 signature for paths with parens, apostrophes, pluses, and percent-encoded literals', () => {
      const fixedDate = new Date('2026-12-29T16:30:00.000Z');
      const urls = [
        "https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/p/song%20(live)%2Bv2's~final.mp3",
        'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/p/track%231.ogg',
        'https://acc999888.r2.cloudflarestorage.com/didxa-qa-media/p/file%2520name.wav',
      ];

      for (const url of urls) {
        const params = {
          url,
          accessKeyId: baseConfig.accessKeyId,
          secretAccessKey: baseConfig.secretAccessKey,
          payloadSha256: sha256(url),
          contentType: 'application/octet-stream',
          now: fixedDate,
        };
        const actual = extractSignature(signAwsV4Put(params).Authorization);
        const expected = referenceAwsV4Signature(params);
        expect(actual).toBe(expected);
      }
    });
  });

  describe('Uppercase and unknown extensions', () => {
    it('maps uppercase and mixed-case known extensions to exact MIME types', () => {
      expect(getMediaContentType('AUDIO/TRACK.MP3')).toBe('audio/mpeg');
      expect(getMediaContentType('COVER.PNG')).toBe('image/png');
      expect(getMediaContentType('scene/ALTAR.GLB')).toBe('model/gltf-binary');
      expect(getMediaContentType('photo.AvIf')).toBe('image/avif');
      expect(getMediaContentType('clip.Mp4')).toBe('video/mp4');
      expect(getMediaContentType('voice.OGG')).toBe('audio/ogg');
      expect(getMediaContentType('raw.WAV')).toBe('audio/wav');
    });

    it('falls back to application/octet-stream for unknown or missing extensions', () => {
      expect(getMediaContentType('archive/mystery.xyz')).toBe('application/octet-stream');
      expect(getMediaContentType('data/blob.UNKNOWN')).toBe('application/octet-stream');
      expect(getMediaContentType('README')).toBe('application/octet-stream');
      expect(getMediaContentType('.hiddenfile')).toBe('application/octet-stream');
    });
  });

  describe('Custom endpoint override with trailing slash', () => {
    it('strips single and multiple trailing slashes from custom endpoint without double slashes in PUT URL', async () => {
      const mediaDir = await makeTempDir('didxa-r2-endpoint-');
      await fs.writeFile(path.join(mediaDir, 'clip.mp3'), Buffer.from('mp3-data'));

      const capturedUrls: string[] = [];
      const mockFetch = vi.fn(async (input: string | URL | Request) => {
        capturedUrls.push(String(input));
        return new Response(null, { status: 200, statusText: 'OK' });
      }) as unknown as typeof fetch;

      await pushMediaToR2(
        mediaDir,
        'my-portal',
        {
          ...baseConfig,
          endpoint: 'https://custom.r2.local/',
        },
        { fetchImpl: mockFetch }
      );

      expect(capturedUrls).toEqual(['https://custom.r2.local/didxa-qa-media/my-portal/clip.mp3']);

      // Also test multiple trailing slashes
      const mediaDir2 = await makeTempDir('didxa-r2-endpoint-multi-');
      await fs.writeFile(path.join(mediaDir2, 'clip.mp3'), Buffer.from('mp3-data'));
      capturedUrls.length = 0;

      await pushMediaToR2(
        mediaDir2,
        'my-portal',
        {
          ...baseConfig,
          endpoint: 'https://custom.r2.local///',
        },
        { fetchImpl: mockFetch }
      );

      expect(capturedUrls).toEqual(['https://custom.r2.local/didxa-qa-media/my-portal/clip.mp3']);
    });
  });

  describe('Corrupted media-manifest.json behavior', () => {
    it('throws on syntactically invalid JSON in media-manifest.json', async () => {
      const mediaDir = await makeTempDir('didxa-r2-corrupt-json-');
      await fs.writeFile(path.join(mediaDir, 'test.png'), Buffer.from('png'));
      await fs.writeFile(path.join(mediaDir, MEDIA_MANIFEST_FILENAME), '{not-valid-json', 'utf8');

      const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;

      await expect(
        pushMediaToR2(mediaDir, 'portal-x', baseConfig, { fetchImpl: mockFetch })
      ).rejects.toThrow();
    });

    it('ADVERSARIAL: corrupted manifest with non-object "files" (e.g. string) must not emit bogus character-index deleted keys', async () => {
      const mediaDir = await makeTempDir('didxa-r2-corrupt-shape-');
      await fs.writeFile(path.join(mediaDir, 'test.png'), Buffer.from('png'));
      await fs.writeFile(
        path.join(mediaDir, MEDIA_MANIFEST_FILENAME),
        JSON.stringify({ portalId: 'portal-x', updatedAt: '2026-01-01', files: 'corrupt' }),
        'utf8'
      );

      const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
      await expect(
        pushMediaToR2(mediaDir, 'portal-x', baseConfig, {
          dryRun: true,
          fetchImpl: mockFetch,
        })
      ).rejects.toThrow(/Invalid media manifest/i);

      const directPlan = await planMediaSync(mediaDir, 'portal-x', {
        portalId: 'portal-x',
        updatedAt: '2026-01-01',
        files: 'corrupt' as any,
      });
      expect(directPlan.deleted).toEqual([]);
    });

    it('handles valid JSON null in media-manifest.json without crashing', async () => {
      const mediaDir = await makeTempDir('didxa-r2-null-manifest-');
      await fs.writeFile(path.join(mediaDir, 'test.png'), Buffer.from('png'));
      await fs.writeFile(path.join(mediaDir, MEDIA_MANIFEST_FILENAME), 'null', 'utf8');

      const plan = await planMediaSync(mediaDir, 'portal-x', null);
      expect(plan.toUpload).toHaveLength(1);
      expect(plan.deleted).toEqual([]);

      const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
      const result = await pushMediaToR2(mediaDir, 'portal-x', baseConfig, {
        fetchImpl: mockFetch,
      });
      expect(result.uploaded).toHaveLength(1);
    });
  });

  describe('Large binary upload (~512 KB random buffer) SHA-256 integrity', () => {
    it('uploads a 512 KB random buffer with exact SHA-256 and Content-Length integrity and skips on re-push', async () => {
      const mediaDir = await makeTempDir('didxa-r2-large-');
      const payload = crypto.randomBytes(512 * 1024); // 524,288 bytes
      const expectedSha = sha256(payload);

      await fs.mkdir(path.join(mediaDir, 'models'), { recursive: true });
      await fs.writeFile(path.join(mediaDir, 'models', 'sanctuary.glb'), payload);

      let uploadedBody: Buffer | null = null;
      let uploadedHeaders: Record<string, string> = {};

      const mockFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        uploadedBody = Buffer.from(init?.body as Uint8Array);
        uploadedHeaders = (init?.headers ?? {}) as Record<string, string>;
        return new Response(null, { status: 200, statusText: 'OK' });
      }) as unknown as typeof fetch;

      const firstPush = await pushMediaToR2(mediaDir, 'shroomy', baseConfig, {
        fetchImpl: mockFetch,
      });

      expect(firstPush.uploaded).toHaveLength(1);
      expect(uploadedBody).not.toBeNull();
      expect(uploadedBody!.byteLength).toBe(512 * 1024);
      expect(sha256(uploadedBody!)).toBe(expectedSha);
      expect(uploadedHeaders['x-amz-content-sha256']).toBe(expectedSha);
      expect(uploadedHeaders['Content-Length']).toBe(String(512 * 1024));
      expect(uploadedHeaders['Content-Type']).toBe('model/gltf-binary');

      const manifestRaw = await fs.readFile(firstPush.manifestPath, 'utf8');
      const savedManifest = JSON.parse(manifestRaw) as MediaManifest;
      expect(savedManifest.files['shroomy/models/sanctuary.glb'].sha256).toBe(expectedSha);
      expect(savedManifest.files['shroomy/models/sanctuary.glb'].size).toBe(512 * 1024);

      // Re-pushing immediately must detect unchanged SHA-256 and make zero PUT requests
      const secondPush = await pushMediaToR2(mediaDir, 'shroomy', baseConfig, {
        fetchImpl: mockFetch,
      });
      expect(secondPush.uploaded).toHaveLength(0);
      expect(secondPush.unchanged).toHaveLength(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});

describe('2. Theme & Font Adversarial Cases (src/render/theme.ts & layouts.tsx)', () => {
  describe('Unusual .woff2 filenames and ignored files', () => {
    it('handles Variable, spaced, ExtraBoldItalic, numeric-weight, and uppercase .WOFF2 files while ignoring non-woff2 files', async () => {
      const fontsDir = await makeTempDir('didxa-qa-fonts-');
      await Promise.all([
        fs.writeFile(path.join(fontsDir, 'Inter-Variable.woff2'), ''),
        fs.writeFile(path.join(fontsDir, 'My Font Regular.woff2'), ''),
        fs.writeFile(path.join(fontsDir, 'Font-ExtraBoldItalic.woff2'), ''),
        fs.writeFile(path.join(fontsDir, 'Font-100.woff2'), ''),
        fs.writeFile(path.join(fontsDir, 'Display-Bold.WOFF2'), ''),
        fs.writeFile(path.join(fontsDir, 'README.txt'), 'not a font'),
        fs.writeFile(path.join(fontsDir, 'legacy.ttf'), 'ttf bytes'),
        fs.mkdir(path.join(fontsDir, 'fake-dir.woff2')),
      ]);

      const css = await generateFontsCss(fontsDir);

      // Non-woff2 files and directories ending in .woff2 must be ignored
      expect(css).not.toContain('README.txt');
      expect(css).not.toContain('legacy.ttf');
      expect(css).not.toContain('fake-dir.woff2');

      // My Font Regular.woff2 — spaces must be percent-encoded inside quoted url(...)
      expect(css).toContain("src: url('/assets/fonts/My%20Font%20Regular.woff2') format('woff2');");

      // Font-ExtraBoldItalic.woff2 -> family 'Font', weight 800, style italic
      expect(css).toContain(
        [
          '@font-face {',
          "  font-family: 'Font';",
          "  src: url('/assets/fonts/Font-ExtraBoldItalic.woff2') format('woff2');",
          '  font-weight: 800;',
          '  font-style: italic;',
          '  font-display: swap;',
          '}',
        ].join('\n')
      );

      // Font-100.woff2 -> family 'Font', weight 100, style normal
      expect(css).toContain(
        [
          '@font-face {',
          "  font-family: 'Font';",
          "  src: url('/assets/fonts/Font-100.woff2') format('woff2');",
          '  font-weight: 100;',
          '  font-style: normal;',
          '  font-display: swap;',
          '}',
        ].join('\n')
      );

      // Display-Bold.WOFF2 (uppercase extension)
      expect(css).toContain(
        [
          '@font-face {',
          "  font-family: 'Display';",
          "  src: url('/assets/fonts/Display-Bold.WOFF2') format('woff2');",
          '  font-weight: 700;',
          '  font-style: normal;',
          '  font-display: swap;',
          '}',
        ].join('\n')
      );

      // Inter-Variable.woff2 is emitted cleanly
      expect(css).toContain("src: url('/assets/fonts/Inter-Variable.woff2') format('woff2');");
    });
  });

  describe('Partial theme/layouts override modules', () => {
    it('uses custom renderDocumentPage and falls back cleanly to default renderListingPage when only renderDocumentPage is exported', async () => {
      const portalDir = await makeRepoTempDir('.tmp-qa-partial-doc-');
      await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'theme', 'layouts.mjs'),
        `export function renderDocumentPage(portal, doc) {
          return '<!doctype html><div data-custom-doc="only">' + portal.id + ':' + doc.frontmatter.title + '</div>';
        }\n`,
        'utf8'
      );

      const overrides = await loadPortalLayoutOverrides(portalDir);
      expect(overrides).not.toBeNull();
      expect(typeof overrides?.renderDocumentPage).toBe('function');
      expect(overrides?.renderListingPage).toBeUndefined();

      const portal = makePortal();
      const doc = makeDoc();

      const docHtml = renderDocumentPage(portal, doc, false, false, overrides);
      expect(docHtml).toContain('data-custom-doc="only"');
      expect(docHtml).toContain('qa-portal:Test Document');

      // renderListingPage must cleanly fall back to default Didxa layout
      const listingHtml = renderListingPage(
        portal,
        'Essays',
        'All essays',
        '/essays/',
        [doc],
        false,
        false,
        overrides
      );
      expect(listingHtml).toContain('<ul class="dx-list">');
      expect(listingHtml).toContain('Test Document');
      expect(listingHtml).toContain('Built with <a href="https://github.com/copalero/didxa">Didxa</a>');
    });

    it('uses custom renderListingPage and falls back cleanly to default renderDocumentPage when only renderListingPage is exported', async () => {
      const portalDir = await makeRepoTempDir('.tmp-qa-partial-list-');
      await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'theme', 'layouts.mjs'),
        `export function renderListingPage(portal, title, intro, canonicalPath, docs) {
          return '<!doctype html><section data-custom-list="only">' + title + ':' + docs.length + '</section>';
        }\n`,
        'utf8'
      );

      const overrides = await loadPortalLayoutOverrides(portalDir);
      expect(overrides).not.toBeNull();
      expect(overrides?.renderDocumentPage).toBeUndefined();
      expect(typeof overrides?.renderListingPage).toBe('function');

      const portal = makePortal();
      const doc = makeDoc();

      const listingHtml = renderListingPage(
        portal,
        'Archive',
        'All entries',
        '/archive/',
        [doc],
        false,
        false,
        overrides
      );
      expect(listingHtml).toContain('data-custom-list="only"');
      expect(listingHtml).toContain('Archive:1');

      // renderDocumentPage must cleanly fall back to default Didxa layout
      const docHtml = renderDocumentPage(portal, doc, false, false, overrides);
      expect(docHtml).toContain('<article class="dx-prose">');
      expect(docHtml).toContain('<h1>Test Document</h1>');
    });

    it('returns null when theme/layouts module exports neither renderDocumentPage nor renderListingPage', async () => {
      const portalDir = await makeRepoTempDir('.tmp-qa-empty-layouts-');
      await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'theme', 'layouts.mjs'),
        `export const helper = () => 'not a layout';\nexport default { unrelated: true };\n`,
        'utf8'
      );

      const overrides = await loadPortalLayoutOverrides(portalDir);
      expect(overrides).toBeNull();
    });

    it('loads TypeScript theme/layouts.ts partial override cleanly under Vite/Vitest', async () => {
      const portalDir = await makeRepoTempDir('.tmp-qa-ts-layouts-');
      await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });
      await fs.writeFile(
        path.join(portalDir, 'theme', 'layouts.ts'),
        `export function renderDocumentPage(portal: { id: string }, doc: { frontmatter: { slug: string } }): string {
          return '<main data-ts-override="yes">' + portal.id + '/' + doc.frontmatter.slug + '</main>';
        }\n`,
        'utf8'
      );

      const overrides = await loadPortalLayoutOverrides(portalDir);
      expect(overrides).not.toBeNull();
      expect(typeof overrides?.renderDocumentPage).toBe('function');
      expect(overrides?.renderListingPage).toBeUndefined();
    });
  });

  describe('CSS injection & special characters in font filenames', () => {
    it("ADVERSARIAL: single quotes and parentheses in font filenames must not break out of CSS url('...')", async () => {
      const fontsDir = await makeTempDir('didxa-qa-css-url-inject-');
      const maliciousName = "evil');}body{background:red}x.woff2";
      await fs.writeFile(path.join(fontsDir, maliciousName), '');

      const css = await generateFontsCss(fontsDir);

      // Extract the src: url('...') line
      const srcLine = css.split('\n').find((line) => line.trim().startsWith('src:'));
      expect(srcLine).toBeDefined();

      // Inside url('/assets/fonts/...'), there MUST NOT be an unescaped single quote
      // (encodeURIComponent leaves "'" and "(" and ")" unencoded!).
      const urlArgMatch = srcLine!.match(/url\('(.*)'\)\s+format\('woff2'\);$/);
      expect(urlArgMatch).not.toBeNull();
      const insideQuotes = urlArgMatch![1];
      expect(insideQuotes).not.toContain("'");
      expect(insideQuotes).not.toContain(')');
    });

    it("ADVERSARIAL: backslash + single quote in font filename must not break out of font-family: '...'", async () => {
      const fontsDir = await makeTempDir('didxa-qa-css-family-inject-');
      const maliciousName = "Evil\\';}body{color:red}x.woff2";
      await fs.writeFile(path.join(fontsDir, maliciousName), '');

      const css = await generateFontsCss(fontsDir);

      const familyLine = css.split('\n').find((line) => line.trim().startsWith('font-family:'));
      expect(familyLine).toBeDefined();

      // In CSS, `\\'` is an escaped backslash followed by an UNESCAPED closing quote!
      // Proper escaping turns `\` into `\\` BEFORE escaping `'` into `\'`, yielding `\\\'`.
      // An unescaped quote inside the string literal breaks out of font-family and injects `;}body{color:red}`.
      const inner = familyLine!.trim().replace(/^font-family:\s*'/, '').replace(/';$/, '');
      // Check that no unescaped single quote exists in `inner`
      // (an odd number of backslashes before `'` escapes it; an even number leaves `'` unescaped!)
      const hasUnescapedQuote = /(?:^|[^\\])(?:\\\\)*'/.test(inner);
      expect(hasUnescapedQuote).toBe(false);
    });
  });
});

describe('3. Archive Edge Cases (src/archive/snapshot.ts)', () => {
  it('archives nested subdirectories, dotfiles (_redirects, .htaccess, .well-known), and Unicode filenames with exact manifest & tar.gz round-trip', async () => {
    const portalOutDir = await makeTempDir('didxa-qa-archive-src-');
    const archiveDir = await makeTempDir('didxa-qa-archive-dest-');
    const extractDir = await makeTempDir('didxa-qa-archive-extract-');

    const filesToCreate: Record<string, Buffer> = {
      'index.html': Buffer.from('<!doctype html><h1>Home</h1>', 'utf8'),
      '_redirects': Buffer.from('/old/ /new/ 301\n', 'utf8'),
      '.htaccess': Buffer.from('Options -Indexes\n', 'utf8'),
      '.well-known/security.txt': Buffer.from('Contact: mailto:sec@example.org\n', 'utf8'),
      'a/b/c/deep-nested.html': Buffer.from('<p>Deeply nested</p>', 'utf8'),
      'café-naïve.html': Buffer.from('<p>Café naïve — résumé</p>', 'utf8'),
      '日本語/記事.html': Buffer.from('<p>こんにちは世界</p>', 'utf8'),
      'didxazá/ñuu-savi.txt': Buffer.from('Didxazá — Zapotec & Mixtec UTF-8 🍄\n', 'utf8'),
    };

    let expectedTotalBytes = 0;
    const expectedShas: Record<string, { sha256: string; size: number }> = {};

    for (const [relPath, buf] of Object.entries(filesToCreate)) {
      const absPath = path.join(portalOutDir, relPath);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, buf);
      expectedTotalBytes += buf.byteLength;
      expectedShas[relPath] = { sha256: sha256(buf), size: buf.byteLength };
    }

    const result = await archivePortalOutput(portalOutDir, 'linguistics-qa', archiveDir);

    // Verify manifest counts and multi-byte totalBytes
    expect(result.manifest.portalId).toBe('linguistics-qa');
    expect(result.manifest.fileCount).toBe(Object.keys(filesToCreate).length);
    expect(result.manifest.totalBytes).toBe(expectedTotalBytes);
    expect(result.manifest.files).toHaveLength(Object.keys(filesToCreate).length);

    for (const entry of result.manifest.files) {
      expect(expectedShas[entry.path]).toBeDefined();
      expect(entry.sha256).toBe(expectedShas[entry.path].sha256);
      expect(entry.size).toBe(expectedShas[entry.path].size);
    }

    // Verify archive-manifest.json on disk matches returned manifest
    const diskManifest = JSON.parse(
      await fs.readFile(result.manifestPath, 'utf8')
    ) as ArchiveManifest;
    expect(diskManifest).toEqual(result.manifest);

    // Verify .tar.gz was created and extracts cleanly with byte-for-byte integrity
    expect(result.tarballPath).not.toBeNull();
    await execFileAsync('tar', ['-xzf', result.tarballPath!, '-C', extractDir]);

    const snapshotFolderName = path.basename(result.snapshotDir);
    const extractedRoot = path.join(extractDir, snapshotFolderName);

    for (const [relPath, expected] of Object.entries(expectedShas)) {
      const extractedBytes = await fs.readFile(path.join(extractedRoot, relPath));
      expect(extractedBytes.byteLength).toBe(expected.size);
      expect(sha256(extractedBytes)).toBe(expected.sha256);
    }

    // Extracted tarball must also include archive-manifest.json
    const extractedManifest = JSON.parse(
      await fs.readFile(path.join(extractedRoot, ARCHIVE_MANIFEST_FILENAME), 'utf8')
    ) as ArchiveManifest;
    expect(extractedManifest).toEqual(result.manifest);
  });

  it('handles an empty portal output directory cleanly', async () => {
    const portalOutDir = await makeTempDir('didxa-qa-archive-empty-src-');
    const archiveDir = await makeTempDir('didxa-qa-archive-empty-dest-');

    const result = await archivePortalOutput(portalOutDir, 'empty-portal', archiveDir);

    expect(result.manifest.fileCount).toBe(0);
    expect(result.manifest.totalBytes).toBe(0);
    expect(result.manifest.files).toEqual([]);
    expect(result.tarballPath).not.toBeNull();
  });

  it('ADVERSARIAL: symlinks in portalOutDir are copied into snapshotDir & tarball but silently omitted from archive-manifest.json', async () => {
    const portalOutDir = await makeTempDir('didxa-qa-archive-symlink-src-');
    const archiveDir = await makeTempDir('didxa-qa-archive-symlink-dest-');

    const targetContent = Buffer.from('real-file-content', 'utf8');
    await fs.writeFile(path.join(portalOutDir, 'real.txt'), targetContent);
    await fs.symlink('real.txt', path.join(portalOutDir, 'alias.txt'));

    const result = await archivePortalOutput(portalOutDir, 'symlink-portal', archiveDir);

    // Both files exist in snapshotDir, so manifest should account for both or dereference consistently
    const snapshotEntries = await fs.readdir(result.snapshotDir);
    expect(snapshotEntries).toContain('alias.txt');
    expect(result.manifest.files.map((f) => f.path)).toContain('alias.txt');
  });
});
