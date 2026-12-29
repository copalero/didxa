import matter from 'gray-matter';
import { unified, type PluggableList } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import path from 'node:path';
import type { CheckIssue, ContentKind, Frontmatter, LayoutKind } from '../types.js';

const VALID_KINDS = new Set<ContentKind>(['post', 'essay', 'release', 'room', 'page']);
const VALID_LAYOUTS = new Set<LayoutKind>(['default', 'essay', 'post', 'release', 'home', 'canvas']);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KNOWN_FRONTMATTER_KEYS = new Set([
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
  'minimalCss',
  'project',
  'version',
  'aliases',
  'history',
  'ogImage',
  'sourceDocId',
]);
const KEY_SUGGESTIONS: Record<string, string> = {
  date: 'publishedAt',
  published: 'draft (set draft: true to hide)',
  isDraft: 'draft',
  alias: 'aliases',
  tag: 'tags',
  description: 'summary',
};

export interface MarkdownRenderOptions {
  /** Optional extra remark AST plugins (e.g., linguistic interlinear glosses in v0.2) */
  remarkPlugins?: PluggableList;
  /** Optional extra rehype HTML AST plugins */
  rehypePlugins?: PluggableList;
  /** When true, skip strict validation and rendering for files marked draft: true */
  skipDrafts?: boolean;
}

export interface ParsedMarkdown {
  frontmatter: Frontmatter;
  html: string;
  plainText: string;
  wordCount: number;
  readingTimeMinutes: number;
  warnings?: CheckIssue[];
  skippedDraft?: boolean;
}

/**
 * Custom remark AST transform: attaches deterministic anchor IDs to headings
 * for persistent in-page citations without relying on third-party slugger bloat.
 */
