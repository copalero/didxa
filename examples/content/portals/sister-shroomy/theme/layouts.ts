/**
 * Bespoke Layer-2 layout overrides for the Sister Shroomy portal (ADR-005).
 *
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
  const scheme = portal.colorScheme ?? 'auto';
  const lang = portal.language ?? 'en';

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

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" data-color-scheme="${escapeHtml(scheme)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="${escapeHtml(colorSchemeMeta(scheme))}">
    <title>${escapeHtml(fullTitle)}</title>
    <meta name="description" content="${escapeHtml(desc)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta property="og:title" content="${escapeHtml(fullTitle)}">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="og:site_name" content="${escapeHtml(portal.title)}">
    <link rel="alternate" type="application/atom+xml" title="${escapeHtml(portal.title)} (Atom)" href="/feed.xml">
    <link rel="alternate" type="application/feed+json" title="${escapeHtml(portal.title)} (JSON)" href="/feed.json">
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23111311'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-size='18' fill='%23d9a05b'%3E%E2%9C%A6%3C/text%3E%3C/svg%3E">
    ${headLinks}
  </head>
  <body${bodyClassAttr}>
    ${bodyHtml}${scriptTag}
  </body>
</html>
`;
}

function renderSanctuaryChrome(portal: PortalConfig, innerHtml: string, isHome = false): string {
  const nav = portal.nav ?? [
    { label: 'Sanctuary', href: '/' },
    { label: 'Prayer Room', href: '/rooms/prayer-room/' },
    { label: 'Notes', href: '/posts/' },
    { label: 'Feed', href: '/feed.xml' },
  ];

  const navLinks = nav
    .map(
      (item) =>
        `<a class="ss-nav-link" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`
    )
    .join('\n          ');

  const masthead = isHome
    ? `<h1 class="ss-masthead" style="margin:0;"><a href="/" style="color:inherit;text-decoration:none;">${escapeHtml(portal.title)}</a></h1>`
    : `<a class="ss-masthead" href="/">${escapeHtml(portal.title)}</a>`;

  return `<a class="dx-skip-link" href="#main-content">Skip to content</a>
    <header class="ss-sanctuary-header" data-portal-theme="sister-shroomy">
      <div class="dx-shell ss-header-stack">
        <div class="ss-emblem" aria-hidden="true">&#10022;</div>
        ${masthead}
        ${portal.tagline ? `<p class="ss-tagline">${escapeHtml(portal.tagline)}</p>` : ''}
        <nav class="ss-nav" aria-label="Sanctuary navigation">
          ${navLinks}
        </nav>
      </div>
    </header>
    <main id="main-content" class="dx-main ss-main">
      <div class="dx-shell">
        ${innerHtml}
      </div>
    </main>
    <footer class="ss-sanctuary-footer">
      <div class="dx-shell">
        ${portal.footerNote ? `<p>${escapeHtml(portal.footerNote)}</p>` : ''}
        <p>Built with <a href="https://github.com/copalero/didxa">Didxa</a>, a minimalist open-source publishing system.</p>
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

  const metaParts = [
    `<span class="dx-badge ss-badge">${escapeHtml(frontmatter.kind)}</span>`,
    frontmatter.publishedAt
      ? `<time dateTime="${escapeHtml(frontmatter.publishedAt)}">${escapeHtml(frontmatter.publishedAt)}</time>`
      : '',
    `<span>${readingTimeMinutes} min quiet read</span>`,
  ]
    .filter(Boolean)
    .join('\n          ');

  const articleHtml = `<article class="dx-prose ss-article">
        <header class="ss-article-header">
          <h1>${escapeHtml(frontmatter.title)}</h1>
          <div class="dx-meta ss-meta">
            ${metaParts}
          </div>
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
    bodyHtml: renderSanctuaryChrome(portal, articleHtml),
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

  const heroHtml =
    canonicalPath === '/'
      ? ''
      : `<div class="ss-listing-hero">
          <h1>${escapeHtml(title)}</h1>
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
    bodyHtml: renderSanctuaryChrome(portal, sectionHtml, canonicalPath === '/'),
  });
}

export default {
  renderDocumentPage,
  renderListingPage,
};
