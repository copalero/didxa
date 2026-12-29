#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildAllPortals, discoverPortals } from '../builder/build.js';
import { archivePortalOutput } from '../archive/snapshot.js';
import { pushMediaToR2, type R2Config } from '../media/r2.js';

interface CliArgs {
  command: string;
  subcommand?: string;
  portalId?: string;
  contentRoot: string;
  outRoot: string;
  archiveDir: string;
  port: number;
  includeDrafts: boolean;
  updateLedger: boolean;
  dryRun: boolean;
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

  let portalIdFlag: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--content' && argv[i + 1]) {
      contentRoot = path.resolve(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      outRoot = path.resolve(argv[++i]);
    } else if (arg === '--archive-dir' && argv[i + 1]) {
      archiveDir = path.resolve(argv[++i]);
    } else if (arg === '--portal' && argv[i + 1]) {
      portalIdFlag = argv[++i];
    } else if (arg.startsWith('--portal=')) {
      portalIdFlag = arg.slice('--portal='.length);
    } else if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if (arg === '--drafts') {
      includeDrafts = true;
    } else if (arg === '--update-ledger') {
      updateLedger = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  const command = positional[0] ?? 'help';
  if (command === 'media') {
    return {
      command,
      subcommand: positional[1],
      portalId: portalIdFlag ?? positional[2],
      contentRoot,
      outRoot,
      archiveDir,
      port,
      includeDrafts,
      updateLedger,
      dryRun,
    };
  }

  return {
    command,
    portalId: portalIdFlag ?? positional[1],
    contentRoot,
    outRoot,
    archiveDir,
    port,
    includeDrafts,
    updateLedger,
    dryRun,
  };
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

async function startDevServer(outRoot: string, portalIds: string[], basePort: number): Promise<void> {
  console.log('Didxa preview servers running (one port per portal so root-relative URLs match production):');

  for (let i = 0; i < portalIds.length; i++) {
    const portalId = portalIds[i];
    const portalOutDir = path.resolve(outRoot, portalId);
    const port = basePort + i;

    const server = http.createServer(async (req, res) => {
      const rawPath = (req.url ?? '/').split('?')[0];
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawPath);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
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
        const data = await fs.readFile(targetFile);
        const ext = path.extname(targetFile);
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
    });

    server.listen(port, () => {
      console.log(`  - ${portalId}: http://localhost:${port}/`);
    });
  }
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

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.command === 'help' || args.command === '--help') {
    console.log(`Didxa Publishing Engine CLI

Usage:
  didxa build   [portal] [--content <dir>] [--out <dir>] [--drafts] [--update-ledger]
  didxa check   [portal] [--content <dir>] [--out <dir>]
  didxa dev     [portal] [--content <dir>] [--out <dir>] [--port 4173] [--drafts]
  didxa archive [portal] [--content <dir>] [--out <dir>] [--archive-dir <dir>]
  didxa media push [portal] [--content <dir>] [--dry-run]
`);
    return;
  }

  if (args.command === 'media' && args.subcommand === 'push') {
    const portalDirs = await discoverPortals(args.contentRoot);
    const selected = args.portalId
      ? portalDirs.filter((d) => path.basename(d) === args.portalId)
      : portalDirs;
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
      console.log(
        `[${id}] media push${args.dryRun ? ' (dry-run)' : ''}: ${res.uploaded.length} uploaded, ${res.plan.unchanged.length} unchanged, ${res.plan.deleted.length} removed locally`
      );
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
        `[${res.portal.id}] Archived ${archived.manifest.fileCount} files (${archived.manifest.totalBytes} bytes) -> ${archived.snapshotDir}${archived.tarballPath ? ` (+ ${archived.tarballPath})` : ''}`
      );
    }
    return;
  }

  if (args.command === 'build' || args.command === 'check' || args.command === 'dev') {
    const results = await buildAllPortals({
      contentRoot: args.contentRoot,
      outRoot: args.outRoot,
      portalId: args.portalId,
      includeDrafts: args.includeDrafts || args.command === 'dev',
      updateLedger: args.updateLedger && args.command === 'build',
    });

    let errorCount = 0;
    for (const res of results) {
      console.log(
        `[${res.portal.id}] Built ${res.documents.length} docs (${res.publishedUrls.length} pages, ${res.redirects.length} redirects) -> ${res.outDir}`
      );
      for (const issue of res.issues) {
        const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
        console.error(`  ${prefix} [${issue.code}]: ${issue.message}`);
        if (issue.level === 'error') errorCount++;
      }
    }

    if (errorCount > 0) {
      console.error(`\nDidxa ${args.command} failed with ${errorCount} error(s).`);
      process.exit(1);
    }

    if (args.command === 'dev') {
      await startDevServer(
        args.outRoot,
        results.map((r) => r.portal.id),
        args.port
      );
    }
    return;
  }

  console.error(`Unknown command: ${args.command}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
