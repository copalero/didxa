#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildAllPortals } from '../builder/build.js';

interface CliArgs {
  command: string;
  portalId?: string;
  contentRoot: string;
  outRoot: string;
  port: number;
  includeDrafts: boolean;
  updateLedger: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const positional: string[] = [];
  let contentRoot = process.cwd();
  let outRoot = path.resolve(process.cwd(), 'dist');
  let port = 4173;
  let includeDrafts = false;
  let updateLedger = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--content' && argv[i + 1]) {
      contentRoot = path.resolve(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      outRoot = path.resolve(argv[++i]);
    } else if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if (arg === '--drafts') {
      includeDrafts = true;
    } else if (arg === '--update-ledger') {
      updateLedger = true;
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  return {
    command: positional[0] ?? 'help',
    portalId: positional[1],
    contentRoot,
    outRoot,
    port,
    includeDrafts,
    updateLedger,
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

async function startDevServer(outRoot: string, portalIds: string[], port: number): Promise<void> {
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];

    // Root index shows links to all built portals
    if (urlPath === '/' && portalIds.length > 1) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const links = portalIds
        .map((id) => `<li><a href="/${id}/">${id}</a></li>`)
        .join('\n');
      res.end(`<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem;"><h1>Didxa Local Preview</h1><ul>${links}</ul></body></html>`);
      return;
    }

    // Serve either /<portal>/... or directly from single portal
    let targetFile = path.join(outRoot, urlPath);
    if (portalIds.length === 1 && !urlPath.startsWith(`/${portalIds[0]}/`)) {
      targetFile = path.join(outRoot, portalIds[0], urlPath);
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
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not found: ${urlPath}`);
    }
  });

  server.listen(port, () => {
    console.log(`Didxa preview server running at http://localhost:${port}/`);
    for (const id of portalIds) {
      console.log(`  - ${id}: http://localhost:${port}/${portalIds.length > 1 ? `${id}/` : ''}`);
    }
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.command === 'help' || args.command === '--help') {
    console.log(`Didxa Publishing Engine CLI

Usage:
  didxa build [portal] [--content <dir>] [--out <dir>] [--drafts] [--update-ledger]
  didxa check [portal] [--content <dir>] [--out <dir>]
  didxa dev   [portal] [--content <dir>] [--out <dir>] [--port 4173] [--drafts]
`);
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
