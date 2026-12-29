import matter from 'gray-matter';
import { unified, type PluggableList } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import path from 'node:path';
import type { ContentKind, Frontmatter, LayoutKind } from '../types.js';

const VALID_KINDS = new Set<ContentKind>(['post', 'essay', 'release', 'room', 'page']);
const VALID_LAYOUTS = new Set<LayoutKind>(['default', 'essay', 'post', 'release', 'home', 'canvas']);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface MarkdownRenderOptions {
  /** Optional extra remark AST plugins (e.g., linguistic interlinear glosses in v0.2) */
  remarkPlugins?: PluggableList;
  /** Optional extra rehype HTML AST plugins */
  rehypePlugins?: PluggableList;
}

export interface ParsedMarkdown {
  frontmatter: Frontmatter;
  html: string;
  plainText: string;
  wordCount: number;
  readingTimeMinutes: number;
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
    const seen = new Map<string, number>();
    const visit = (node: any) => {
      if (node && node.type === 'heading' && node.depth >= 2 && node.depth <= 4) {
        const text = extractNodeText(node);
        const base = slugifyHeading(text) || 'section';
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        const id = count === 0 ? base : `${base}-${count + 1}`;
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
  if (kind === 'release' && (!project || !version)) {
    throw new Error(
      `Release document ${sourcePath} must declare both "project" and "version" in frontmatter.`
    );
  }

  const publishedAt =
    rawData.publishedAt instanceof Date
      ? rawData.publishedAt.toISOString().slice(0, 10)
      : typeof rawData.publishedAt === 'string'
        ? rawData.publishedAt.trim()
        : undefined;

  const updatedAt =
    rawData.updatedAt instanceof Date
      ? rawData.updatedAt.toISOString().slice(0, 10)
      : typeof rawData.updatedAt === 'string'
        ? rawData.updatedAt.trim()
        : undefined;

  const tags = Array.isArray(rawData.tags)
    ? rawData.tags.map((t) => String(t).trim()).filter(Boolean)
    : undefined;

  const aliases = Array.isArray(rawData.aliases)
    ? rawData.aliases.map((a) => String(a).trim()).filter(Boolean)
    : undefined;

  return {
    title,
    kind,
    slug,
    summary: typeof rawData.summary === 'string' ? rawData.summary.trim() : undefined,
    publishedAt,
    updatedAt,
    draft: rawData.draft === true,
    tags,
    layout,
    island: typeof rawData.island === 'string' ? rawData.island.trim() : undefined,
    project,
    version,
    aliases,
  };
}

export async function renderMarkdownFile(
  rawFileContent: string,
  sourcePath: string,
  options: MarkdownRenderOptions = {}
): Promise<ParsedMarkdown> {
  const parsed = matter(rawFileContent);
  const frontmatter = validateFrontmatter(parsed.data, sourcePath);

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
  const html = String(vfile);

  const plainText = html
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
  };
}
