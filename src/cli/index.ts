#!/usr/bin/env node
import http from 'node:http';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildAllPortals, discoverPortals } from '../builder/build.js';
import { archivePortalOutput } from '../archive/snapshot.js';
import { pushMediaToR2, type R2Config } from '../media/r2.js';
import {
  createDriveRestSyncSource,
  createGdriveCliSyncSource,
  createLocalDirSyncSource,
  loadSyncConfig,
  syncPortalsFromSource,
} from '../sync/gdocs.js';
import { resolveDeployTarget } from '../deploy/adapter.js';
import type { ContentKind } from '../types.js';

interface CliArgs {
  command: string;
  subcommand?: string;
  positional: string[];
  portalId?: string;
  contentRoot: string;
  outRoot: string;
  archiveDir: string;
  port: number;
  includeDrafts: boolean;
  updateLedger: boolean;
  dryRun: boolean;
  help: boolean;
  title?: string;
  baseUrl?: string;
  driveFolderId?: string;
  fromDir?: string;
  deployTarget?: string;
  deployProject?: string;
  deployBranch?: string;
}

function readFlagValue(argv: string[], index: number, flagName: string): [string, number] {
  const arg = argv[index];
  const eqIdx = arg.indexOf('=');
  if (eqIdx !== -1) {
    return [arg.slice(eqIdx + 1), index];
  }
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('-')) {
    throw new Error(`Flag ${flagName} requires a value.`);
  }
  return [next, index + 1];
}

function parseArgs(argv: string[]): CliArgs {
  const positional: string[] = [];
  let contentRoot = process.cwd();
  let outRoot = path.resolve(process.cwd(), 'dist');
  let archiveDir = path.resolve(process.cwd(), 'archives');
  let port = 4173;
  let includeDrafts = false;
  let updateLedger = false;
  let dryRun = false;
  let help = false;
  let portalIdFlag: string | undefined;
  let titleFlag: string | undefined;
  let baseUrlFlag: string | undefined;
  let driveFolderFlag: string | undefined;
  let fromDirFlag: string | undefined;
  let deployTargetFlag: string | undefined;
  let deployProjectFlag: string | undefined;
  let deployBranchFlag: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '--content' || arg.startsWith('--content=')) {
      const [val, nextI] = readFlagValue(argv, i, '--content');
      contentRoot = path.resolve(val);
      i = nextI;
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      const [val, nextI] = readFlagValue(argv, i, '--out');
      outRoot = path.resolve(val);
      i = nextI;
    } else if (arg === '--archive-dir' || arg.startsWith('--archive-dir=')) {
      const [val, nextI] = readFlagValue(argv, i, '--archive-dir');
      archiveDir = path.resolve(val);
      i = nextI;
    } else if (arg === '--portal' || arg.startsWith('--portal=')) {
      const [val, nextI] = readFlagValue(argv, i, '--portal');
      portalIdFlag = val;
      i = nextI;
    } else if (arg === '--port' || arg.startsWith('--port=')) {
      const [val, nextI] = readFlagValue(argv, i, '--port');
      const parsedPort = Number(val);
      if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        throw new Error(`Invalid --port value "${val}". Expected an integer between 1 and 65535.`);
      }
      port = parsedPort;
      i = nextI;
    } else if (arg === '--title' || arg.startsWith('--title=')) {
      const [val, nextI] = readFlagValue(argv, i, '--title');
      titleFlag = val;
      i = nextI;
    } else if (arg === '--base-url' || arg.startsWith('--base-url=')) {
      const [val, nextI] = readFlagValue(argv, i, '--base-url');
      baseUrlFlag = val;
      i = nextI;
    } else if (arg === '--drive-folder' || arg.startsWith('--drive-folder=')) {
      const [val, nextI] = readFlagValue(argv, i, '--drive-folder');
      driveFolderFlag = val;
      i = nextI;
    } else if (arg === '--from-dir' || arg.startsWith('--from-dir=')) {
      const [val, nextI] = readFlagValue(argv, i, '--from-dir');
      fromDirFlag = path.resolve(val);
      i = nextI;
    } else if (arg === '--target' || arg.startsWith('--target=')) {
      const [val, nextI] = readFlagValue(argv, i, '--target');
      deployTargetFlag = val;
      i = nextI;
    } else if (arg === '--project' || arg.startsWith('--project=')) {
      const [val, nextI] = readFlagValue(argv, i, '--project');
      deployProjectFlag = val;
      i = nextI;
    } else if (arg === '--branch' || arg.startsWith('--branch=')) {
      const [val, nextI] = readFlagValue(argv, i, '--branch');
      deployBranchFlag = val;
      i = nextI;
    } else if (arg === '--drafts') {
      includeDrafts = true;
    } else if (arg === '--update-ledger') {
      updateLedger = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}. Run \`didxa --help\` to see available options.`);
    } else {
      positional.push(arg);
    }
  }

  const command = positional[0] ?? 'help';
  if (command === 'media') {
    return {
      command,
      subcommand: positional[1],
      positional,
      portalId: portalIdFlag ?? positional[2],
      contentRoot,
      outRoot,
      archiveDir,
      port,
      includeDrafts,
      updateLedger,
      dryRun,
      help,
      title: titleFlag,
      baseUrl: baseUrlFlag,
      driveFolderId: driveFolderFlag,
      fromDir: fromDirFlag,
      deployTarget: deployTargetFlag,
      deployProject: deployProjectFlag,
      deployBranch: deployBranchFlag,
    };
  }

  return {
    command,
    positional,
    portalId: portalIdFlag ?? (command !== 'new' && command !== 'init' ? positional[1] : undefined),
    contentRoot,
    outRoot,
    archiveDir,
    port,
    includeDrafts,
    updateLedger,
    dryRun,
    help,
    title: titleFlag,
    baseUrl: baseUrlFlag,
    driveFolderId: driveFolderFlag,
    fromDir: fromDirFlag,
    deployTarget: deployTargetFlag,
    deployProject: deployProjectFlag,
    deployBranch: deployBranchFlag,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.glb': 'model/gltf-binary',
};

