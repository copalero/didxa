import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { archivePortalOutput } from '../src/archive/snapshot.js';
import {
  MEDIA_MANIFEST_FILENAME,
  planMediaSync,
  pushMediaToR2,
  resolveMediaUrl,
  signAwsV4Put,
  type MediaManifest,
  type R2Config,
} from '../src/media/r2.js';

function sha256(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

describe('R2 media URL resolution & sync planning (ADR-004 / ADR-006)', () => {
  it('formats canonical media URLs cleanly without duplicate slashes', () => {
    expect(
      resolveMediaUrl('https://media.didxa.org/', '/sister-shroomy/', '/audio/prayer-drone.mp3')
    ).toBe('https://media.didxa.org/sister-shroomy/audio/prayer-drone.mp3');

    expect(
      resolveMediaUrl('https://cdn.example.com', 'personal', './images\\hero banner.webp')
    ).toBe('https://cdn.example.com/personal/images/hero%20banner.webp');
  });

  it('detects new, unchanged, modified, and deleted binary files via SHA-256', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-media-plan-'));
    try {
      const audioDir = path.join(tmpDir, 'audio');
      const modelsDir = path.join(tmpDir, 'models');
      await fs.mkdir(audioDir, { recursive: true });
      await fs.mkdir(modelsDir, { recursive: true });

      const ambientBytes = Buffer.from([0x49, 0x44, 0x33, 0x01, 0x02, 0x03]);
      const sceneBytes = Buffer.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00]);
      const coverBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);

      await fs.writeFile(path.join(audioDir, 'ambient.mp3'), ambientBytes);
      await fs.writeFile(path.join(modelsDir, 'altar.glb'), sceneBytes);
      await fs.writeFile(path.join(tmpDir, 'cover.png'), coverBytes);

      const previousManifest: MediaManifest = {
        portalId: 'sister-shroomy',
        updatedAt: '2026-12-27T00:00:00.000Z',
        files: {
          'sister-shroomy/audio/ambient.mp3': {
            key: 'sister-shroomy/audio/ambient.mp3',
            relativePath: 'audio/ambient.mp3',
            sha256: sha256(ambientBytes), // unchanged
            size: ambientBytes.byteLength,
            contentType: 'audio/mpeg',
          },
          'sister-shroomy/models/altar.glb': {
            key: 'sister-shroomy/models/altar.glb',
            relativePath: 'models/altar.glb',
            sha256: sha256(Buffer.from('older-glb-bytes')), // modified
            size: 15,
            contentType: 'model/gltf-binary',
          },
          'sister-shroomy/video/retired.webm': {
            key: 'sister-shroomy/video/retired.webm',
            relativePath: 'video/retired.webm',
            sha256: sha256('gone'),
            size: 4,
            contentType: 'video/webm',
          },
        },
      };

      const plan = await planMediaSync(tmpDir, 'sister-shroomy', previousManifest);

      expect(plan.unchanged.map((f) => f.key)).toEqual(['sister-shroomy/audio/ambient.mp3']);
      expect(plan.toUpload.map((f) => f.key)).toEqual([
        'sister-shroomy/cover.png',
        'sister-shroomy/models/altar.glb',
      ]);
      expect(plan.toUpload.map((f) => f.contentType)).toEqual([
        'image/png',
        'model/gltf-binary',
      ]);
      expect(plan.deleted).toEqual(['sister-shroomy/video/retired.webm']);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('R2 SigV4 signing & pushMediaToR2 (ADR-006)', () => {
  const testConfig: R2Config = {
    accountId: 'acc123456',
    bucket: 'didxa-media',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    publicBaseUrl: 'https://media.didxa.org',
  };

  it('produces valid AWS SigV4 Authorization and x-amz-content-sha256 headers', () => {
    const payloadHash = sha256('hello-audio');
    const headers = signAwsV4Put({
      url: 'https://acc123456.r2.cloudflarestorage.com/didxa-media/sister-shroomy/audio/drone.ogg',
      accessKeyId: testConfig.accessKeyId,
      secretAccessKey: testConfig.secretAccessKey,
      payloadSha256: payloadHash,
      contentType: 'audio/ogg',
      contentLength: 11,
      now: new Date('2026-12-28T12:00:00.000Z'),
    });

    expect(headers['x-amz-content-sha256']).toBe(payloadHash);
    expect(headers['x-amz-date']).toBe('20261228T120000Z');
    expect(headers['Content-Type']).toBe('audio/ogg');
    expect(headers['Content-Length']).toBe('11');
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20261228\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
  });

  it('supports dry-run mode, uploads with SigV4 headers, and persists media-manifest.json', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-media-push-'));
    try {
      const audioBytes = Buffer.from('fake-ogg-stream-data');
      await fs.mkdir(path.join(tmpDir, 'audio'), { recursive: true });
      await fs.writeFile(path.join(tmpDir, 'audio', 'sanctuary.ogg'), audioBytes);

      const mockFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));

      // 1. Dry-run should not invoke fetch or write media-manifest.json
      const dryResult = await pushMediaToR2(tmpDir, 'sister-shroomy', testConfig, {
        dryRun: true,
        fetchImpl: mockFetch,
      });

      expect(dryResult.dryRun).toBe(true);
      expect(dryResult.plan.toUpload).toHaveLength(1);
      expect(dryResult.uploaded).toHaveLength(0);
      expect(mockFetch).not.toHaveBeenCalled();
      await expect(fs.access(path.join(tmpDir, MEDIA_MANIFEST_FILENAME))).rejects.toThrow();

      // 2. Real push uploads file with SigV4 headers and writes media-manifest.json
      const pushResult = await pushMediaToR2(tmpDir, 'sister-shroomy', testConfig, {
        fetchImpl: mockFetch,
      });

      expect(pushResult.dryRun).toBe(false);
      expect(pushResult.uploaded).toHaveLength(1);
      expect(pushResult.uploaded[0].publicUrl).toBe(
        'https://media.didxa.org/sister-shroomy/audio/sanctuary.ogg'
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const [calledUrl, calledInit] = mockFetch.mock.calls[0];
      expect(calledUrl).toBe(
        'https://acc123456.r2.cloudflarestorage.com/didxa-media/sister-shroomy/audio/sanctuary.ogg'
      );
      expect(calledInit?.method).toBe('PUT');
      const headers = calledInit?.headers as Record<string, string>;
      expect(headers.Authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=/);
      expect(headers['x-amz-content-sha256']).toBe(sha256(audioBytes));
      expect(headers['Content-Type']).toBe('audio/ogg');

      const persisted = JSON.parse(
        await fs.readFile(path.join(tmpDir, MEDIA_MANIFEST_FILENAME), 'utf8')
      ) as MediaManifest;
      expect(persisted.portalId).toBe('sister-shroomy');
      expect(persisted.files['sister-shroomy/audio/sanctuary.ogg'].sha256).toBe(
        sha256(audioBytes)
      );

      // 3. Re-running push with unchanged files skips upload
      mockFetch.mockClear();
      const secondPush = await pushMediaToR2(tmpDir, 'sister-shroomy', testConfig, {
        fetchImpl: mockFetch,
      });
      expect(secondPush.uploaded).toHaveLength(0);
      expect(secondPush.unchanged).toHaveLength(1);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Portable portal snapshot archiver (ADR-007)', () => {
  it('creates snapshot directory, accurate archive-manifest.json SHA-256 checksums, and .tar.gz archive', async () => {
    const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-archive-'));
    try {
      const portalOut = path.join(tmpBase, 'dist', 'sister-shroomy');
      const archiveDir = path.join(tmpBase, 'archives');
      await fs.mkdir(path.join(portalOut, 'rooms', 'prayer-room'), { recursive: true });

      const homeHtml = '<!doctype html><html><body>Sister Shroomy</body></html>';
      const roomHtml = '<!doctype html><html><body>Prayer Room</body></html>';
      await fs.writeFile(path.join(portalOut, 'index.html'), homeHtml, 'utf8');
      await fs.writeFile(
        path.join(portalOut, 'rooms', 'prayer-room', 'index.html'),
        roomHtml,
        'utf8'
      );

      const result = await archivePortalOutput(portalOut, 'sister-shroomy', archiveDir);

      expect(result.portalId).toBe('sister-shroomy');
      expect(path.basename(result.snapshotDir)).toMatch(/^sister-shroomy-\d{4}-\d{2}-\d{2}$/);
      expect(result.manifest.fileCount).toBe(2);
      expect(result.manifest.totalBytes).toBe(
        Buffer.byteLength(homeHtml, 'utf8') + Buffer.byteLength(roomHtml, 'utf8')
      );

      const manifestOnDisk = JSON.parse(await fs.readFile(result.manifestPath, 'utf8'));
      expect(manifestOnDisk.portalId).toBe('sister-shroomy');
      expect(manifestOnDisk.files).toEqual([
        {
          path: 'index.html',
          sha256: sha256(homeHtml),
          size: Buffer.byteLength(homeHtml, 'utf8'),
        },
        {
          path: 'rooms/prayer-room/index.html',
          sha256: sha256(roomHtml),
          size: Buffer.byteLength(roomHtml, 'utf8'),
        },
      ]);

      // Verify copied content exists in snapshot
      const copiedRoom = await fs.readFile(
        path.join(result.snapshotDir, 'rooms', 'prayer-room', 'index.html'),
        'utf8'
      );
      expect(copiedRoom).toBe(roomHtml);

      // Verify .tar.gz archive was created on Linux
      expect(result.tarballPath).not.toBeNull();
      if (result.tarballPath) {
        const stat = await fs.stat(result.tarballPath);
        expect(stat.size).toBeGreaterThan(0);
        expect(result.tarballPath.endsWith('.tar.gz')).toBe(true);
      }
    } finally {
      await fs.rm(tmpBase, { recursive: true, force: true });
    }
  });
});
