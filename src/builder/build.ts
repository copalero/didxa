import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { renderMarkdownFile, type MarkdownRenderOptions } from '../markdown/pipeline.js';
import {
  renderDocumentPage,
  renderHistoryPage,
  renderListingPage,
  renderTagIndexPage,
  renderTagPage,
} from '../render/layouts.js';
import { generateFontsCss, loadPortalLayoutOverrides } from '../render/theme.js';
import { getDocumentRevisions, shouldEmitHistory } from '../history/git.js';
import {
  checkInternalLinks,
  formatCloudflareRedirects,
  loadRedirects,
  loadUrlLedger,
  normalizeUrlPath,
  resolveCanonicalUrl,
  slugifyTag,
  urlPathToOutputFile,
  validateUrlPersistence,
  writeUrlLedger,
} from '../router/urls.js';
import { generateAtomFeed, generateJsonFeed, generateSitemap } from '../feeds/generators.js';
import type {
  CheckIssue,
  CompiledDocument,
  PortalBuildResult,
  PortalConfig,
  RedirectRule,
  TagArchive,
  TagMeta,
} from '../types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_CSS_PATH = path.resolve(__dirname, '../render/base.css');

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(dir: string): Promise<string[]> {
  if (!(await exists(dir))) return [];
  const entries = (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const results: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(full)));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function copyDir(src: string, dest: string): Promise<void> {
  if (!(await exists(src))) return;
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

const PORTAL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_NAV_HREF_PATTERN = /^(\/|https?:\/\/|mailto:)/i;

export async function loadPortalConfig(portalDir: string): Promise<PortalConfig> {
  const configPath = path.join(portalDir, 'portal.yaml');
  const raw = await fs.readFile(configPath, 'utf8');
  const data = yaml.load(raw) as Record<string, unknown>;
  if (!data || typeof data !== 'object') {
    throw new Error(`Invalid portal.yaml in ${portalDir}`);
  }
  const id = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : path.basename(portalDir);
  if (!PORTAL_ID_PATTERN.test(id)) {
    throw new Error(
      `Invalid portal "id" ("${id}") in ${configPath}. Use lowercase alphanumeric kebab-case (e.g., "sanctuary").`
    );
  }
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : id;
  const baseUrl = typeof data.baseUrl === 'string' && data.baseUrl.trim() ? data.baseUrl.trim() : '';
  if (!baseUrl) {
    throw new Error(`portal.yaml in ${portalDir} must define "baseUrl" (ADR-003).`);
  }
  if (/[\r\n]/.test(baseUrl)) {
    throw new Error(`Invalid "baseUrl" in ${configPath}: cannot contain line breaks.`);
  }
  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid "baseUrl" ("${baseUrl}") in ${configPath}: must be a valid http(s) URL.`);
  }
  if (parsedBaseUrl.protocol !== 'http:' && parsedBaseUrl.protocol !== 'https:') {
    throw new Error(`Invalid "baseUrl" ("${baseUrl}") in ${configPath}: protocol must be http: or https:.`);
  }

  let nav: PortalConfig['nav'];
  if (Array.isArray(data.nav)) {
    nav = data.nav.map((entry, idx) => {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`Invalid nav item #${idx + 1} in ${configPath}: expected { label, href }.`);
      }
      const rec = entry as Record<string, unknown>;
      const label = typeof rec.label === 'string' ? rec.label.trim() : '';
      const href = typeof rec.href === 'string' ? rec.href.trim() : '';
      if (!label || !href) {
        throw new Error(`Invalid nav item #${idx + 1} in ${configPath}: "label" and "href" must be non-empty strings.`);
      }
      if (!SAFE_NAV_HREF_PATTERN.test(href)) {
        throw new Error(
          `Invalid nav href ("${href}") in ${configPath}: must start with "/", "http://", "https://", or "mailto:".`
        );
      }
      return { label, href };
    });
  }

  let deploy: PortalConfig['deploy'];
  if (data.deploy && typeof data.deploy === 'object') {
    const dep = data.deploy as Record<string, unknown>;
    const target = dep.target === 'cloudflare-pages' ? 'cloudflare-pages' : undefined;
    const cloudflarePagesProject =
      typeof dep.cloudflarePagesProject === 'string' && dep.cloudflarePagesProject.trim()
        ? dep.cloudflarePagesProject.trim()
        : undefined;
    if (target || cloudflarePagesProject) {
      deploy = { target, cloudflarePagesProject };
    }
  }

  return {
    id,
    title,
    tagline: typeof data.tagline === 'string' ? data.tagline : '',
    description: typeof data.description === 'string' ? data.description : '',
    baseUrl,
    language: typeof data.language === 'string' ? data.language : 'en',
    author: typeof data.author === 'string' ? data.author : undefined,
    location:
      typeof data.location === 'string' && data.location.trim()
        ? data.location.trim()
        : undefined,
    nav,
    footerNote: typeof data.footerNote === 'string' ? data.footerNote : undefined,
    colorScheme:
      data.colorScheme === 'light' || data.colorScheme === 'dark' || data.colorScheme === 'auto'
        ? data.colorScheme
        : 'auto',
    history: typeof data.history === 'boolean' ? data.history : true,
    historySince:
      typeof data.historySince === 'string' && data.historySince.trim()
        ? data.historySince.trim()
        : undefined,
    ogImage:
      typeof data.ogImage === 'string' && data.ogImage.trim()
        ? data.ogImage.trim()
        : undefined,
    tagPages: typeof data.tagPages === 'boolean' ? data.tagPages : undefined,
    deploy,
  };
}