function slugifyHeading(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function extractNodeText(node: any): string {
  if (!node) return '';
  if (typeof node.value === 'string') return node.value;
  if (Array.isArray(node.children)) {
    return node.children.map(extractNodeText).join('');
  }
  return '';
}

function remarkHeadingAnchors() {
  return (tree: any) => {
    const usedIds = new Set<string>();
    const visit = (node: any) => {
      if (node && node.type === 'heading' && node.depth >= 2 && node.depth <= 4) {
        const text = extractNodeText(node);
        const base = slugifyHeading(text) || 'section';
        let id = base;
        let suffix = 2;
        while (usedIds.has(id)) {
          id = `${base}-${suffix++}`;
        }
        usedIds.add(id);
        node.data = node.data ?? {};
        node.data.hProperties = { ...(node.data.hProperties ?? {}), id };
      }
      if (Array.isArray(node?.children)) {
        for (const child of node.children) visit(child);
      }
    };
    visit(tree);
  };
}

function inferKindFromPath(sourcePath: string): ContentKind | undefined {
  const normalized = sourcePath.split(path.sep).join('/');
  if (normalized.includes('/posts/')) return 'post';
  if (normalized.includes('/essays/')) return 'essay';
  if (normalized.includes('/releases/')) return 'release';
  if (normalized.includes('/rooms/')) return 'room';
  if (normalized.includes('/pages/')) return 'page';
  return undefined;
}

export function validateFrontmatter(
  rawData: Record<string, unknown>,
  sourcePath: string
): Frontmatter {
  const title = typeof rawData.title === 'string' ? rawData.title.trim() : '';
  if (!title) {
    throw new Error(`Missing required frontmatter "title" in ${sourcePath}`);
  }

  const inferredKind = inferKindFromPath(sourcePath);
  const kind = (rawData.kind ?? inferredKind ?? 'page') as ContentKind;
  if (!VALID_KINDS.has(kind)) {
    throw new Error(
      `Invalid frontmatter "kind" (${String(rawData.kind)}) in ${sourcePath}. Expected one of: ${[...VALID_KINDS].join(', ')}`
    );
  }

  const baseName = path.basename(sourcePath, path.extname(sourcePath));
  const parentName = path.basename(path.dirname(sourcePath));
  const isSectionDir = new Set(['content', 'posts', 'essays', 'releases', 'rooms', 'pages']).has(parentName);
  const inferredName = baseName.toLowerCase() === 'index' && !isSectionDir ? parentName : baseName;
  const slug =
    typeof rawData.slug === 'string' && rawData.slug.trim()
      ? rawData.slug.trim()
      : inferredName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');

  if (slug !== 'index' && !SLUG_PATTERN.test(slug)) {
    throw new Error(
      `Invalid slug "${slug}" in ${sourcePath}. Use lowercase kebab-case (e.g., "my-essay-slug").`
    );
  }

  let layout = rawData.layout as LayoutKind | undefined;
  if (layout !== undefined && !VALID_LAYOUTS.has(layout)) {
    throw new Error(
      `Invalid frontmatter "layout" (${String(layout)}) in ${sourcePath}. Expected one of: ${[...VALID_LAYOUTS].join(', ')}`
    );
  }
  if (!layout) {
    if (kind === 'room') layout = 'canvas';
    else if (kind === 'essay') layout = 'essay';
    else if (kind === 'post') layout = 'post';
    else if (kind === 'release') layout = 'release';
    else layout = 'default';
  }

  const project = typeof rawData.project === 'string' ? rawData.project.trim() : undefined;
  const version = typeof rawData.version === 'string' ? rawData.version.trim() : undefined;
  const SAFE_SEGMENT = /^[a-z0-9][a-z0-9._+-]*$/i;
  if (kind === 'release') {
    if (!project || !version) {
      throw new Error(
        `Release document ${sourcePath} must declare both "project" and "version" in frontmatter.`
      );
    }
    if (!SAFE_SEGMENT.test(project) || project === '.' || project === '..' || project.includes('..')) {
      throw new Error(
        `Invalid release "project" ("${project}") in ${sourcePath}. Must be a safe URL segment without slashes or "..".`
      );
    }
    if (!SAFE_SEGMENT.test(version) || version === '.' || version === '..' || version.includes('..')) {
      throw new Error(
        `Invalid release "version" ("${version}") in ${sourcePath}. Must be a safe URL segment without slashes or "..".`
      );
    }
  }

  const publishedAt =
    rawData.publishedAt instanceof Date
      ? !Number.isNaN(rawData.publishedAt.getTime())
        ? rawData.publishedAt.toISOString().slice(0, 10)
        : 'Invalid Date'
      : typeof rawData.publishedAt === 'string'
        ? rawData.publishedAt.trim()
        : undefined;

  const updatedAt =
    rawData.updatedAt instanceof Date
      ? !Number.isNaN(rawData.updatedAt.getTime())
        ? rawData.updatedAt.toISOString().slice(0, 10)
        : 'Invalid Date'
      : typeof rawData.updatedAt === 'string'
        ? rawData.updatedAt.trim()
        : undefined;

  const tags = Array.isArray(rawData.tags)
    ? rawData.tags.map((t) => String(t).trim()).filter(Boolean)
    : undefined;

  let aliases: string[] | undefined;
  if (Array.isArray(rawData.aliases)) {
    aliases = [];
    for (const rawAlias of rawData.aliases) {
      const a = String(rawAlias).trim();
      if (!a) continue;
      if (/[\s\x00-\x1F\x7F]/.test(a)) {
        throw new Error(
          `Invalid alias ("${a.replace(/[\r\n]/g, '\\n')}") in ${sourcePath}: aliases cannot contain whitespace or control characters.`
        );
      }
      aliases.push(a);
    }
    if (aliases.length === 0) aliases = undefined;
  }

  const rawIsland = typeof rawData.island === 'string' ? rawData.island.trim() : undefined;
  const island = rawIsland ? rawIsland.replace(/\\/g, '/') : undefined;
  if (island) {
    if (path.isAbsolute(island) || island.includes('\0')) {
      throw new Error(
        `Invalid island path ("${island}") in ${sourcePath}: island path must be relative to the portal directory.`
      );
    }
  }

  const isDraft = isRawDraft(rawData);
  const minimalCss =
    typeof rawData.minimalCss === 'boolean' ? rawData.minimalCss : undefined;
  const history =
    typeof rawData.history === 'boolean' ? rawData.history : undefined;
  const ogImage =
    typeof rawData.ogImage === 'string' && rawData.ogImage.trim()
      ? rawData.ogImage.trim()
      : undefined;
  const sourceDocId =
    typeof rawData.sourceDocId === 'string' && rawData.sourceDocId.trim()
      ? rawData.sourceDocId.trim()
      : undefined;

  return {
    title,
    kind,
    slug,
    summary: typeof rawData.summary === 'string' ? rawData.summary.trim() : undefined,
    publishedAt,
    updatedAt,
    draft: isDraft,
    tags,
    layout,
    island,
    minimalCss,
    project,
    version,
    aliases,
    history,
    ogImage,
    sourceDocId,
  };
}

export function isRawDraft(rawData: Record<string, unknown>): boolean {
  if (rawData.draft === true || rawData.draft === 1) return true;
  if (typeof rawData.draft === 'string') {
    const normalized = rawData.draft.trim().toLowerCase();
    return normalized === 'true' || normalized === 'yes' || normalized === '1';
  }
  return false;
}

function collectFrontmatterWarnings(
  rawData: Record<string, unknown>,
  frontmatter: Frontmatter,
  sourcePath: string
): CheckIssue[] {
  const warnings: CheckIssue[] = [];
  for (const key of Object.keys(rawData)) {
    if (!KNOWN_FRONTMATTER_KEYS.has(key)) {
      const suggestion = KEY_SUGGESTIONS[key];
      warnings.push({
        level: 'warning',
        code: 'UNKNOWN_FRONTMATTER_KEY',
        message: suggestion
          ? `Unknown frontmatter key "${key}" in ${sourcePath}. Did you mean "${suggestion}"?`
          : `Unknown frontmatter key "${key}" in ${sourcePath} (ignored).`,
        file: sourcePath,
      });
    }
  }
  for (const [field, val] of [
    ['publishedAt', frontmatter.publishedAt],
    ['updatedAt', frontmatter.updatedAt],
  ] as const) {
    if (val && Number.isNaN(Date.parse(val))) {
      warnings.push({
        level: 'warning',
        code: 'INVALID_DATE',
        message: `Frontmatter "${field}" ("${val}") in ${sourcePath} is not a valid ISO date (expected YYYY-MM-DD).`,
        file: sourcePath,
      });
    }
  }
  return warnings;
}

export async function renderMarkdownFile(
  rawFileContent: string,
  sourcePath: string,
  options: MarkdownRenderOptions = {}
): Promise<ParsedMarkdown> {
  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(rawFileContent, {
      engines: {
        js: () => {
          throw new Error('JavaScript frontmatter engine is disabled for security.');
        },
        javascript: () => {
          throw new Error('JavaScript frontmatter engine is disabled for security.');
        },
      },
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`YAML frontmatter parse error in ${sourcePath}: ${detail}`);
  }

  if (options.skipDrafts && isRawDraft(parsed.data)) {
    return {
      frontmatter: {
        title: typeof parsed.data.title === 'string' ? parsed.data.title : '',
        kind: 'page',
        slug: 'draft',
        draft: true,
      },
      html: '',
      plainText: '',
      wordCount: 0,
      readingTimeMinutes: 1,
      warnings: [],
      skippedDraft: true,
    };
  }

  const frontmatter = validateFrontmatter(parsed.data, sourcePath);
  const warnings = collectFrontmatterWarnings(parsed.data, frontmatter, sourcePath);

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkHeadingAnchors);

  if (options.remarkPlugins) {
    for (const plugin of options.remarkPlugins) {
      processor.use(plugin as any);
    }
  }

  processor
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw);

  if (options.rehypePlugins) {
    for (const plugin of options.rehypePlugins) {
      processor.use(plugin as any);
    }
  }

  processor.use(rehypeStringify);

  const vfile = await processor.process(parsed.content);
  const html = String(vfile).replace(
    /<table\b[\s\S]*?<\/table>/gi,
    (match) => `<div class="dx-table-wrap">${match}</div>`
  );

  const plainText = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const wordCount = plainText ? plainText.split(' ').length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 220));

  return {
    frontmatter,
    html,
    plainText,
    wordCount,
    readingTimeMinutes,
    warnings,
  };
}
