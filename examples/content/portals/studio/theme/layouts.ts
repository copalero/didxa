/**
 * Bespoke Layer-2 layout overrides for the Studio Atelier example portal (ADR-005).
 *
 * Demonstrates complete structural control: replaces Didxa's default horizontal
 * top navbar with a dedicated left-hand editorial sidebar menu and custom card grid,
 * while preserving a11y/SEO/print metadata and chrome-free Canvas Mode.
 */

interface NavItem {
  label: string;
  href: string;
}

interface PortalConfig {
  id: string;
  title: string;
  tagline: string;
  description: string;
  baseUrl: string;
  language?: string;
  author?: string;
  nav?: NavItem[];
  footerNote?: string;
  colorScheme?: 'auto' | 'light' | 'dark';
}

interface Frontmatter {
  title: string;
  kind: 'post' | 'essay' | 'release' | 'room' | 'page';
  slug: string;
  summary?: string;
  publishedAt?: string;
  updatedAt?: string;
  draft?: boolean;
  tags?: string[];
  layout?: 'default' | 'essay' | 'post' | 'release' | 'home' | 'canvas';
  project?: string;
  version?: string;
}

interface CompiledDocument {
  portalId: string;
  sourcePath: string;
  frontmatter: Frontmatter;
  url: string;
  html: string;
  plainText: string;
  wordCount: number;
  readingTimeMinutes: number;
  islandScriptUrl?: string;
  islandStyleUrls?: string[];
}

const STUDIO_MARK_SVG = `<svg width="34" height="34" viewBox="0 0 64 64" fill="none" aria-hidden="true">
  <path d="M28 8H36V12H40V16H44V20H48V24H52V28H56V36H52V40H48V44H44V48H40V52H36V56H28V52H24V48H20V44H16V40H12V36H8V28H12V24H16V20H20V16H24V12H28Z" fill="#B24E2E"/>
  <path d="M28 16H36V20H40V24H44V28H48V36H44V40H40V44H36V48H28V44H24V40H20V36H16V28H20V24H24V20H28Z" fill="#EFE4D2"/>
  <path d="M28 24H36V28H40V36H36V40H28V36H24V28H28Z" fill="#3B2A22"/>
  <rect x="28" y="28" width="8" height="8" fill="#C78A3B"/>
</svg>`;

const STUDIO_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%23efe4d2'/%3E%3Cpath d='M28 8H36V12H40V16H44V20H48V24H52V28H56V36H52V40H48V44H44V48H40V52H36V56H28V52H24V48H20V44H16V40H12V36H8V28H12V24H16V20H20V16H24V12H28Z' fill='%233b2a22'/%3E%3Cpath d='M28 16H36V20H40V24H44V28H48V36H44V40H40V44H36V48H28V44H24V40H20V36H16V28H20V24H24V20H28Z' fill='%23b24e2e'/%3E%3Cpath d='M28 24H36V28H40V36H36V40H28V36H24V28H28Z' fill='%23efe4d2'/%3E%3Crect x='28' y='28' width='8' height='8' fill='%23c78a3b'/%3E%3C/svg%3E";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function joinBaseUrl(baseUrl: string, pathname: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanBase}${cleanPath}`;
}

function colorSchemeMeta(colorScheme?: 'auto' | 'light' | 'dark'): string {
  if (colorScheme === 'light') return 'light';
  if (colorScheme === 'dark') return 'dark';
  return 'light dark';
}

function isNavActive(href: string, canonicalPath: string): boolean {
  if (href === '/') return canonicalPath === '/';
  if (href.startsWith('http://') || href.startsWith('https://')) return false;
  return canonicalPath === href || canonicalPath.startsWith(href);
}