export async function loadTagsMeta(portalDir: string): Promise<Map<string, TagMeta>> {
  const tagsPath = path.join(portalDir, 'tags.yaml');
  const map = new Map<string, TagMeta>();
  if (!(await exists(tagsPath))) return map;
  const raw = await fs.readFile(tagsPath, 'utf8');
  const parsed = yaml.load(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return map;
  for (const [rawKey, val] of Object.entries(parsed as Record<string, unknown>)) {
    const slug = slugifyTag(rawKey);
    if (!slug || !val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const aliases = Array.isArray(rec.aliases)
      ? rec.aliases.map((a) => String(a).trim()).filter(Boolean)
      : undefined;
    map.set(slug, {
      slug,
      ...(typeof rec.title === 'string' && rec.title.trim() ? { title: rec.title.trim() } : {}),
      ...(typeof rec.description === 'string' && rec.description.trim()
        ? { description: rec.description.trim() }
        : {}),
      ...(typeof rec.category === 'string' && rec.category.trim()
        ? { category: rec.category.trim() }
        : {}),
      ...(aliases && aliases.length > 0 ? { aliases } : {}),
    });
  }
  return map;
}

async function bundleIsland(
  entryPath: string,
  portalOutDir: string,
  islandId: string
): Promise<{ scriptUrl: string; styleUrls: string[] }> {
  const islandOutDir = path.join(portalOutDir, 'assets', 'islands', islandId);
  await fs.mkdir(islandOutDir, { recursive: true });

  const { build: viteBuild } = await import('vite');

  const result = await viteBuild({
    configFile: false,
    root: path.dirname(entryPath),
    base: `/assets/islands/${islandId}/`,
    publicDir: false,
    logLevel: 'silent',
    build: {
      outDir: islandOutDir,
      emptyOutDir: true,
      modulePreload: false,
      rollupOptions: {
        input: entryPath,
        output: {
          format: 'es',
          entryFileNames: 'index-[hash].js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: '[name]-[hash][extname]',
        },
      },
    },
  });

  const outputs = Array.isArray(result) ? result : [result];
  let entryFileName: string | undefined;
  for (const out of outputs) {
    if (out && 'output' in out && Array.isArray(out.output)) {
      const entryChunk = out.output.find((item) => item.type === 'chunk' && item.isEntry);
      if (entryChunk) {
        entryFileName = entryChunk.fileName;
        break;
      }
    }
  }

  const producedFiles = await walkFiles(islandOutDir);
  if (!entryFileName) {
    const fallbackJs = producedFiles.find((f) => f.endsWith('.js'));
    entryFileName = fallbackJs
      ? path.relative(islandOutDir, fallbackJs).split(path.sep).join('/')
      : 'index.js';
  }

  const styleUrls = producedFiles
    .filter((f) => f.endsWith('.css'))
    .map((f) => `/assets/islands/${islandId}/${path.relative(islandOutDir, f).split(path.sep).join('/')}`);

  return {
    scriptUrl: `/assets/islands/${islandId}/${entryFileName}`,
    styleUrls,
  };
}

export interface BuildOptions {
  contentRoot: string;
  outRoot: string;
  portalId?: string;
  includeDrafts?: boolean;
  updateLedger?: boolean;
  markdownOptions?: MarkdownRenderOptions;
}

export async function buildPortal(
  portalDir: string,
  outDir: string,
  options: {
    includeDrafts?: boolean;
    updateLedger?: boolean;
    markdownOptions?: MarkdownRenderOptions;
  } = {}
): Promise<PortalBuildResult> {
  const portal = await loadPortalConfig(portalDir);
  const issues: CheckIssue[] = [];

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(path.join(outDir, 'assets'), { recursive: true });

  // Copy Layer-1 base.css
  await fs.copyFile(BASE_CSS_PATH, path.join(outDir, 'assets', 'base.css'));

  // Copy optional Layer-2 portal theme.css, self-hosted fonts, layout overrides, and static assets
  const themeDir = path.join(portalDir, 'theme');
  const themeCssPath = path.join(themeDir, 'theme.css');
  const hasPortalThemeCss = await exists(themeCssPath);
  if (hasPortalThemeCss) {
    await fs.copyFile(themeCssPath, path.join(outDir, 'assets', 'theme.css'));
  }
  const fontsDir = path.join(themeDir, 'fonts');
  await copyDir(fontsDir, path.join(outDir, 'assets', 'fonts'));
  const fontsCss = await generateFontsCss(fontsDir);
  const hasFontsCss = fontsCss.length > 0;
  if (hasFontsCss) {
    await fs.writeFile(path.join(outDir, 'assets', 'fonts.css'), fontsCss, 'utf8');
  }
  const layoutOverrides = await loadPortalLayoutOverrides(portalDir);
  const hasFaviconSvg = await exists(path.join(portalDir, 'static', 'favicon.svg'));
  await copyDir(path.join(portalDir, 'static'), outDir);

  // Compile all Markdown content
  const contentDir = path.join(portalDir, 'content');
  const allFiles = await walkFiles(contentDir);
  const mdFiles = allFiles.filter((f) => f.endsWith('.md')).sort();

  const documents: CompiledDocument[] = [];
  const seenUrls = new Set<string>();
  const usedIslandIds = new Set<string>();
  const aliasRedirects: RedirectRule[] = [];

  for (const filePath of mdFiles) {
    const rawContent = await fs.readFile(filePath, 'utf8');
    const parsed = await renderMarkdownFile(rawContent, filePath, {
      ...options.markdownOptions,
      skipDrafts: !options.includeDrafts,
    });

    if (parsed.skippedDraft || (parsed.frontmatter.draft && !options.includeDrafts)) {
      continue;
    }

    if (parsed.warnings && parsed.warnings.length > 0) {
      issues.push(...parsed.warnings);
    }

    const url = resolveCanonicalUrl(parsed.frontmatter);
    if (seenUrls.has(url)) {
      issues.push({
        level: 'error',
        code: 'DUPLICATE_URL',
        message: `Duplicate canonical URL "${url}" in portal "${portal.id}" (${filePath}).`,
        file: filePath,
      });
      continue;
    }
    seenUrls.add(url);

    let islandScriptUrl: string | undefined;
    let islandStyleUrls: string[] | undefined;

    if (parsed.frontmatter.island) {
      const portalRoot = path.resolve(portalDir);
      const islandEntry = path.resolve(portalRoot, parsed.frontmatter.island);
      const escapesLexically =
        path.isAbsolute(parsed.frontmatter.island) ||
        (islandEntry !== portalRoot && !islandEntry.startsWith(portalRoot + path.sep));

      if (escapesLexically) {
        issues.push({
          level: 'error',
          code: 'INVALID_ISLAND_PATH',
          message: `Island entry "${parsed.frontmatter.island}" referenced by ${filePath} escapes portal directory.`,
          file: filePath,
        });
      } else if (!(await exists(islandEntry))) {
        issues.push({
          level: 'error',
          code: 'MISSING_ISLAND_ENTRY',
          message: `Island entry "${parsed.frontmatter.island}" referenced by ${filePath} does not exist.`,
          file: filePath,
        });
      } else {
        const realPortalRoot = await fs.realpath(portalRoot);
        const realIslandEntry = await fs.realpath(islandEntry);
        if (
          realIslandEntry !== realPortalRoot &&
          !realIslandEntry.startsWith(realPortalRoot + path.sep)
        ) {
          issues.push({
            level: 'error',
            code: 'INVALID_ISLAND_PATH',
            message: `Island entry "${parsed.frontmatter.island}" resolves via symlink outside portal directory.`,
            file: filePath,
          });
        } else {
          const baseIslandId = parsed.frontmatter.slug;
          let islandId = baseIslandId;
          if (usedIslandIds.has(islandId)) {
            islandId = `${parsed.frontmatter.kind}-${baseIslandId}`;
          }
          let suffix = 2;
          while (usedIslandIds.has(islandId)) {
            islandId = `${parsed.frontmatter.kind}-${baseIslandId}-${suffix++}`;
          }
          usedIslandIds.add(islandId);
          const bundled = await bundleIsland(realIslandEntry, outDir, islandId);
          islandScriptUrl = bundled.scriptUrl;
          islandStyleUrls = bundled.styleUrls;
        }
      }
    }

    if (parsed.frontmatter.aliases) {
      for (const alias of parsed.frontmatter.aliases) {
        aliasRedirects.push({ from: normalizeUrlPath(alias), to: url, status: 301 });
      }
    }

    documents.push({
      portalId: portal.id,
      sourcePath: filePath,
      frontmatter: parsed.frontmatter,
      url,
      html: parsed.html,
      plainText: parsed.plainText,
      wordCount: parsed.wordCount,
      readingTimeMinutes: parsed.readingTimeMinutes,
      islandScriptUrl,
      islandStyleUrls,
    });
  }

  // Sort documents newest-first by publishedAt with deterministic URL tie-breaker
  documents.sort((a, b) => {
    const da = a.frontmatter.publishedAt ?? '';
    const db = b.frontmatter.publishedAt ?? '';
    return db.localeCompare(da) || a.url.localeCompare(b.url);
  });

  const renderedPages: Array<{ url: string; html: string }> = [];
  const validPaths = new Set<string>([
    '/assets/base.css',
    '/feed.xml',
    '/feed.json',
    '/sitemap.xml',
    '/robots.txt',
  ]);
  if (hasPortalThemeCss) validPaths.add('/assets/theme.css');
  if (hasFontsCss) validPaths.add('/assets/fonts.css');
  if (hasFaviconSvg) validPaths.add('/favicon.svg');

  // Populate Git-backed revision history for eligible documents (ADR-008)
  const historyUrls = new Set<string>();
  for (const doc of documents) {
    if (!shouldEmitHistory(portal, doc)) continue;
    const revisions = await getDocumentRevisions(doc.sourcePath, {
      since: portal.historySince,
    });
    if (revisions.length > 0) {
      doc.revisions = revisions;
      doc.historyUrl = `${normalizeUrlPath(doc.url)}history/`;
    }
  }

  const effectiveNav = portal.nav ?? [
    { label: 'Home', href: '/' },
    { label: 'Essays', href: '/essays/' },
    { label: 'Posts', href: '/posts/' },
    { label: 'Releases', href: '/releases/' },
    { label: 'Feed', href: '/feed.xml' },
  ];
  const hasTagsYaml = await exists(path.join(portalDir, 'tags.yaml'));
  const hasTagsNav = effectiveNav.some((n) => normalizeUrlPath(n.href) === '/tags/');
  const hasTagPages = portal.tagPages === true || hasTagsYaml || hasTagsNav;

  // Render individual document pages (and copy co-located non-.md assets from page bundles)
  const sectionDirNames = new Set(['content', 'posts', 'essays', 'releases', 'rooms', 'pages']);
  for (const doc of documents) {
    const sameKind =
      doc.frontmatter.kind !== 'page'
        ? documents.filter((d) => d.frontmatter.kind === doc.frontmatter.kind)
        : [];
    const kindIdx = sameKind.indexOf(doc);
    const prevDoc = kindIdx > 0 ? sameKind[kindIdx - 1] : undefined;
    const nextDoc = kindIdx >= 0 && kindIdx < sameKind.length - 1 ? sameKind[kindIdx + 1] : undefined;
    const html = renderDocumentPage(
      portal,
      doc,
      hasPortalThemeCss,
      hasFontsCss,
      layoutOverrides,
      { prevDoc, nextDoc, hasFaviconSvg, hasTagPages }
    );
    const outFile = urlPathToOutputFile(outDir, doc.url);
    const docOutDir = path.dirname(outFile);
    await fs.mkdir(docOutDir, { recursive: true });
    await fs.writeFile(outFile, html, 'utf8');

    const sourceDir = path.dirname(doc.sourcePath);
    const sourceDirName = path.basename(sourceDir);
    if (!sectionDirNames.has(sourceDirName)) {
      const bundleFiles = await walkFiles(sourceDir);
      for (const assetPath of bundleFiles) {
        if (assetPath.endsWith('.md')) continue;
        const rel = path.relative(sourceDir, assetPath);
        const dest = path.join(docOutDir, rel);
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.copyFile(assetPath, dest);
      }
    }

    renderedPages.push({ url: doc.url, html });
    validPaths.add(normalizeUrlPath(doc.url));

    if (doc.historyUrl && doc.revisions && doc.revisions.length > 0) {
      const historyHtml = renderHistoryPage(
        portal,
        doc,
        hasPortalThemeCss,
        hasFontsCss,
        hasFaviconSvg
      );
      const historyOutFile = urlPathToOutputFile(outDir, doc.historyUrl);
      await fs.mkdir(path.dirname(historyOutFile), { recursive: true });
      await fs.writeFile(historyOutFile, historyHtml, 'utf8');
      renderedPages.push({ url: doc.historyUrl, html: historyHtml });
      validPaths.add(doc.historyUrl);
      historyUrls.add(doc.historyUrl);
    }
  }

  // Render home page (unless a custom page with slug: index exists)
  if (!seenUrls.has('/')) {
    const homeDocs = documents.filter((d) => d.frontmatter.kind !== 'page');
    const homeHtml = renderListingPage(
      portal,
      portal.title,
      portal.tagline || portal.description,
      '/',
      homeDocs,
      hasPortalThemeCss,
      hasFontsCss,
      layoutOverrides,
      hasFaviconSvg
    );
    await fs.writeFile(path.join(outDir, 'index.html'), homeHtml, 'utf8');
    renderedPages.push({ url: '/', html: homeHtml });
    validPaths.add('/');
  }

  // Render section listing pages (/essays/, /posts/, /releases/, /rooms/)
  const sections: Array<{ kind: CompiledDocument['frontmatter']['kind']; url: string; title: string; intro: string }> = [
    { kind: 'essay', url: '/essays/', title: 'Essays', intro: 'Long-form essays and reflections.' },
    { kind: 'post', url: '/posts/', title: 'Posts', intro: 'Notes, updates, and dispatches.' },
    { kind: 'release', url: '/releases/', title: 'Software Releases', intro: 'Versioned releases and changelogs.' },
    { kind: 'room', url: '/rooms/', title: 'Immersive Rooms', intro: 'Interactive multimedia spaces.' },
  ];

  for (const section of sections) {
    const sectionDocs = documents.filter((d) => d.frontmatter.kind === section.kind);
    if (sectionDocs.length === 0 && !effectiveNav.some((n) => normalizeUrlPath(n.href) === section.url)) {
      continue;
    }
    if (seenUrls.has(section.url)) continue;
    const html = renderListingPage(
      portal,
      section.title,
      section.intro,
      section.url,
      sectionDocs,
      hasPortalThemeCss,
      hasFontsCss,
      layoutOverrides,
      hasFaviconSvg
    );
    const outFile = urlPathToOutputFile(outDir, section.url);
    await fs.mkdir(path.dirname(outFile), { recursive: true });
    await fs.writeFile(outFile, html, 'utf8');
    renderedPages.push({ url: section.url, html });
    validPaths.add(section.url);
  }

  // Load optional portal-level tags.yaml metadata & emit /tags/ + /tags/<slug>/ archive pages
  if (hasTagPages) {
    const tagMetaMap = await loadTagsMeta(portalDir);
    const tagBucket = new Map<string, { label: string; docs: CompiledDocument[] }>();
    for (const doc of documents) {
      if (!doc.frontmatter.tags || doc.frontmatter.tags.length === 0) continue;
      const seenForDoc = new Set<string>();
      for (const rawTag of doc.frontmatter.tags) {
        const slug = slugifyTag(rawTag);
        if (!slug || seenForDoc.has(slug)) continue;
        seenForDoc.add(slug);
        const existing = tagBucket.get(slug);
        if (existing) {
          existing.docs.push(doc);
        } else {
          tagBucket.set(slug, { label: rawTag, docs: [doc] });
        }
      }
    }

    const tagArchives: TagArchive[] = [...tagBucket.entries()]
      .map(([slug, bucket]) => {
        const meta = tagMetaMap.get(slug);
        return {
          slug,
          label: bucket.label,
          title: meta?.title ?? bucket.label,
          description: meta?.description,
          category: meta?.category,
          aliases: meta?.aliases,
          url: `/tags/${slug}/`,
          documents: bucket.docs,
        };
      })
      .sort((a, b) => {
        const catA = a.category ?? 'zzz';
        const catB = b.category ?? 'zzz';
        return (
          catA.localeCompare(catB) ||
          b.documents.length - a.documents.length ||
          a.title.localeCompare(b.title)
        );
      });

    if (!seenUrls.has('/tags/')) {
      const tagIndexHtml = renderTagIndexPage(
        portal,
        tagArchives,
        hasPortalThemeCss,
        hasFontsCss,
        layoutOverrides,
        hasFaviconSvg
      );
      const tagIndexOut = urlPathToOutputFile(outDir, '/tags/');
      await fs.mkdir(path.dirname(tagIndexOut), { recursive: true });
      await fs.writeFile(tagIndexOut, tagIndexHtml, 'utf8');
      renderedPages.push({ url: '/tags/', html: tagIndexHtml });
      validPaths.add('/tags/');
    }

    for (const tagArchive of tagArchives) {
      if (seenUrls.has(tagArchive.url)) continue;
      const tagHtml = renderTagPage(
        portal,
        tagArchive,
        hasPortalThemeCss,
        hasFontsCss,
        layoutOverrides,
        hasFaviconSvg
      );
      const tagOut = urlPathToOutputFile(outDir, tagArchive.url);
      await fs.mkdir(path.dirname(tagOut), { recursive: true });
      await fs.writeFile(tagOut, tagHtml, 'utf8');
      renderedPages.push({ url: tagArchive.url, html: tagHtml });
      validPaths.add(tagArchive.url);
    }
  }

  // Emit themed 404.html for Cloudflare Pages & local preview (not added to sitemap/ledger)
  const notFoundDoc: CompiledDocument = {
    portalId: portal.id,
    sourcePath: '404.html',
    frontmatter: {
      title: 'Page Not Found',
      kind: 'page',
      slug: '404',
      summary: 'The requested page could not be found.',
      layout: 'default',
    },
    url: '/404.html',
    html: '<p>The page you are looking for could not be found.</p><p><a class="dx-return-link" href="/">← Return home</a></p>',
    plainText: 'The page you are looking for could not be found. Return home.',
    wordCount: 12,
    readingTimeMinutes: 1,
  };
  const notFoundHtml = renderDocumentPage(
    portal,
    notFoundDoc,
    hasPortalThemeCss,
    hasFontsCss,
    layoutOverrides,
    { hasFaviconSvg }
  );
  await fs.writeFile(path.join(outDir, '404.html'), notFoundHtml, 'utf8');

  // Generate feeds, sitemap & robots.txt (ADR-007)
  // Auxiliary /history/ pages remain link-checked via renderedPages/validPaths, but stay out of
  // sitemap.xml and url-ledger.json so shallow clones or non-Git copies never fail persistence checks.
  const publishedUrls = renderedPages
    .map((p) => normalizeUrlPath(p.url))
    .filter((u) => !historyUrls.has(u));
  const hasFeedXsl = await exists(path.join(outDir, 'feed.xsl'));
  await fs.writeFile(
    path.join(outDir, 'feed.xml'),
    generateAtomFeed(portal, documents, hasFeedXsl ? { stylesheetHref: '/feed.xsl' } : {}),
    'utf8'
  );
  await fs.writeFile(path.join(outDir, 'feed.json'), generateJsonFeed(portal, documents), 'utf8');
  await fs.writeFile(path.join(outDir, 'sitemap.xml'), generateSitemap(portal, publishedUrls), 'utf8');
  const robotsPath = path.join(outDir, 'robots.txt');
  if (!(await exists(robotsPath))) {
    const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${portal.baseUrl.replace(/\/+$/, '')}/sitemap.xml\n`;
    await fs.writeFile(robotsPath, robotsTxt, 'utf8');
  }

  // Load redirects.yaml + frontmatter aliases & emit Cloudflare _redirects
  const fileRedirects = await loadRedirects(path.join(portalDir, 'redirects.yaml'));
  const redirects = [...fileRedirects, ...aliasRedirects];
  if (redirects.length > 0) {
    await fs.writeFile(
      path.join(outDir, '_redirects'),
      formatCloudflareRedirects(redirects),
      'utf8'
    );
  }

  // Enforce URL ledger persistence, redirect targets & loop checks (ADR-003)
  const ledgerPath = path.join(portalDir, 'url-ledger.json');
  const previousLedger = await loadUrlLedger(ledgerPath);
  issues.push(...validateUrlPersistence(previousLedger, publishedUrls, redirects));

  // Add static assets to validPaths before checking internal links
  const allOutputFiles = await walkFiles(outDir);
  for (const f of allOutputFiles) {
    const rel = '/' + path.relative(outDir, f).split(path.sep).join('/');
    validPaths.add(rel);
    if (rel.endsWith('/index.html')) {
      validPaths.add(rel.slice(0, -'index.html'.length));
    }
  }
  issues.push(...checkInternalLinks(renderedPages, validPaths, redirects));

  // Append-only update to url-ledger.json when build has zero errors (never lock unpublished draft URLs)
  const hasErrors = issues.some((i) => i.level === 'error');
  if (options.updateLedger && !hasErrors) {
    const draftUrls = new Set(
      documents.filter((d) => d.frontmatter.draft).map((d) => normalizeUrlPath(d.url))
    );
    const nonDraftPublishedUrls = publishedUrls.filter((u) => !draftUrls.has(u));
    await writeUrlLedger(ledgerPath, portal.id, nonDraftPublishedUrls, previousLedger);
  }

  return {
    portal,
    portalDir: path.resolve(portalDir),
    outDir,
    documents,
    publishedUrls,
    redirects,
    issues,
  };
}

export async function discoverPortals(contentRoot: string): Promise<string[]> {
  const portalsRoot = path.join(contentRoot, 'portals');
  if (!(await exists(portalsRoot))) {
    throw new Error(
      `No "portals/" directory found under ${contentRoot}. Pass --content <dir> (for example, --content examples/content) or run \`didxa init <portal>\` to scaffold one.`
    );
  }
  const entries = await fs.readdir(portalsRoot, { withFileTypes: true });
  const portalDirs: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const candidate = path.join(portalsRoot, entry.name);
      if (await exists(path.join(candidate, 'portal.yaml'))) {
        portalDirs.push(candidate);
      }
    }
  }
  return portalDirs.sort();
}

export async function buildAllPortals(options: BuildOptions): Promise<PortalBuildResult[]> {
  const portalDirs = await discoverPortals(options.contentRoot);
  const selected = options.portalId
    ? portalDirs.filter((d) => path.basename(d) === options.portalId)
    : portalDirs;

  if (selected.length === 0) {
    throw new Error(
      options.portalId
        ? `Portal "${options.portalId}" not found under ${path.join(options.contentRoot, 'portals')}`
        : `No portals with portal.yaml found under ${path.join(options.contentRoot, 'portals')}`
    );
  }

  const results: PortalBuildResult[] = [];
  for (const portalDir of selected) {
    const id = path.basename(portalDir);
    const outDir = path.join(options.outRoot, id);
    results.push(
      await buildPortal(portalDir, outDir, {
        includeDrafts: options.includeDrafts,
        updateLedger: options.updateLedger,
        markdownOptions: options.markdownOptions,
      })
    );
  }
  return results;
}