const VALID_REDIRECT_STATUSES = new Set([200, 301, 302, 303, 307, 308]);

async function matchLocalRedirect(
  portalOutDir: string,
  reqPath: string
): Promise<{ to: string; status: number } | null> {
  try {
    const raw = await fs.readFile(path.join(portalOutDir, '_redirects'), 'utf8');
    const normalizedReq = reqPath.endsWith('/') ? reqPath : `${reqPath}/`;
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const parts = trimmed.split(/\s+/);
      if (parts.length < 2) continue;
      const from = parts[0];
      const to = parts[1];
      const parsedStatus = Number(parts[2] ?? 301);
      const status =
        Number.isInteger(parsedStatus) && VALID_REDIRECT_STATUSES.has(parsedStatus)
          ? parsedStatus
          : 301;
      if (/[\r\n\x00-\x1F\x7F]/.test(to)) continue;
      if (from === reqPath || from === normalizedReq) {
        return { to, status };
      }
    }
  } catch {
    // No _redirects file
  }
  return null;
}

async function startDevServer(
  outRoot: string,
  portals: Array<{ id: string; outDir: string }>,
  basePort: number,
  watchConfig?: { contentRoot: string; portalId?: string }
): Promise<void> {
  if (basePort + portals.length - 1 > 65535) {
    throw new Error(
      `Port range ${basePort}..${basePort + portals.length - 1} exceeds 65535. Choose a lower --port.`
    );
  }

  console.log('Didxa preview servers running (one port per portal so root-relative URLs match production):');

  const servers: http.Server[] = [];

  for (let i = 0; i < portals.length; i++) {
    const portalId = portals[i].id;
    const portalOutDir = path.resolve(portals[i].outDir);
    const port = basePort + i;

    const server = http.createServer(async (req, res) => {
      try {
        const rawPath = (req.url ?? '/').split('?')[0];
        let decodedPath: string;
        try {
          decodedPath = decodeURIComponent(rawPath);
        } catch {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Bad Request');
          return;
        }

        const redirect = await matchLocalRedirect(portalOutDir, decodedPath);
        if (redirect) {
          res.writeHead(redirect.status, { Location: redirect.to });
          res.end();
          return;
        }

        const safeRel = decodedPath.replace(/^\/+/, '');
        let targetFile = path.resolve(portalOutDir, safeRel);

        // Guard against directory traversal (including sibling-directory prefix matches)
        if (targetFile !== portalOutDir && !targetFile.startsWith(portalOutDir + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        try {
          const stat = await fs.stat(targetFile);
          if (stat.isDirectory()) {
            targetFile = path.join(targetFile, 'index.html');
          }
          const realPortalOutDir = await fs.realpath(portalOutDir);
          const realTargetFile = await fs.realpath(targetFile);
          if (
            realTargetFile !== realPortalOutDir &&
            !realTargetFile.startsWith(realPortalOutDir + path.sep)
          ) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Forbidden');
            return;
          }
          const data = await fs.readFile(realTargetFile);
          const ext = path.extname(realTargetFile).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
          res.end(data);
        } catch {
          try {
            const notFound = await fs.readFile(path.join(portalOutDir, '404.html'));
            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(notFound);
          } catch {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(`Not found: ${rawPath}`);
          }
        }
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        res.end(`Internal Server Error: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(
          `Port ${port} is already in use for portal "${portalId}". Retry with \`didxa dev --port ${port + 10}\`.`
        );
        process.exit(1);
      }
      throw err;
    });

    server.listen(port, '127.0.0.1', () => {
      console.log(`  - ${portalId}: http://localhost:${port}/`);
    });
    servers.push(server);
  }

  // Native Node 22 recursive file watcher for live rebuilds on save
  let watcher: fsSync.FSWatcher | null = null;
  if (watchConfig) {
    const watchRoot = watchConfig.portalId
      ? path.join(watchConfig.contentRoot, 'portals', watchConfig.portalId)
      : path.join(watchConfig.contentRoot, 'portals');
    const resolvedOutRoot = path.resolve(outRoot);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let rebuilding = false;
    let pendingRebuild = false;
    let lastChanged = '';

    const runRebuild = async () => {
      if (rebuilding) {
        pendingRebuild = true;
        return;
      }
      rebuilding = true;
      const triggerFile = lastChanged;
      try {
        const rebuilt = await buildAllPortals({
          contentRoot: watchConfig.contentRoot,
          outRoot,
          portalId: watchConfig.portalId,
          includeDrafts: true,
          updateLedger: false,
        });
        console.log(
          `[watch] Rebuilt ${rebuilt.map((r) => `${r.portal.id} (${r.documents.length} docs)`).join(', ')} after change to ${triggerFile}`
        );
      } catch (err) {
        console.error(`[watch] Rebuild error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        rebuilding = false;
        if (pendingRebuild) {
          pendingRebuild = false;
          void runRebuild();
        }
      }
    };

    try {
      watcher = fsSync.watch(watchRoot, { recursive: true }, (_eventType, filename) => {
        if (!filename || filename.includes('url-ledger.json')) return;
        const absChanged = path.resolve(watchRoot, filename);
        if (absChanged === resolvedOutRoot || absChanged.startsWith(resolvedOutRoot + path.sep)) {
          return;
        }
        lastChanged = filename;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          void runRebuild();
        }, 200);
      });
      watcher.on('error', (err) => {
        console.error(`[watch] File watcher error: ${err.message}`);
      });
      console.log(`Watching ${watchRoot} for changes (auto-rebuilds on save)...`);
    } catch {
      // Recursive fs.watch unavailable on this platform; server still works cleanly
    }
  }

  const shutdown = () => {
    watcher?.close();
    for (const s of servers) s.close();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function readR2ConfigFromEnv(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID ?? '';
  const bucket = process.env.R2_BUCKET ?? '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID ?? '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY ?? '';
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL ?? '';
  const endpoint = process.env.R2_ENDPOINT;

  if (!accountId || !bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new Error(
      'Missing R2 environment variables. Required: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL.'
    );
  }
  return { accountId, bucket, accessKeyId, secretAccessKey, publicBaseUrl, endpoint };
}

function printHelp(): void {
  console.log(`Didxa Publishing Engine CLI

Usage:
  didxa build      [portal] [--content <dir>] [--out <dir>] [--drafts] [--update-ledger]
  didxa check      [portal] [--content <dir>]
  didxa dev        [portal] [--content <dir>] [--out <dir>] [--port 4173]
  didxa archive    [portal] [--content <dir>] [--out <dir>] [--archive-dir <dir>]
  didxa media push [portal] [--content <dir>] [--dry-run]
  didxa sync       [portal] [--content <dir>] [--drive-folder <id>] [--from-dir <dir>] [--dry-run]
  didxa deploy     [portal] [--content <dir>] [--out <dir>] [--target cloudflare-pages] [--project <name>] [--branch <name>] [--dry-run]
  didxa new        <essay|post|release|room|page> "<title>" [--portal <id>] [--content <dir>]
  didxa init       <portal-id> [--content <dir>] [--title "..."] [--base-url "https://..."]

Options:
  --content <dir>      Content repository root containing portals/ (default: cwd)
  --out <dir>          Output directory for compiled sites (default: ./dist)
  --portal <id>        Target a single portal instead of all discovered portals
  --drafts             Include draft: true entries in build output (always on in dev)
  --update-ledger      Append newly published URLs to url-ledger.json (build only)
  --port <num>         Starting port for dev preview servers (default: 4173)
  --archive-dir <dir>  Output directory for offline snapshots (default: ./archives)
  --drive-folder <id>  Google Drive folder ID to sync from (or set driveFolderId in sync.yaml)
  --from-dir <dir>     Sync from a local directory mirror instead of Google Drive
  --target <provider>  Deploy adapter target (default: cloudflare-pages)
  --project <name>     Override Cloudflare Pages project name for deploy
  --branch <name>      Deploy preview branch name (for PR previews)
  --dry-run            Preview uploads, sync changes, or deploys without writing
  -h, --help           Show this help message

R2 media push environment variables:
  R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL
Cloudflare Pages deploy environment variables:
  CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
Google Drive sync environment variables (optional REST mode):
  DIDXA_DRIVE_FOLDER_ID, GOOGLE_DRIVE_ACCESS_TOKEN
`);
}

async function runNewCommand(args: CliArgs): Promise<void> {
  const kind = args.positional[1] as ContentKind | undefined;
  const title = args.positional.slice(2).join(' ').trim();
  const validKinds = new Set<ContentKind>(['essay', 'post', 'release', 'room', 'page']);

  if (!kind || !validKinds.has(kind) || !title) {
    throw new Error(
      'Usage: didxa new <essay|post|release|room|page> "<title>" [--portal <id>] [--content <dir>]'
    );
  }

  const portalDirs = await discoverPortals(args.contentRoot);
  let targetPortalDir: string | undefined;
  if (args.portalId) {
    targetPortalDir = portalDirs.find((d) => path.basename(d) === args.portalId);
    if (!targetPortalDir) {
      throw new Error(
        `Portal "${args.portalId}" not found. Available portals: ${portalDirs.map((d) => path.basename(d)).join(', ')}`
      );
    }
  } else if (portalDirs.length === 1) {
    targetPortalDir = portalDirs[0];
  } else {
    throw new Error(
      `Multiple portals found (${portalDirs.map((d) => path.basename(d)).join(', ')}). Specify --portal <id>.`
    );
  }

  const slug = slugify(title) || 'untitled';
  const today = new Date().toISOString().slice(0, 10);
  const folderMap: Record<ContentKind, string> = {
    essay: 'essays',
    post: 'posts',
    release: 'releases',
    room: 'rooms',
    page: 'pages',
  };

  const targetDir = path.join(targetPortalDir, 'content', folderMap[kind]);
  const targetFile = path.join(targetDir, `${slug}.md`);
  try {
    await fs.access(targetFile);
    throw new Error(`File already exists: ${targetFile}`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('File already exists:')) throw err;
  }

  await fs.mkdir(targetDir, { recursive: true });

  const fmLines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `publishedAt: ${today}`,
    'draft: true',
    'summary: ""',
  ];
  if (kind === 'release') {
    fmLines.push(`project: ${slug}`, 'version: v0.1.0');
  } else if (kind === 'room') {
    fmLines.push('layout: canvas', `island: islands/${slug}.ts`);
  }
  fmLines.push('---', '', `# ${title}`, '', 'Write here.', '');

  await fs.writeFile(targetFile, fmLines.join('\n'), 'utf8');

  if (kind === 'room') {
    const islandFile = path.join(targetPortalDir, 'islands', `${slug}.ts`);
    await fs.mkdir(path.dirname(islandFile), { recursive: true });
    try {
      await fs.access(islandFile);
    } catch {
      const safeCommentTitle = title.replace(/[\r\n]+/g, ' ');
      await fs.writeFile(
        islandFile,
        `// Interactive island for ${safeCommentTitle}\nconst root = document.getElementById('didxa-canvas-root');\nconsole.log('Mounted island:', root?.dataset.slug);\n`,
        'utf8'
      );
    }
  }

  console.log(`Created ${kind} draft -> ${targetFile}`);
}

async function runInitCommand(args: CliArgs): Promise<void> {
  const rawPortalId = args.positional[1]?.trim();
  if (!rawPortalId) {
    throw new Error(
      'Usage: didxa init <portal-id> [--content <dir>] [--title "..."] [--base-url "https://..."]'
    );
  }
  const portalId = slugify(rawPortalId);
  if (!portalId) {
    throw new Error(`Invalid portal ID "${rawPortalId}". Use lowercase letters, numbers, and hyphens.`);
  }

  const portalDir = path.join(args.contentRoot, 'portals', portalId);
  try {
    await fs.access(path.join(portalDir, 'portal.yaml'));
    throw new Error(`Portal "${portalId}" already exists at ${portalDir}`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Portal "')) throw err;
  }

  const title =
    args.title?.trim() ||
    portalId
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  const baseUrl = args.baseUrl?.trim() || `https://${portalId}.example.org`;
  const today = new Date().toISOString().slice(0, 10);

  await fs.mkdir(path.join(portalDir, 'content', 'posts'), { recursive: true });
  await fs.mkdir(path.join(portalDir, 'theme'), { recursive: true });

  await fs.writeFile(
    path.join(portalDir, 'portal.yaml'),
    `id: ${portalId}
title: ${JSON.stringify(title)}
tagline: "A new Didxa portal."
description: ${JSON.stringify(`Essays, notes, and publications from ${title}.`)}
baseUrl: ${JSON.stringify(baseUrl)}
language: en
colorScheme: auto
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(portalDir, 'theme', 'theme.css'),
    `@layer theme {
  /* Override any Layer-1 tokens below; base.css provides full light + auto dark defaults. */
  :root {
    --dx-accent: #2c4c7e;
  }

  @media (prefers-color-scheme: dark) {
    :root[data-color-scheme="auto"] {
      --dx-accent: #8cb4f5;
    }
  }
}
`,
    'utf8'
  );

  await fs.writeFile(path.join(portalDir, 'redirects.yaml'), 'redirects: []\n', 'utf8');

  await fs.writeFile(
    path.join(portalDir, 'content', 'posts', 'hello-world.md'),
    `---
title: ${JSON.stringify(`Hello from ${title}`)}
publishedAt: ${today}
summary: ${JSON.stringify(`First note in ${title}.`)}
---

Welcome to **${title}**. Edit this file or run \`didxa new essay "My First Essay" --portal ${portalId}\`.
`,
    'utf8'
  );

  console.log(`Initialized portal "${portalId}" -> ${portalDir}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || args.command === 'help') {
    printHelp();
    return;
  }

  if (args.command === 'new') {
    await runNewCommand(args);
    return;
  }

  if (args.command === 'init') {
    await runInitCommand(args);
    return;
  }

  if (args.command === 'sync') {
    const syncConfig = await loadSyncConfig(args.contentRoot);
    const folderId = args.driveFolderId ?? syncConfig.driveFolderId ?? process.env.DIDXA_DRIVE_FOLDER_ID;
    const accessToken = process.env.GOOGLE_DRIVE_ACCESS_TOKEN;

    const source = args.fromDir
      ? createLocalDirSyncSource(args.fromDir)
      : folderId
        ? accessToken
          ? createDriveRestSyncSource(folderId, accessToken)
          : createGdriveCliSyncSource(folderId)
        : null;

    if (!source) {
      throw new Error(
        'Missing Google Drive folder ID. Pass --drive-folder <id>, set driveFolderId in sync.yaml, set DIDXA_DRIVE_FOLDER_ID, or pass --from-dir <local-dir>.'
      );
    }

    const summary = await syncPortalsFromSource({
      contentRoot: args.contentRoot,
      source,
      portalId: args.portalId,
      dryRun: args.dryRun,
      defaultDraft: syncConfig.defaultDraft ?? true,
    });

    console.log(
      `Didxa sync (${summary.source})${summary.dryRun ? ' [dry-run]' : ''}: ${summary.created} created, ${summary.updated} updated, ${summary.unchanged} unchanged`
    );
    for (const item of summary.results) {
      const icon = item.action === 'created' ? '+' : item.action === 'updated' ? '~' : '=';
      const imgNote = item.extractedImages > 0 ? ` (${item.extractedImages} image${item.extractedImages === 1 ? '' : 's'} extracted)` : '';
      console.log(`  ${icon} [${item.portalId}] ${item.title} -> ${path.relative(args.contentRoot, item.filePath)}${imgNote}`);
    }
    return;
  }

  if (args.command === 'deploy') {
    const results = await buildAllPortals({
      contentRoot: args.contentRoot,
      outRoot: args.outRoot,
      portalId: args.portalId,
    });
    let errorCount = 0;
    for (const res of results) {
      for (const issue of res.issues) {
        const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
        console.error(`  ${prefix} [${issue.code}]: ${issue.message}`);
        if (issue.level === 'error') errorCount++;
      }
    }
    if (errorCount > 0) {
      console.error(`\nDidxa deploy aborted with ${errorCount} build error(s).`);
      process.exit(1);
    }

    for (const res of results) {
      const targetName = args.deployTarget ?? res.portal.deploy?.target ?? 'cloudflare-pages';
      const target = resolveDeployTarget(targetName);
      const deployed = await target.deploy({
        portal: res.portal,
        portalDir: res.portalDir,
        outDir: res.outDir,
        projectName: args.deployProject,
        branch: args.deployBranch,
        dryRun: args.dryRun,
      });
      if (deployed.dryRun) {
        console.log(
          `[${res.portal.id}] deploy (dry-run -> ${deployed.target}/${deployed.projectName}): ${deployed.command.join(' ')}`
        );
      } else {
        console.log(
          `[${res.portal.id}] Deployed to ${deployed.target} (${deployed.projectName})${deployed.url ? ` -> ${deployed.url}` : ''}`
        );
      }
    }
    return;
  }

  if (args.command === 'media') {
    if (args.subcommand !== 'push') {
      throw new Error('Usage: didxa media push [portal] [--content <dir>] [--dry-run]');
    }
    const portalDirs = await discoverPortals(args.contentRoot);
    const selected = args.portalId
      ? portalDirs.filter((d) => path.basename(d) === args.portalId)
      : portalDirs;

    if (selected.length === 0) {
      throw new Error(
        args.portalId
          ? `Portal "${args.portalId}" not found. Available portals: ${portalDirs.map((d) => path.basename(d)).join(', ')}`
          : `No portals found under ${args.contentRoot}`
      );
    }

    const config = args.dryRun
      ? {
          accountId: process.env.R2_ACCOUNT_ID ?? 'dry-run',
          bucket: process.env.R2_BUCKET ?? 'dry-run',
          accessKeyId: process.env.R2_ACCESS_KEY_ID ?? 'dry-run',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? 'dry-run',
          publicBaseUrl: process.env.R2_PUBLIC_BASE_URL ?? 'https://media.example.org',
        }
      : readR2ConfigFromEnv();

    for (const portalDir of selected) {
      const id = path.basename(portalDir);
      const mediaDir = path.join(portalDir, 'media');
      const res = await pushMediaToR2(mediaDir, id, config, { dryRun: args.dryRun });
      const uploadCount = args.dryRun ? res.plan.toUpload.length : res.uploaded.length;
      const verb = args.dryRun ? 'to upload' : 'uploaded';
      console.log(
        `[${id}] media push${args.dryRun ? ' (dry-run)' : ''}: ${uploadCount} ${verb}, ${res.plan.unchanged.length} unchanged, ${res.plan.deleted.length} removed locally`
      );
      if (args.dryRun) {
        for (const item of res.plan.toUpload) {
          console.log(`  + ${item.relativePath} (${formatBytes(item.size)})`);
        }
      } else {
        for (const item of res.uploaded) {
          console.log(`  -> ${item.publicUrl}`);
        }
      }
    }
    return;
  }

  if (args.command === 'archive') {
    const results = await buildAllPortals({
      contentRoot: args.contentRoot,
      outRoot: args.outRoot,
      portalId: args.portalId,
    });
    let errorCount = 0;
    for (const res of results) {
      for (const issue of res.issues) {
        const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
        console.error(`  ${prefix} [${issue.code}]: ${issue.message}`);
        if (issue.level === 'error') errorCount++;
      }
    }
    if (errorCount > 0) {
      console.error(`\nDidxa archive aborted with ${errorCount} error(s).`);
      process.exit(1);
    }
    for (const res of results) {
      const archived = await archivePortalOutput(res.outDir, res.portal.id, args.archiveDir);
      console.log(
        `[${res.portal.id}] Archived ${archived.manifest.fileCount} files (${formatBytes(archived.manifest.totalBytes)}) -> ${archived.snapshotDir}${archived.tarballPath ? ` (+ ${archived.tarballPath})` : ''}`
      );
    }
    return;
  }

  if (args.command === 'check') {
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-check-'));
    try {
      const results = await buildAllPortals({
        contentRoot: args.contentRoot,
        outRoot: tmpOut,
        portalId: args.portalId,
        includeDrafts: args.includeDrafts,
        updateLedger: false,
      });

      let errorCount = 0;
      let warnCount = 0;
      for (const res of results) {
        console.log(
          `[${res.portal.id}] Checked ${res.documents.length} docs (${res.publishedUrls.length} pages, ${res.redirects.length} redirects)`
        );
        for (const issue of res.issues) {
          const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
          console.error(`  ${prefix} [${issue.code}]: ${issue.message}`);
          if (issue.level === 'error') errorCount++;
          else warnCount++;
        }
      }

      if (errorCount > 0) {
        console.error(
          `\nDidxa check failed with ${errorCount} error(s) and ${warnCount} warning(s).`
        );
        process.exitCode = 1;
        return;
      }
      if (warnCount > 0) {
        console.log(`\nDidxa check passed with ${warnCount} warning(s).`);
      }
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
    return;
  }

  if (args.command === 'build' || args.command === 'dev') {
    if (args.command === 'build' && args.includeDrafts && args.updateLedger) {
      throw new Error(
        'Cannot combine --drafts with --update-ledger: unpublished draft URLs must not be locked into url-ledger.json.'
      );
    }
    const results = await buildAllPortals({
      contentRoot: args.contentRoot,
      outRoot: args.outRoot,
      portalId: args.portalId,
      includeDrafts: args.includeDrafts || args.command === 'dev',
      updateLedger: args.updateLedger && args.command === 'build',
    });

    let errorCount = 0;
    let warnCount = 0;
    for (const res of results) {
      console.log(
        `[${res.portal.id}] Built ${res.documents.length} docs (${res.publishedUrls.length} pages, ${res.redirects.length} redirects) -> ${res.outDir}`
      );
      for (const issue of res.issues) {
        const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
        console.error(`  ${prefix} [${issue.code}]: ${issue.message}`);
        if (issue.level === 'error') errorCount++;
        else warnCount++;
      }
    }

    if (errorCount > 0) {
      console.error(
        `\nDidxa ${args.command} failed with ${errorCount} error(s) and ${warnCount} warning(s).`
      );
      process.exit(1);
    }

    if (args.command === 'dev') {
      await startDevServer(
        args.outRoot,
        results.map((r) => ({ id: r.portal.id, outDir: r.outDir })),
        args.port,
        { contentRoot: args.contentRoot, portalId: args.portalId }
      );
    }
    return;
  }

  console.error(`Unknown command: ${args.command}. Run \`didxa --help\` for usage.`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
