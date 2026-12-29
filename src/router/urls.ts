import fs from 'node:fs/promises';
import path from 'node:path';
import yaml from 'js-yaml';
import type { CheckIssue, Frontmatter, RedirectRule, UrlLedger } from '../types.js';

export function normalizeUrlPath(rawUrl: string): string {
  let u = rawUrl.trim();
  if (!u.startsWith('/')) u = `/${u}`;
  if (u !== '/' && !u.endsWith('/') && !path.posix.basename(u).includes('.')) {
    u = `${u}/`;
  }
  return u;
}

/**
 * Dateless canonical URL grammar per ADR-003:
 *   post    -> /posts/<slug>/
 *   essay   -> /essays/<slug>/
 *   release -> /releases/<project>/<version>/
 *   room    -> /rooms/<slug>/
 *   page    -> / (if slug === 'index') or /<slug>/
 */
export function resolveCanonicalUrl(fm: Frontmatter): string {
  switch (fm.kind) {
    case 'post':
      return `/posts/${fm.slug}/`;
    case 'essay':
      return `/essays/${fm.slug}/`;
    case 'release':
      return `/releases/${fm.project}/${fm.version}/`;
    case 'room':
      return `/rooms/${fm.slug}/`;
    case 'page':
      return fm.slug === 'index' ? '/' : `/${fm.slug}/`;
  }
}

export function urlPathToOutputFile(outDir: string, urlPath: string): string {
  const clean = urlPath.replace(/^\/+/, '');
  if (!clean) return path.join(outDir, 'index.html');
  if (clean.endsWith('/')) return path.join(outDir, clean, 'index.html');
  return path.join(outDir, clean);
}

export async function loadRedirects(redirectsPath: string): Promise<RedirectRule[]> {
  try {
    const content = await fs.readFile(redirectsPath, 'utf8');
    const parsed = yaml.load(content) as unknown;
    if (!parsed) return [];
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as any).redirects)
        ? (parsed as any).redirects
        : [];
    return list.map((entry: unknown, idx: number) => {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`Invalid redirect entry #${idx + 1} in ${redirectsPath}: expected an object with "from" and "to".`);
      }
      const record = entry as Record<string, unknown>;
      const rawFrom = typeof record.from === 'string' ? record.from.trim() : '';
      const rawTo = typeof record.to === 'string' ? record.to.trim() : '';
      if (!rawFrom || !rawTo) {
        throw new Error(
          `Invalid redirect entry #${idx + 1} in ${redirectsPath}: both "from" and "to" must be non-empty strings.`
        );
      }
      return {
        from: normalizeUrlPath(rawFrom),
        to: rawTo,
        status: typeof record.status === 'number' ? record.status : 301,
      };
    });
  } catch (err: any) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

