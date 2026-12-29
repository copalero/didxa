import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import matter from 'gray-matter';
import yaml from 'js-yaml';
import type { ContentKind } from '../types.js';

const execFileAsync = promisify(execFile);

const FOLDER_TO_KIND: Record<string, { kind: ContentKind; dir: string }> = {
  essays: { kind: 'essay', dir: 'essays' },
  essay: { kind: 'essay', dir: 'essays' },
  posts: { kind: 'post', dir: 'posts' },
  post: { kind: 'post', dir: 'posts' },
  releases: { kind: 'release', dir: 'releases' },
  release: { kind: 'release', dir: 'releases' },
  rooms: { kind: 'room', dir: 'rooms' },
  room: { kind: 'room', dir: 'rooms' },
  pages: { kind: 'page', dir: 'pages' },
  page: { kind: 'page', dir: 'pages' },
};

const PORTAL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface SyncConfig {
  driveFolderId?: string;
  defaultDraft?: boolean;
  portals?: string[];
}

export interface RemoteSyncDoc {
  id: string;
  name: string;
  portalId: string;
  kind: ContentKind;
  kindDir: string;
  modifiedTime?: string;
  readMarkdown: () => Promise<string>;
}

export interface SyncSource {
  name: string;
  listDocuments(portalFilter?: string): Promise<RemoteSyncDoc[]>;
}

export interface SyncFileResult {
  action: 'created' | 'updated' | 'unchanged';
  portalId: string;
  docId: string;
  title: string;
  filePath: string;
  extractedImages: number;
}

export interface SyncSummary {
  source: string;
  dryRun: boolean;
  results: SyncFileResult[];
  created: number;
  updated: number;
  unchanged: number;
}

export function slugifyTitle(input: string): string {
  return (
    input
      .replace(/\s*\(sample[^)]*\)\s*/gi, ' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled'
  );
}

/**
 * Clean common Google Docs Markdown export quirks and strip a duplicate top-level `# Title`.
 */
