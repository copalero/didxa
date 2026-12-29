import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  endpoint?: string;
}

export interface MediaManifestEntry {
  key: string;
  relativePath: string;
  sha256: string;
  size: number;
  contentType: string;
  publicUrl?: string;
}

export interface MediaManifest {
  portalId: string;
  updatedAt: string;
  publicBaseUrl?: string;
  files: Record<string, MediaManifestEntry>;
}

export interface MediaSyncItem {
  key: string;
  relativePath: string;
  absolutePath: string;
  sha256: string;
  size: number;
  contentType: string;
}

export interface MediaSyncPlan {
  portalId: string;
  toUpload: MediaSyncItem[];
  unchanged: MediaSyncItem[];
  deleted: string[];
}

export interface AwsV4PutParams {
  url: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadSha256: string;
  contentType: string;
  contentLength?: number;
  region?: string;
  service?: string;
  now?: Date;
}

export interface PushMediaOptions {
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  manifestPath?: string;
}

export interface UploadedMediaItem extends MediaSyncItem {
  publicUrl: string;
}

export interface MediaPushResult {
  portalId: string;
  dryRun: boolean;
  uploaded: UploadedMediaItem[];
  unchanged: MediaSyncItem[];
  deleted: string[];
  plan: MediaSyncPlan;
  manifestPath: string;
  manifest?: MediaManifest;
}

export const MEDIA_MANIFEST_FILENAME = 'media-manifest.json';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

export function getMediaContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream';
}

export function resolveMediaUrl(
  publicBaseUrl: string,
  portalId: string,
  relativeMediaPath: string
): string {
  const base = publicBaseUrl.replace(/\/+$/, '');
  const cleanPortal = portalId.replace(/^\/+|\/+$/g, '');
  const normalizedRel = relativeMediaPath
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '');

  const encodedSegments = [cleanPortal, ...normalizedRel.split('/')]
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg));
  return `${base}/${encodedSegments.join('/')}`;
}