export async function loadUrlLedger(ledgerPath: string): Promise<UrlLedger | null> {
  try {
    const content = await fs.readFile(ledgerPath, 'utf8');
    const parsed = JSON.parse(content) as unknown;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray((parsed as Record<string, unknown>).urls) ||
      !(parsed as Record<string, unknown[]>).urls.every((u) => typeof u === 'string')
    ) {
      throw new Error(
        `Invalid url-ledger.json in ${ledgerPath}: expected a JSON object with a string array "urls".`
      );
    }
    return parsed as UrlLedger;
  } catch (err: any) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeUrlLedger(
  ledgerPath: string,
  portalId: string,
  urls: string[],
  previousLedger?: UrlLedger | null
): Promise<void> {
  const merged = [...(previousLedger?.urls ?? []), ...urls].map(normalizeUrlPath);
  const ledger: UrlLedger = {
    portalId,
    updatedAt: new Date().toISOString(),
    urls: [...new Set(merged)].sort(),
  };
  await fs.writeFile(ledgerPath, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
}

/**
 * Enforces ADR-003 zero silent link rot:
 * 1. Every previously published URL in url-ledger.json MUST either still be
 *    published OR have an explicit redirect rule in redirects.yaml / aliases.
 * 2. Redirects MUST NOT form cycles/loops (e.g. A -> B -> A or A -> A).
 * 3. Internal redirect targets MUST resolve to a valid published URL.
 */
export function validateUrlPersistence(
  previousLedger: UrlLedger | null,
  currentUrls: string[],
  redirects: RedirectRule[]
): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const currentSet = new Set(currentUrls.map(normalizeUrlPath));
  const redirectMap = new Map<string, RedirectRule>();

  for (const rule of redirects) {
    const from = normalizeUrlPath(rule.from);
    if (redirectMap.has(from)) {
      issues.push({
        level: 'error',
        code: 'DUPLICATE_REDIRECT',
        message: `Duplicate redirect source "${from}".`,
      });
    }
    redirectMap.set(from, rule);
  }

  // Validate redirect loops and internal redirect targets
  for (const [from, rule] of redirectMap.entries()) {
    const rawTo = rule.to.trim();
    if (rawTo.startsWith('http://') || rawTo.startsWith('https://')) {
      continue;
    }

    const visited = new Set<string>([from]);
    let cursor = normalizeUrlPath(rawTo);
    let looped = false;

    while (redirectMap.has(cursor)) {
      if (visited.has(cursor)) {
        looped = true;
        break;
      }
      visited.add(cursor);
      const next = redirectMap.get(cursor)!.to.trim();
      if (next.startsWith('http://') || next.startsWith('https://')) {
        cursor = next;
        break;
      }
      cursor = normalizeUrlPath(next);
    }

    if (looped || visited.has(cursor)) {
      issues.push({
        level: 'error',
        code: 'REDIRECT_LOOP',
        message: `Redirect loop detected starting at "${from}" -> "${rawTo}".`,
      });
      continue;
    }

    if (!cursor.startsWith('http://') && !cursor.startsWith('https://') && !currentSet.has(cursor)) {
      issues.push({
        level: 'error',
        code: 'BROKEN_REDIRECT_TARGET',
        message: `Redirect "${from}" points to missing internal target "${rawTo}".`,
      });
    }
  }

  if (previousLedger) {
    for (const oldUrl of previousLedger.urls) {
      const normalized = normalizeUrlPath(oldUrl);
      if (!currentSet.has(normalized) && !redirectMap.has(normalized)) {
        issues.push({
          level: 'error',
          code: 'PERSISTENT_URL_DROPPED',
          message: `Previously published URL "${normalized}" was removed without a 301 redirect in redirects.yaml or frontmatter aliases.`,
        });
      }
    }
  }

  return issues;
}

/**
 * Formats Cloudflare Pages _redirects file (ADR-006).
 */
export function formatCloudflareRedirects(redirects: RedirectRule[]): string {
  return (
    redirects
      .map((r) => {
        const to =
          r.to.startsWith('http://') || r.to.startsWith('https://')
            ? r.to.trim()
            : normalizeUrlPath(r.to);
        return `${normalizeUrlPath(r.from)} ${to} ${r.status ?? 301}`;
      })
      .join('\n') + (redirects.length ? '\n' : '')
  );
}

/**
 * Scans rendered HTML pages for broken internal links (`href`) and local asset references (`src`),
 * resolving both root-relative (`/foo/`) and page-relative (`./img.svg`, `../other/`) paths.
 */
export function checkInternalLinks(
  pages: Array<{ url: string; html: string }>,
  validPaths: Set<string>,
  redirects: RedirectRule[]
): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const redirectSources = new Set(redirects.map((r) => normalizeUrlPath(r.from)));
  const attrRegex = /\b(?:href|src)="([^"]+)"/g;

  for (const page of pages) {
    const pageDir = page.url.endsWith('/') ? page.url : path.posix.dirname(page.url);
    let match: RegExpExecArray | null;
    while ((match = attrRegex.exec(page.html)) !== null) {
      const ref = match[1];
      if (
        !ref ||
        ref.startsWith('http://') ||
        ref.startsWith('https://') ||
        ref.startsWith('//') ||
        ref.startsWith('data:') ||
        ref.startsWith('mailto:') ||
        ref.startsWith('#') ||
        ref.startsWith('tel:')
      ) {
        continue;
      }
      const cleanPath = ref.split('#')[0].split('?')[0];
      if (!cleanPath) continue;

      const resolved = cleanPath.startsWith('/')
        ? cleanPath
        : path.posix.resolve(pageDir, cleanPath);
      const normalized = normalizeUrlPath(resolved);

      if (!validPaths.has(normalized) && !redirectSources.has(normalized)) {
        issues.push({
          level: 'error',
          code: 'BROKEN_INTERNAL_LINK',
          message: `Broken internal link "${ref}" found on page "${page.url}".`,
          file: page.url,
        });
      }
    }
  }

  return issues;
}