function renderShell(opts: {
  portal: PortalConfig;
  title: string;
  description?: string;
  canonicalPath: string;
  hasPortalThemeCss: boolean;
  hasFontsCss?: boolean;
  bodyClass?: string;
  islandScriptUrl?: string;
  islandStyleUrls?: string[];
  bodyHtml: string;
}): string {
  const {
    portal,
    title,
    description,
    canonicalPath,
    hasPortalThemeCss,
    hasFontsCss = false,
    bodyClass,
    islandScriptUrl,
    islandStyleUrls,
    bodyHtml,
  } = opts;

  const fullTitle = title === portal.title ? portal.title : `${title} — ${portal.title}`;
  const canonicalUrl = joinBaseUrl(portal.baseUrl, canonicalPath);
  const desc = description ?? portal.description;
  const scheme = portal.colorScheme ?? 'dark';
  const lang = portal.language ?? 'en';
  const is404 = canonicalPath === '/404.html';
  const ogType =
    canonicalPath === '/' ||
    canonicalPath.endsWith('/essays/') ||
    canonicalPath.endsWith('/posts/') ||
    canonicalPath.endsWith('/releases/') ||
    canonicalPath.endsWith('/rooms/')
      ? 'website'
      : 'article';

  const headLinks = [
    '<link rel="stylesheet" href="/assets/base.css">',
    hasFontsCss ? '<link rel="stylesheet" href="/assets/fonts.css">' : '',
    hasPortalThemeCss ? '<link rel="stylesheet" href="/assets/theme.css">' : '',
    ...(islandStyleUrls ?? []).map(
      (href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`
    ),
  ]
    .filter(Boolean)
    .join('\n    ');

  const bodyClassAttr = bodyClass ? ` class="${escapeHtml(bodyClass)}"` : '';
  const scriptTag = islandScriptUrl
    ? `\n    <script type="module" src="${escapeHtml(islandScriptUrl)}"></script>`
    : '';
  const authorMeta = portal.author
    ? `\n    <meta name="author" content="${escapeHtml(portal.author)}">`
    : '';
  const robotsOrCanonical = is404
    ? '<meta name="robots" content="noindex">'
    : `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`;

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" data-color-scheme="${escapeHtml(scheme)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="${escapeHtml(colorSchemeMeta(scheme))}">
    <title>${escapeHtml(fullTitle)}</title>
    <meta name="description" content="${escapeHtml(desc)}">${authorMeta}
    ${robotsOrCanonical}
    <meta property="og:type" content="${ogType}">
    <meta property="og:title" content="${escapeHtml(fullTitle)}">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="og:site_name" content="${escapeHtml(portal.title)}">
    <meta name="twitter:card" content="summary">
    <link rel="alternate" type="application/atom+xml" title="${escapeHtml(portal.title)} (Atom)" href="/feed.xml">
    <link rel="alternate" type="application/feed+json" title="${escapeHtml(portal.title)} (JSON)" href="/feed.json">
    <link rel="icon" type="image/svg+xml" href="${STUDIO_FAVICON}">
    ${headLinks}
  </head>
  <body${bodyClassAttr}>
    ${bodyHtml}${scriptTag}
  </body>
</html>
`;
}

function renderStudioChrome(
  portal: PortalConfig,
  innerHtml: string,
  canonicalPath: string
): string {
  const nav = portal.nav ?? [
    { label: 'Overview', href: '/' },
    { label: 'Journal', href: '/posts/' },
    { label: 'Exhibition', href: '/rooms/exhibition/' },
    { label: 'About', href: '/about/' },
    { label: 'Contact', href: '/contact/' },
  ];

  const navLinks = nav
    .map((item, idx) => {
      const isExternal = item.href.startsWith('http://') || item.href.startsWith('https://');
      const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const currentAttr = isNavActive(item.href, canonicalPath) ? ' aria-current="page"' : '';
      const num = String(idx + 1).padStart(2, '0');
      return `<a class="st-nav-link" href="${escapeHtml(item.href)}"${currentAttr}${externalAttrs}><span class="st-nav-num">${num}</span><span>${escapeHtml(item.label)}</span></a>`;
    })
    .join('\n          ');

  return `<a class="dx-skip-link" href="#main-content">Skip to content</a>
    <div class="st-layout" data-portal-theme="studio">
      <aside class="st-sidebar dx-no-print">
        <div class="st-brand">
          <a class="st-brand-link" href="/">
            ${STUDIO_MARK_SVG}
            <div>
              <span class="st-brand-name">${escapeHtml(portal.title)}</span>
              <span class="st-brand-sub">Custom Sidebar Override</span>
            </div>
          </a>
        </div>
        <nav class="st-nav" aria-label="Studio navigation">
          ${navLinks}
        </nav>
        <div class="st-sidebar-foot">
          <p class="st-sidebar-note">${escapeHtml(portal.tagline)}</p>
          <p class="st-sidebar-links"><a href="/ai-ethics/">AI Ethics</a> · <a href="/feed.xml">Atom</a> · <a href="/feed.json">JSON</a></p>
          <p class="st-sidebar-credit">Built with <a href="https://didxa.org/" target="_blank" rel="noopener noreferrer">Didxa</a></p>
        </div>
      </aside>
      <main id="main-content" class="st-main">
        <div class="st-content">
          ${innerHtml}
        </div>
      </main>
    </div>`;
}

export function renderDocumentPage(
  portal: PortalConfig,
  doc: CompiledDocument,
  hasPortalThemeCss: boolean,
  hasFontsCss = false
): string {
  const { frontmatter, html, readingTimeMinutes } = doc;

  // Preserve full-bleed Canvas Mode (ADR-005) with zero portal chrome
  if (frontmatter.layout === 'canvas') {
    return renderShell({
      portal,
      title: frontmatter.title,
      description: frontmatter.summary,
      canonicalPath: doc.url,
      hasPortalThemeCss,
      hasFontsCss,
      bodyClass: 'dx-canvas',
      islandScriptUrl: doc.islandScriptUrl,
      islandStyleUrls: doc.islandStyleUrls,
      bodyHtml: `<main id="didxa-canvas-root" data-portal="${escapeHtml(portal.id)}" data-slug="${escapeHtml(frontmatter.slug)}">${html}</main>`,
    });
  }

  const is404 = doc.url === '/404.html';
  const isUtilityPage = frontmatter.kind === 'page';

  const metaParts = [
    frontmatter.draft ? '<span class="dx-badge dx-badge--draft">Draft</span>' : '',
    `<span class="st-badge">${escapeHtml(frontmatter.kind)}</span>`,
    frontmatter.publishedAt
      ? `<time dateTime="${escapeHtml(frontmatter.publishedAt)}">${escapeHtml(frontmatter.publishedAt)}</time>`
      : '',
    !isUtilityPage ? `<span>${readingTimeMinutes} min read</span>` : '',
  ]
    .filter(Boolean)
    .join('\n          ');

  const metaBlock = is404
    ? ''
    : `\n          <div class="st-meta">\n            ${metaParts}\n          </div>`;

  const articleBody = `<article class="dx-prose st-article">
        <header class="st-article-header">
          <h1>${escapeHtml(frontmatter.title)}</h1>
          <div class="st-rule" aria-hidden="true"></div>${metaBlock}
        </header>
        <div class="st-article-body">
          ${html}
        </div>
      </article>`;

  return renderShell({
    portal,
    title: frontmatter.title,
    description: frontmatter.summary,
    canonicalPath: doc.url,
    hasPortalThemeCss,
    hasFontsCss,
    bodyClass: 'st-body',
    islandScriptUrl: doc.islandScriptUrl,
    islandStyleUrls: doc.islandStyleUrls,
    bodyHtml: renderStudioChrome(portal, articleBody, doc.url),
  });
}

export function renderListingPage(
  portal: PortalConfig,
  title: string,
  intro: string,
  canonicalPath: string,
  docs: CompiledDocument[],
  hasPortalThemeCss: boolean,
  hasFontsCss = false
): string {
  const cardsHtml =
    docs.length === 0
      ? '<p class="st-empty">Nothing published here yet.</p>'
      : `<ul class="st-card-grid">
          ${docs
            .map((doc) => {
              const kindLabel =
                doc.frontmatter.kind === 'room' ? 'Interactive Canvas' : doc.frontmatter.kind;
              const dateHtml = doc.frontmatter.publishedAt
                ? `<time dateTime="${escapeHtml(doc.frontmatter.publishedAt)}">${escapeHtml(doc.frontmatter.publishedAt)}</time>`
                : '';
              const summaryHtml = doc.frontmatter.summary
                ? `<p class="st-card-summary">${escapeHtml(doc.frontmatter.summary)}</p>`
                : '';
              return `<li class="st-card" data-kind="${escapeHtml(doc.frontmatter.kind)}">
            <div class="st-card-meta">
              <span class="st-badge">${escapeHtml(kindLabel)}</span>
              ${dateHtml}
            </div>
            <a class="st-card-title" href="${escapeHtml(doc.url)}">${escapeHtml(doc.frontmatter.title)}</a>
            ${summaryHtml}
          </li>`;
            })
            .join('\n          ')}
        </ul>`;

  const isHome = canonicalPath === '/';
  const heroHtml = isHome
    ? `<header class="st-hero">
          <p class="st-eyebrow">Layer-2 Layout Override · Custom Sidebar Navigation</p>
          <h1>${escapeHtml(portal.tagline || portal.title)}</h1>
          <div class="st-rule" aria-hidden="true"></div>
          <p class="st-lead">This example portal replaces Didxa's default horizontal header with a left-hand editorial sidebar, dark earthen palette, and custom card grid—all from the same Markdown engine.</p>
          <div class="st-cta-row">
            <a class="st-btn st-btn--primary" href="/rooms/exhibition/">Open Interactive Exhibition &rarr;</a>
            <a class="st-btn st-btn--secondary" href="/about/">How This Layout Works</a>
          </div>
        </header>
        <div class="st-section-head">
          <h2>Selected Dispatches &amp; Studies</h2>
          <a href="/feed.xml">Atom Feed &rarr;</a>
        </div>`
    : `<header class="st-hero">
          <h1>${escapeHtml(title)}</h1>
          <div class="st-rule" aria-hidden="true"></div>
          <p class="st-lead">${escapeHtml(intro)}</p>
        </header>`;

  const sectionHtml = `<section class="st-listing">
        ${heroHtml}
        ${cardsHtml}
      </section>`;

  return renderShell({
    portal,
    title,
    description: intro,
    canonicalPath,
    hasPortalThemeCss,
    hasFontsCss,
    bodyClass: 'st-body',
    bodyHtml: renderStudioChrome(portal, sectionHtml, canonicalPath),
  });
}

export default {
  renderDocumentPage,
  renderListingPage,
};