function sha256Hex(input: string | Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986Segment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function canonicalizeUriPath(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/';
  }
  return pathname
    .split('/')
    .map((segment) => {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        decoded = segment;
      }
      return encodeRfc3986Segment(decoded);
    })
    .join('/');
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function signAwsV4Put(params: AwsV4PutParams): Record<string, string> {
  const {
    url,
    accessKeyId,
    secretAccessKey,
    payloadSha256,
    contentType,
    contentLength,
    region = 'auto',
    service = 's3',
    now = new Date(),
  } = params;

  const parsed = new URL(url);
  const { amzDate, dateStamp } = formatAmzDate(now);
  const canonicalUri = canonicalizeUriPath(parsed.pathname);

  const queryPairs = Array.from(parsed.searchParams.entries())
    .map(([k, v]) => [encodeRfc3986Segment(k), encodeRfc3986Segment(v)] as const)
    .sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? compareCodePoint(aVal, bVal) : compareCodePoint(aKey, bKey)
    );
  const canonicalQueryString = queryPairs.map(([k, v]) => `${k}=${v}`).join('&');

  const headerEntries: Array<[string, string]> = [
    ['content-type', contentType],
    ['host', parsed.host],
    ['x-amz-content-sha256', payloadSha256],
    ['x-amz-date', amzDate],
  ];
  headerEntries.sort(([a], [b]) => a.localeCompare(b));

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v.trim()}\n`).join('');
  const signedHeaders = headerEntries.map(([k]) => k).join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadSha256,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'Content-Type': contentType,
    'x-amz-content-sha256': payloadSha256,
    'x-amz-date': amzDate,
  };

  if (typeof contentLength === 'number') {
    headers['Content-Length'] = String(contentLength);
  }

  return headers;
}

async function walkFiles(dir: string, rootDir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return out;
    }
    throw err;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(fullPath, rootDir, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (rel === MEDIA_MANIFEST_FILENAME) {
        continue;
      }
      out.push(fullPath);
    }
  }
  return out;
}

export async function planMediaSync(
  mediaDir: string,
  portalId: string,
  previousManifest?: MediaManifest | null
): Promise<MediaSyncPlan> {
  const cleanPortal = portalId.replace(/^\/+|\/+$/g, '');
  const files = await walkFiles(mediaDir, mediaDir);
  const rawPrevFiles = previousManifest?.files;
  const prevFiles: Record<string, MediaManifestEntry> =
    rawPrevFiles && typeof rawPrevFiles === 'object' && !Array.isArray(rawPrevFiles)
      ? rawPrevFiles
      : {};

  const toUpload: MediaSyncItem[] = [];
  const unchanged: MediaSyncItem[] = [];
  const seenKeys = new Set<string>();

  for (const absPath of files) {
    const relativePath = path.relative(mediaDir, absPath).replace(/\\/g, '/');
    const key = `${cleanPortal}/${relativePath}`;
    seenKeys.add(key);

    const bytes = await fs.readFile(absPath);
    const item: MediaSyncItem = {
      key,
      relativePath,
      absolutePath: absPath,
      sha256: sha256Hex(bytes),
      size: bytes.byteLength,
      contentType: getMediaContentType(absPath),
    };

    const prev = prevFiles[key];
    if (prev && typeof prev === 'object' && prev.sha256 === item.sha256) {
      unchanged.push(item);
    } else {
      toUpload.push(item);
    }
  }

  const deleted = Object.keys(prevFiles)
    .filter((key) => !seenKeys.has(key))
    .sort();

  toUpload.sort((a, b) => a.key.localeCompare(b.key));
  unchanged.sort((a, b) => a.key.localeCompare(b.key));

  return {
    portalId: cleanPortal,
    toUpload,
    unchanged,
    deleted,
  };
}

async function readManifestIfExists(manifestPath: string): Promise<MediaManifest | null> {
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr: unknown) {
      throw new Error(
        `Invalid JSON in media manifest ${manifestPath}: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`
      );
    }
    if (parsed === null) return null;
    if (
      typeof parsed !== 'object' ||
      (parsed as Record<string, unknown>).files === undefined ||
      typeof (parsed as Record<string, unknown>).files !== 'object' ||
      (parsed as Record<string, unknown>).files === null ||
      Array.isArray((parsed as Record<string, unknown>).files)
    ) {
      throw new Error(
        `Invalid media manifest ${manifestPath}: expected an object with a plain "files" map.`
      );
    }
    return parsed as MediaManifest;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function pushMediaToR2(
  mediaDir: string,
  portalId: string,
  config: R2Config,
  options: PushMediaOptions = {}
): Promise<MediaPushResult> {
  const dryRun = options.dryRun ?? false;
  const fetchImpl = options.fetchImpl ?? fetch;
  const manifestPath = options.manifestPath ?? path.join(mediaDir, MEDIA_MANIFEST_FILENAME);

  const previousManifest = await readManifestIfExists(manifestPath);
  const plan = await planMediaSync(mediaDir, portalId, previousManifest);

  if (dryRun) {
    return {
      portalId: plan.portalId,
      dryRun: true,
      uploaded: [],
      unchanged: plan.unchanged,
      deleted: plan.deleted,
      plan,
      manifestPath,
    };
  }

  if (!config.endpoint && !/^[a-z0-9-]+$/i.test(config.accountId)) {
    throw new Error(
      `Invalid R2 accountId "${config.accountId}": expected alphanumeric characters and hyphens only.`
    );
  }
  const endpoint = (
    config.endpoint ?? `https://${config.accountId}.r2.cloudflarestorage.com`
  ).replace(/\/+$/, '');

  const uploaded: UploadedMediaItem[] = [];

  for (const item of plan.toUpload) {
    const bytes = await fs.readFile(item.absolutePath);
    const actualSha256 = sha256Hex(bytes);
    const encodedKey = item.key
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const putUrl = `${endpoint}/${encodeURIComponent(config.bucket)}/${encodedKey}`;

    const headers = signAwsV4Put({
      url: putUrl,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      payloadSha256: actualSha256,
      contentType: item.contentType,
      contentLength: bytes.byteLength,
    });

    const response = await fetchImpl(putUrl, {
      method: 'PUT',
      headers,
      body: bytes,
    });

    if (!response.ok) {
      throw new Error(
        `R2 upload failed for "${item.key}": HTTP ${response.status} ${response.statusText}`
      );
    }

    uploaded.push({
      ...item,
      sha256: actualSha256,
      size: bytes.byteLength,
      publicUrl: resolveMediaUrl(config.publicBaseUrl, plan.portalId, item.relativePath),
    });
  }

  const nextFiles: Record<string, MediaManifestEntry> = {};
  for (const item of [...plan.unchanged, ...plan.toUpload].sort((a, b) =>
    a.key.localeCompare(b.key)
  )) {
    nextFiles[item.key] = {
      key: item.key,
      relativePath: item.relativePath,
      sha256: item.sha256,
      size: item.size,
      contentType: item.contentType,
      publicUrl: resolveMediaUrl(config.publicBaseUrl, plan.portalId, item.relativePath),
    };
  }

  const manifest: MediaManifest = {
    portalId: plan.portalId,
    updatedAt: new Date().toISOString(),
    publicBaseUrl: config.publicBaseUrl.replace(/\/+$/, ''),
    files: nextFiles,
  };

  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return {
    portalId: plan.portalId,
    dryRun: false,
    uploaded,
    unchanged: plan.unchanged,
    deleted: plan.deleted,
    plan,
    manifestPath,
    manifest,
  };
}