export function cleanGoogleDocsMarkdown(rawMarkdown: string, title?: string): string {
  let text = rawMarkdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ');

  // Google Docs Markdown export often over-escapes basic punctuation in prose
  text = text.replace(/\\([#*_`\-!\[\]()>~.+])/g, '$1');

  // Remove trailing whitespace on each line
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n');

  // Strip a duplicate leading `# Title` heading if present (Didxa renders `title:` as <h1>)
  const trimmedStart = text.trimStart();
  const h1Match = trimmedStart.match(/^#\s+([^\n]+)\n*/);
  if (h1Match) {
    const h1Text = h1Match[1].trim();
    const normH1 = slugifyTitle(h1Text);
    const normTitle = title ? slugifyTitle(title) : '';
    if (!normTitle || normH1 === normTitle || h1Text.toLowerCase() === (title ?? '').toLowerCase()) {
      text = trimmedStart.slice(h1Match[0].length);
    }
  }

  // Collapse 3+ consecutive blank lines to 2
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text ? `${text}\n` : '';
}

export interface ExtractedImage {
  filename: string;
  data: Buffer;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

/**
 * Extract inline base64 data-URI images from exported Markdown into co-located asset buffers
 * and rewrite image references to `./image-N.<ext>`.
 */
export function extractInlineImages(markdown: string): {
  markdown: string;
  images: ExtractedImage[];
} {
  const images: ExtractedImage[] = [];
  const dataUriRe = /(!\[[^\]]*\]\()data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)(\))/gi;

  const rewritten = markdown.replace(
    dataUriRe,
    (fullMatch, prefix: string, mime: string, b64: string, suffix: string) => {
      const ext = MIME_TO_EXT[mime.toLowerCase()];
      if (!ext) return fullMatch;
      const filename = `image-${images.length + 1}.${ext}`;
      const data = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
      images.push({ filename, data });
      return `${prefix}./${filename}${suffix}`;
    }
  );

  // Also handle reference-style image definitions: `[image1]: <data:image/png;base64,...>`
  const refDataUriRe = /^(\[[^\]]+\]:\s*)<?data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)>?$/gim;
  const finalMd = rewritten.replace(
    refDataUriRe,
    (fullMatch, prefix: string, mime: string, b64: string) => {
      const ext = MIME_TO_EXT[mime.toLowerCase()];
      if (!ext) return fullMatch;
      const filename = `image-${images.length + 1}.${ext}`;
      const data = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
      images.push({ filename, data });
      return `${prefix}./${filename}`;
    }
  );

  return { markdown: finalMd, images };
}

function parseSafeYamlFrontmatter(raw: string): { data: Record<string, unknown>; content: string } {
  if (!raw.trimStart().startsWith('---')) {
    return { data: {}, content: raw };
  }
  const parsed = matter(raw, {
    engines: {
      yaml: {
        parse: (str: string) => (yaml.load(str, { schema: yaml.JSON_SCHEMA }) as Record<string, unknown>) ?? {},
        stringify: (obj: object) => yaml.dump(obj, { lineWidth: 100 }),
      },
      javascript: {
        parse: () => {
          throw new Error('JavaScript frontmatter engines are disabled for security.');
        },
        stringify: () => '',
      },
    },
  });
  return {
    data: (parsed.data ?? {}) as Record<string, unknown>,
    content: parsed.content,
  };
}

function serializeMarkdownWithFrontmatter(data: Record<string, unknown>, body: string): string {
  const ordered: Record<string, unknown> = {};
  const keyOrder = [
    'title',
    'kind',
    'slug',
    'summary',
    'publishedAt',
    'updatedAt',
    'draft',
    'tags',
    'layout',
    'island',
    'project',
    'version',
    'aliases',
    'history',
    'sourceDocId',
  ];
  for (const key of keyOrder) {
    if (data[key] !== undefined) {
      ordered[key] = data[key];
    }
  }
  for (const [key, val] of Object.entries(data)) {
    if (val !== undefined && !(key in ordered)) {
      ordered[key] = val;
    }
  }
  const fmYaml = yaml.dump(ordered, { lineWidth: 100, noRefs: true }).trimEnd();
  return `---\n${fmYaml}\n---\n\n${body}`;
}

export async function loadSyncConfig(contentRoot: string): Promise<SyncConfig> {
  const configPath = path.join(contentRoot, 'sync.yaml');
  try {
    const raw = await fs.readFile(configPath, 'utf8');
    const data = (yaml.load(raw, { schema: yaml.JSON_SCHEMA }) ?? {}) as Record<string, unknown>;
    return {
      driveFolderId: typeof data.driveFolderId === 'string' ? data.driveFolderId.trim() : undefined,
      defaultDraft: typeof data.defaultDraft === 'boolean' ? data.defaultDraft : true,
      portals: Array.isArray(data.portals)
        ? data.portals.map((p) => String(p).trim()).filter(Boolean)
        : undefined,
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return { defaultDraft: true };
    throw err;
  }
}

/**
 * Local directory sync source (`--from-dir <dir>`).
 * Expects `<dir>/<portal>/<kind>/*.md` (mirroring the Google Drive workspace).
 */
export function createLocalDirSyncSource(rootDir: string): SyncSource {
  return {
    name: `local:${path.resolve(rootDir)}`,
    async listDocuments(portalFilter?: string): Promise<RemoteSyncDoc[]> {
      const docs: RemoteSyncDoc[] = [];
      const portalEntries = await fs.readdir(rootDir, { withFileTypes: true });
      for (const portalEntry of portalEntries) {
        if (!portalEntry.isDirectory()) continue;
        const portalId = portalEntry.name;
        if (!PORTAL_ID_PATTERN.test(portalId)) continue;
        if (portalFilter && portalId !== portalFilter) continue;

        const portalPath = path.join(rootDir, portalId);
        const kindEntries = await fs.readdir(portalPath, { withFileTypes: true });
        for (const kindEntry of kindEntries) {
          if (!kindEntry.isDirectory()) continue;
          const mapped = FOLDER_TO_KIND[kindEntry.name.toLowerCase()];
          if (!mapped) continue;

          const kindPath = path.join(portalPath, kindEntry.name);
          const files = (await fs.readdir(kindPath, { withFileTypes: true })).sort((a, b) =>
            a.name.localeCompare(b.name)
          );
          for (const file of files) {
            if (!file.isFile() || !file.name.endsWith('.md')) continue;
            const fullPath = path.join(kindPath, file.name);
            const rawName = path.basename(file.name, '.md');
            const rawPreview = await fs.readFile(fullPath, 'utf8');
            const parsedPreview = parseSafeYamlFrontmatter(rawPreview);
            const explicitId =
              typeof parsedPreview.data.sourceDocId === 'string' && parsedPreview.data.sourceDocId.trim()
                ? parsedPreview.data.sourceDocId.trim()
                : `local:${portalId}/${mapped.dir}/${file.name}`;

            docs.push({
              id: explicitId,
              name: rawName,
              portalId,
              kind: mapped.kind,
              kindDir: mapped.dir,
              readMarkdown: () => fs.readFile(fullPath, 'utf8'),
            });
          }
        }
      }
      return docs;
    },
  };
}

interface GdriveEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

/**
 * `gdrive` CLI sync source (zero npm dependencies; uses the preinstalled/local `gdrive` binary).
 */
export function createGdriveCliSyncSource(folderId: string): SyncSource {
  async function listFolder(id: string): Promise<GdriveEntry[]> {
    const { stdout } = await execFileAsync('gdrive', ['readonly', 'ls', id, '--json'], {
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout || '[]');
    return Array.isArray(parsed) ? (parsed as GdriveEntry[]) : [];
  }

  return {
    name: `gdrive-cli:${folderId}`,
    async listDocuments(portalFilter?: string): Promise<RemoteSyncDoc[]> {
      const docs: RemoteSyncDoc[] = [];
      const topEntries = await listFolder(folderId);

      for (const portalEntry of topEntries) {
        if (portalEntry.mimeType !== GOOGLE_FOLDER_MIME) continue;
        const portalId = portalEntry.name.trim();
        if (!PORTAL_ID_PATTERN.test(portalId)) continue;
        if (portalFilter && portalId !== portalFilter) continue;

        const kindEntries = await listFolder(portalEntry.id);
        for (const kindEntry of kindEntries) {
          if (kindEntry.mimeType !== GOOGLE_FOLDER_MIME) continue;
          const mapped = FOLDER_TO_KIND[kindEntry.name.trim().toLowerCase()];
          if (!mapped) continue;

          const fileEntries = await listFolder(kindEntry.id);
          for (const fileEntry of fileEntries) {
            if (fileEntry.mimeType !== GOOGLE_DOC_MIME) continue;
            docs.push({
              id: fileEntry.id,
              name: fileEntry.name.trim(),
              portalId,
              kind: mapped.kind,
              kindDir: mapped.dir,
              modifiedTime: fileEntry.modifiedTime,
              readMarkdown: async () => {
                const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-sync-'));
                const tmpFile = path.join(tmpDir, `${fileEntry.id}.md`);
                try {
                  await execFileAsync('gdrive', ['readonly', 'export', fileEntry.id, tmpFile, '--format', 'md']);
                  return await fs.readFile(tmpFile, 'utf8');
                } finally {
                  await fs.rm(tmpDir, { recursive: true, force: true });
                }
              },
            });
          }
        }
      }

      return docs;
    },
  };
}

/**
 * Direct Google Drive REST API sync source using Node 22 native `fetch` (zero dependencies).
 * Used in headless CI when `GOOGLE_DRIVE_ACCESS_TOKEN` is provided.
 */
export function createDriveRestSyncSource(folderId: string, accessToken: string): SyncSource {
  async function listFolder(id: string): Promise<GdriveEntry[]> {
    const query = encodeURIComponent(`'${id.replace(/'/g, "\\'")}' in parents and trashed = false`);
    const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime)');
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=200`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      throw new Error(`Google Drive API list failed (${res.status}): ${await res.text()}`);
    }
    const json = (await res.json()) as { files?: GdriveEntry[] };
    return json.files ?? [];
  }

  return {
    name: `gdrive-rest:${folderId}`,
    async listDocuments(portalFilter?: string): Promise<RemoteSyncDoc[]> {
      const docs: RemoteSyncDoc[] = [];
      const topEntries = await listFolder(folderId);

      for (const portalEntry of topEntries) {
        if (portalEntry.mimeType !== GOOGLE_FOLDER_MIME) continue;
        const portalId = portalEntry.name.trim();
        if (!PORTAL_ID_PATTERN.test(portalId)) continue;
        if (portalFilter && portalId !== portalFilter) continue;

        const kindEntries = await listFolder(portalEntry.id);
        for (const kindEntry of kindEntries) {
          if (kindEntry.mimeType !== GOOGLE_FOLDER_MIME) continue;
          const mapped = FOLDER_TO_KIND[kindEntry.name.trim().toLowerCase()];
          if (!mapped) continue;

          const fileEntries = await listFolder(kindEntry.id);
          for (const fileEntry of fileEntries) {
            if (fileEntry.mimeType !== GOOGLE_DOC_MIME) continue;
            docs.push({
              id: fileEntry.id,
              name: fileEntry.name.trim(),
              portalId,
              kind: mapped.kind,
              kindDir: mapped.dir,
              modifiedTime: fileEntry.modifiedTime,
              readMarkdown: async () => {
                const exportUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileEntry.id)}/export?mimeType=text%2Fmarkdown`;
                const res = await fetch(exportUrl, {
                  headers: { Authorization: `Bearer ${accessToken}` },
                });
                if (!res.ok) {
                  throw new Error(`Google Drive API export failed (${res.status}): ${await res.text()}`);
                }
                return res.text();
              },
            });
          }
        }
      }

      return docs;
    },
  };
}

