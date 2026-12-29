import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ArchiveFileEntry {
  path: string;
  sha256: string;
  size: number;
}

export interface ArchiveManifest {
  portalId: string;
  createdAt: string;
  fileCount: number;
  totalBytes: number;
  files: ArchiveFileEntry[];
}

export interface ArchiveResult {
  portalId: string;
  snapshotDir: string;
  manifestPath: string;
  tarballPath: string | null;
  manifest: ArchiveManifest;
}

export const ARCHIVE_MANIFEST_FILENAME = 'archive-manifest.json';

function formatDateStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function collectFiles(dir: string, out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
  return out;
}

export async function archivePortalOutput(
  portalOutDir: string,
  portalId: string,
  archiveDir: string
): Promise<ArchiveResult> {
  const cleanPortal = portalId.replace(/^\/+|\/+$/g, '');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanPortal)) {
    throw new Error(
      `Invalid portal ID "${portalId}" for archive: must be lowercase alphanumeric kebab-case.`
    );
  }
  const now = new Date();
  const snapshotName = `${cleanPortal}-${formatDateStamp(now)}`;
  const resolvedArchiveDir = path.resolve(archiveDir);
  const snapshotDir = path.resolve(resolvedArchiveDir, snapshotName);
  if (!snapshotDir.startsWith(resolvedArchiveDir + path.sep)) {
    throw new Error(`Archive snapshot path "${snapshotDir}" escapes archive directory.`);
  }

  await fs.mkdir(resolvedArchiveDir, { recursive: true });
  await fs.rm(snapshotDir, { recursive: true, force: true });
  await fs.cp(portalOutDir, snapshotDir, { recursive: true, dereference: true });

  const allFiles = await collectFiles(snapshotDir);
  const fileEntries: ArchiveFileEntry[] = [];
  let totalBytes = 0;

  for (const absPath of allFiles) {
    const relPath = path.relative(snapshotDir, absPath).replace(/\\/g, '/');
    if (relPath === ARCHIVE_MANIFEST_FILENAME) {
      continue;
    }
    const bytes = await fs.readFile(absPath);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    totalBytes += bytes.byteLength;
    fileEntries.push({
      path: relPath,
      sha256,
      size: bytes.byteLength,
    });
  }

  fileEntries.sort((a, b) => a.path.localeCompare(b.path));

  const manifest: ArchiveManifest = {
    portalId: cleanPortal,
    createdAt: now.toISOString(),
    fileCount: fileEntries.length,
    totalBytes,
    files: fileEntries,
  };

  const manifestPath = path.join(snapshotDir, ARCHIVE_MANIFEST_FILENAME);
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const candidateTarball = path.join(resolvedArchiveDir, `${snapshotName}.tar.gz`);
  let tarballPath: string | null = null;
  try {
    await execFileAsync('tar', ['-czf', candidateTarball, '-C', resolvedArchiveDir, '--', snapshotName]);
    tarballPath = candidateTarball;
  } catch {
    tarballPath = null;
  }

  return {
    portalId: cleanPortal,
    snapshotDir,
    manifestPath,
    tarballPath,
    manifest,
  };
}
