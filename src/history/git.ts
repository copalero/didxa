import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { CompiledDocument, PortalConfig, RevisionEntry } from '../types.js';

const execFileAsync = promisify(execFile);

const RECORD_SEP = '\x1e';
const FIELD_SEP = '\x1f';
const MAX_DIFF_LINES = 250;

export interface HistoryOptions {
  maxRevisions?: number;
  includeDiff?: boolean;
  /** Optional ISO date/timestamp cutoff passed to `git log --since` */
  since?: string;
}

/**
 * Determine whether a compiled document should emit a Git-backed `/history/` page (ADR-008).
 * Enabled by default for essays, posts, and releases unless disabled on the portal or document.
 */
export function shouldEmitHistory(portal: PortalConfig, doc: CompiledDocument): boolean {
  if (doc.frontmatter.history === false) return false;
  if (portal.history === false && doc.frontmatter.history !== true) return false;
  if (doc.frontmatter.history === true) return true;
  if (doc.frontmatter.layout === 'canvas') return false;
  return (
    doc.frontmatter.kind === 'essay' ||
    doc.frontmatter.kind === 'post' ||
    doc.frontmatter.kind === 'release'
  );
}

/**
 * Read Git revision history for a single content file using `git log --follow`.
 * Gracefully returns an empty array if `filePath` is untracked or outside a Git repository.
 */
export async function getDocumentRevisions(
  filePath: string,
  options: HistoryOptions = {}
): Promise<RevisionEntry[]> {
  const maxRevisions = options.maxRevisions ?? 50;
  const includeDiff = options.includeDiff ?? true;
  const resolved = path.resolve(filePath);
  const cwd = path.dirname(resolved);

  let rawLog = '';
  try {
    const gitArgs = [
      'log',
      '--follow',
      `-n`,
      String(maxRevisions),
      ...(options.since ? [`--since=${options.since}`] : []),
      `--format=${RECORD_SEP}%H${FIELD_SEP}%h${FIELD_SEP}%cs${FIELD_SEP}%cI${FIELD_SEP}%s${FIELD_SEP}%an`,
      '--',
      resolved,
    ];
    const { stdout } = await execFileAsync('git', gitArgs, {
      cwd,
      maxBuffer: 4 * 1024 * 1024,
    });
    rawLog = stdout;
  } catch {
    return [];
  }

  const records = rawLog
    .split(RECORD_SEP)
    .map((r) => r.trim())
    .filter(Boolean);

  if (records.length === 0) return [];

  const revisions: RevisionEntry[] = [];
  for (const rec of records) {
    const [hash, shortHash, date, isoDate, subject, author] = rec.split(FIELD_SEP);
    if (!hash || !shortHash) continue;

    let addedLines = 0;
    let removedLines = 0;
    let diff: string | undefined;

    if (includeDiff) {
      try {
        const { stdout: patchOut } = await execFileAsync(
          'git',
          ['show', '--format=', '--unified=2', '--no-color', hash, '--', resolved],
          { cwd, maxBuffer: 2 * 1024 * 1024 }
        );
        const rawLines = patchOut.replace(/\r\n/g, '\n').split('\n');
        const diffBodyLines: string[] = [];
        let inHunk = false;

        for (const line of rawLines) {
          if (line.startsWith('@@')) {
            inHunk = true;
            diffBodyLines.push(line);
            continue;
          }
          if (!inHunk) continue;
          if (line.startsWith('+') && !line.startsWith('+++')) {
            addedLines++;
          } else if (line.startsWith('-') && !line.startsWith('---')) {
            removedLines++;
          }
          diffBodyLines.push(line);
        }

        if (diffBodyLines.length > 0) {
          if (diffBodyLines.length > MAX_DIFF_LINES) {
            diff =
              diffBodyLines.slice(0, MAX_DIFF_LINES).join('\n') +
              `\n... (${diffBodyLines.length - MAX_DIFF_LINES} more diff lines truncated)`;
          } else {
            diff = diffBodyLines.join('\n').trimEnd();
          }
        }
      } catch {
        // Non-fatal: commit may have renamed the file from a different path; keep metadata entry
      }
    }

    revisions.push({
      hash,
      shortHash,
      date: date ?? '',
      isoDate: isoDate ?? '',
      subject: subject ?? '',
      author: author ?? '',
      addedLines,
      removedLines,
      diff,
    });
  }

  return revisions;
}
