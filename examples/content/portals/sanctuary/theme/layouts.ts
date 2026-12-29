/**
 * Bespoke Layer-2 layout overrides for the Quiet Sanctuary example portal (ADR-005).
 *
 * Demonstrates full visual divergence (custom dark palette, header, homepage hero,
 * and footer) while preserving a11y/SEO/print metadata and chrome-free Canvas Mode.
 * Self-contained TypeScript with zero runtime imports so it can be dynamically
 * imported cleanly under both `tsx` and compiled Node ESM.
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

const EMBLEM_SVG = `<svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <circle cx="16" cy="16" r="12" stroke="#D9A438" stroke-width="1.6"/>
  <circle cx="16" cy="16" r="4" fill="#D9A438"/>
</svg>`;

const SANCTUARY_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%230e0a0d'/%3E%3Ccircle cx='16' cy='16' r='10' fill='none' stroke='%23d9a438' stroke-width='1.8'/%3E%3Ccircle cx='16' cy='16' r='3.5' fill='%23d9a438'/%3E%3C/svg%3E";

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
    <link rel="icon" type="image/svg+xml" href="${SANCTUARY_FAVICON}">
    ${headLinks}
  </head>
  <body${bodyClassAttr}>
    ${bodyHtml}${scriptTag}
  </body>
</html>
`;
}

function renderSanctuaryChrome(
  portal: PortalConfig,
  innerHtml: string,
  canonicalPath: string,
  isHome = false
): string {
  const nav = portal.nav ?? [
    { label: 'Sanctuary', href: '/' },
    { label: 'About', href: '/about/' },
    { label: 'Articles', href: '/posts/' },
    { label: 'Contemplative Room', href: '/rooms/prayer-room/' },
    { label: 'Contact', href: '/contact/' },
  ];

  const navLinks = nav
    .map((item) => {
      const isExternal = item.href.startsWith('http://') || item.href.startsWith('https://');
      const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const currentAttr = isNavActive(item.href, canonicalPath) ? ' aria-current="page"' : '';
      const titleAttr = item.href.endsWith('.xml') ? ' title="Atom RSS feed (XML)"' : '';
      return `<a class="ss-nav-link" href="${escapeHtml(item.href)}"${currentAttr}${titleAttr}${externalAttrs}>${escapeHtml(item.label)}</a>`;
    })
    .join('\n          ');

  const headerClass = isHome
    ? 'ss-sanctuary-header dx-no-print'
    : 'ss-sanctuary-header ss-sanctuary-header--compact dx-no-print';

  return `<a class="dx-skip-link" href="#main-content">Skip to content</a>
    <header class="${headerClass}" data-portal-theme="sanctuary">
      <div class="dx-shell ss-header-bar">
        <div class="ss-brand">
          <span class="ss-emblem">${EMBLEM_SVG}</span>
          <div>
            <a class="ss-masthead" href="/">${escapeHtml(portal.title)}</a>
            <p class="ss-house-sub">Example Custom-Layout Portal</p>
          </div>
        </div>
        <nav class="ss-nav dx-no-print" aria-label="Sanctuary navigation">
          ${navLinks}
        </nav>
      </div>
    </header>
    <main id="main-content" class="dx-main ss-main">
      <div class="dx-shell">
        ${innerHtml}
      </div>
    </main>
    <footer class="ss-sanctuary-footer dx-no-print">
      <div class="dx-shell">
        <p>${escapeHtml(portal.footerNote || portal.title)} · <a href="/contact/">Contact</a> · <a href="/ai-ethics/">AI Ethics</a> · <a href="/feed.xml">Atom Feed</a> · Built with <a href="https://github.com/copalero/didxa" target="_blank" rel="noopener noreferrer">Didxa</a>.</p>
      </div>
    </footer>`;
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
    `<span class="dx-badge ss-badge">${escapeHtml(frontmatter.kind)}</span>`,
    frontmatter.publishedAt
      ? `<time dateTime="${escapeHtml(frontmatter.publishedAt)}">${escapeHtml(frontmatter.publishedAt)}</time>`
      : '',
    !isUtilityPage ? `<span>${readingTimeMinutes} min quiet read</span>` : '',
  ]
    .filter(Boolean)
    .join('\n          ');

  const metaBlock = is404
    ? ''
    : `\n          <div class="dx-meta ss-meta">\n            ${metaParts}\n          </div>`;

  const articleBody = `<article class="dx-prose ss-article">
        <header class="ss-article-header">
          <h1>${escapeHtml(frontmatter.title)}</h1>
          <div class="ss-prism-rule" aria-hidden="true"></div>${metaBlock}
        </header>
        <div class="ss-article-body">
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
    bodyClass: 'ss-sanctuary',
    islandScriptUrl: doc.islandScriptUrl,
    islandStyleUrls: doc.islandStyleUrls,
    bodyHtml: renderSanctuaryChrome(portal, articleBody, doc.url, false),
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
      ? '<p class="ss-empty">The sanctuary is quiet for now.</p>'
      : `<ul class="ss-sanctuary-list">
          ${docs
            .map((doc) => {
              const kindLabel =
                doc.frontmatter.kind === 'room' ? 'Contemplative Room' : doc.frontmatter.kind;
              const dateHtml = doc.frontmatter.publishedAt
                ? `<time dateTime="${escapeHtml(doc.frontmatter.publishedAt)}">${escapeHtml(doc.frontmatter.publishedAt)}</time>`
                : '';
              const summaryHtml = doc.frontmatter.summary
                ? `<p class="ss-card-summary">${escapeHtml(doc.frontmatter.summary)}</p>`
                : '';
              return `<li class="ss-sanctuary-card" data-kind="${escapeHtml(doc.frontmatter.kind)}">
            <div class="ss-card-meta">
              <span class="dx-badge ss-badge">${escapeHtml(kindLabel)}</span>
              ${dateHtml}
            </div>
            <a class="ss-card-title" href="${escapeHtml(doc.url)}">${escapeHtml(doc.frontmatter.title)}</a>
            ${summaryHtml}
          </li>`;
            })
            .join('\n          ')}
        </ul>`;

  const isHome = canonicalPath === '/';
  const heroHtml = isHome
    ? `<div class="ss-listing-hero">
          <p class="ss-eyebrow">Example Custom Portal</p>
          <h1>${escapeHtml(portal.tagline || portal.title)}</h1>
          <div class="ss-prism-rule" aria-hidden="true"></div>
          <p class="ss-listing-intro">${escapeHtml(portal.description)}</p>
          <div class="ss-cta-row">
            <a class="ss-btn-secondary" href="/about/">About This Example</a>
            <a class="ss-text-link" href="/rooms/prayer-room/">Enter the Contemplative Room &rarr;</a>
          </div>
        </div>
        <div class="ss-section-header">
          <div>
            <h2>Writings &amp; Spaces</h2>
            <p class="ss-listing-intro">Notes, essays, and interactive canvas rooms.</p>
          </div>
          <a class="ss-feed-link" href="/feed.xml">RSS / Atom Feed</a>
        </div>\n        `
    : `<div class="ss-listing-hero">
          <h1>${escapeHtml(title)}</h1>
          <div class="ss-prism-rule" aria-hidden="true"></div>
          <p class="ss-listing-intro">${escapeHtml(intro)}</p>
        </div>\n        `;

  const sectionHtml = `<section class="ss-listing">
        ${heroHtml}${cardsHtml}
      </section>`;

  return renderShell({
    portal,
    title,
    description: intro,
    canonicalPath,
    hasPortalThemeCss,
    hasFontsCss,
    bodyClass: 'ss-sanctuary',
    bodyHtml: renderSanctuaryChrome(portal, sectionHtml, canonicalPath, isHome),
  });
}

export default {
  renderDocumentPage,
  renderListingPage,
};