async function indexExistingSourceDocs(contentDir: string): Promise<Map<string, string>> {
  const index = new Map<string, string>();
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        try {
          const raw = await fs.readFile(full, 'utf8');
          const { data } = parseSafeYamlFrontmatter(raw);
          if (typeof data.sourceDocId === 'string' && data.sourceDocId.trim()) {
            index.set(data.sourceDocId.trim(), full);
          }
        } catch {
          // Ignore malformed files while scanning
        }
      }
    }
  }
  await walk(contentDir);
  return index;
}

export interface SyncPortalsOptions {
  contentRoot: string;
  source: SyncSource;
  portalId?: string;
  dryRun?: boolean;
  defaultDraft?: boolean;
  today?: string;
}

/**
 * Sync documents from a `SyncSource` (Google Drive or local export directory) into
 * `portals/<portal>/content/<kind>/`, preserving persistent URLs via `sourceDocId` (ADR-008).
 */
export async function syncPortalsFromSource(options: SyncPortalsOptions): Promise<SyncSummary> {
  const {
    contentRoot,
    source,
    portalId,
    dryRun = false,
    defaultDraft = true,
    today = new Date().toISOString().slice(0, 10),
  } = options;

  const remoteDocs = await source.listDocuments(portalId);
  const existingByPortal = new Map<string, Map<string, string>>();
  const results: SyncFileResult[] = [];

  for (const remote of remoteDocs) {
    const portalDir = path.join(contentRoot, 'portals', remote.portalId);
    try {
      await fs.access(path.join(portalDir, 'portal.yaml'));
    } catch {
      // Skip folders in Drive that don't correspond to an initialized portal in contentRoot
      continue;
    }

    let sourceDocIndex = existingByPortal.get(remote.portalId);
    if (!sourceDocIndex) {
      sourceDocIndex = await indexExistingSourceDocs(path.join(portalDir, 'content'));
      existingByPortal.set(remote.portalId, sourceDocIndex);
    }

    const rawExported = await remote.readMarkdown();
    const { data: remoteFm, content: remoteRawBody } = parseSafeYamlFrontmatter(rawExported);

    // Infer title from remote frontmatter, leading H1, or Drive filename
    const leadingH1 = remoteRawBody.trimStart().match(/^#\s+([^\n]+)/)?.[1]?.trim();
    const inferredTitle =
      (typeof remoteFm.title === 'string' && remoteFm.title.trim()) ||
      leadingH1 ||
      remote.name.replace(/\s*\(sample[^)]*\)\s*/gi, '').trim() ||
      'Untitled';

    const cleanedBody = cleanGoogleDocsMarkdown(remoteRawBody, inferredTitle);
    const { markdown: finalBody, images } = extractInlineImages(cleanedBody);

    const existingPath = sourceDocIndex.get(remote.id);

    if (existingPath) {
      const existingRaw = await fs.readFile(existingPath, 'utf8');
      const { data: existingFm, content: existingBody } = parseSafeYamlFrontmatter(existingRaw);
      const normalizedExistingBody = existingBody.replace(/\r\n/g, '\n').trim()
        ? `${existingBody.replace(/\r\n/g, '\n').trim()}\n`
        : '';

      const mergedFm: Record<string, unknown> = {
        ...existingFm,
        ...remoteFm,
        title: (typeof remoteFm.title === 'string' && remoteFm.title.trim()) || existingFm.title || inferredTitle,
        // Preserve persistent URL identity & publication date unless explicitly overridden
        slug: existingFm.slug ?? remoteFm.slug,
        publishedAt: existingFm.publishedAt ?? remoteFm.publishedAt ?? today,
        sourceDocId: remote.id,
      };
      if (existingFm.draft !== undefined && remoteFm.draft === undefined) {
        mergedFm.draft = existingFm.draft;
      }

      const bodyChanged = normalizedExistingBody !== finalBody;
      const fmChanged =
        mergedFm.title !== existingFm.title ||
        mergedFm.summary !== existingFm.summary ||
        JSON.stringify(mergedFm.tags ?? null) !== JSON.stringify(existingFm.tags ?? null) ||
        mergedFm.draft !== existingFm.draft;

      if (!bodyChanged && !fmChanged && images.length === 0) {
        results.push({
          action: 'unchanged',
          portalId: remote.portalId,
          docId: remote.id,
          title: String(mergedFm.title),
          filePath: existingPath,
          extractedImages: 0,
        });
        continue;
      }

      if (bodyChanged && mergedFm.publishedAt !== today) {
        mergedFm.updatedAt = today;
      }

      const nextContent = serializeMarkdownWithFrontmatter(mergedFm, finalBody);
      if (!dryRun) {
        await fs.writeFile(existingPath, nextContent, 'utf8');
        if (images.length > 0) {
          const assetDir = path.dirname(existingPath);
          for (const img of images) {
            await fs.writeFile(path.join(assetDir, img.filename), img.data);
          }
        }
      }

      results.push({
        action: 'updated',
        portalId: remote.portalId,
        docId: remote.id,
        title: String(mergedFm.title),
        filePath: existingPath,
        extractedImages: images.length,
      });
    } else {
      const slug =
        typeof remoteFm.slug === 'string' && remoteFm.slug.trim()
          ? remoteFm.slug.trim()
          : slugifyTitle(inferredTitle);

      const newFm: Record<string, unknown> = {
        ...remoteFm,
        title: inferredTitle,
        kind: remote.kind,
        slug,
        publishedAt: remoteFm.publishedAt ?? today,
        draft: remoteFm.draft !== undefined ? remoteFm.draft : defaultDraft,
        sourceDocId: remote.id,
      };

      const kindRoot = path.join(portalDir, 'content', remote.kindDir);
      const targetPath =
        images.length > 0
          ? path.join(kindRoot, slug, 'index.md')
          : path.join(kindRoot, `${slug}.md`);

      const nextContent = serializeMarkdownWithFrontmatter(newFm, finalBody);
      if (!dryRun) {
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, nextContent, 'utf8');
        for (const img of images) {
          await fs.writeFile(path.join(path.dirname(targetPath), img.filename), img.data);
        }
      }
      sourceDocIndex.set(remote.id, targetPath);

      results.push({
        action: 'created',
        portalId: remote.portalId,
        docId: remote.id,
        title: inferredTitle,
        filePath: targetPath,
        extractedImages: images.length,
      });
    }
  }

  return {
    source: source.name,
    dryRun,
    results,
    created: results.filter((r) => r.action === 'created').length,
    updated: results.filter((r) => r.action === 'updated').length,
    unchanged: results.filter((r) => r.action === 'unchanged').length,
  };
}
