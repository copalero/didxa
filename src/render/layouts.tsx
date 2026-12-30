import { h, Fragment, raw, renderHtmlDocument, type SafeHtml } from './jsx-runtime.js';
import { resolveColorSchemeMeta, type PortalLayoutOverrides } from './theme.js';
import { slugifyTag } from '../router/urls.js';
import type { CompiledDocument, ContentKind, PortalConfig, TagArchive } from '../types.js';

function joinBaseUrl(baseUrl: string, pathname: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanBase}${cleanPath}`;
}

function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildDocumentJsonLd(
  portal: PortalConfig,
  doc: CompiledDocument
): Record<string, unknown>[] {
  const { frontmatter } = doc;
  const hasStructuredMeta = Boolean(
    frontmatter.verdict ||
      (frontmatter.facts && frontmatter.facts.length > 0) ||
      frontmatter.author ||
      frontmatter.reviewer ||
      (frontmatter.references && frontmatter.references.length > 0) ||
      (frontmatter.faq && frontmatter.faq.length > 0)
  );
  if (!hasStructuredMeta || doc.url === '/404.html') return [];

  const blocks: Record<string, unknown>[] = [];
  const canonicalUrl = joinBaseUrl(portal.baseUrl, doc.url);
  const cleanBaseUrl = portal.baseUrl.replace(/\/+$/, '');

  if (frontmatter.kind !== 'page') {
    const authorName = frontmatter.author?.name ?? portal.author ?? portal.title;
    const article: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: frontmatter.title,
      url: canonicalUrl,
      mainEntityOfPage: canonicalUrl,
      author: {
        '@type': 'Person',
        name: authorName,
      },
      publisher: {
        '@type': 'Organization',
        name: portal.title,
        url: cleanBaseUrl,
      },
    };
    if (frontmatter.summary) article.description = frontmatter.summary;
    if (frontmatter.publishedAt) article.datePublished = frontmatter.publishedAt;
    if (frontmatter.updatedAt || frontmatter.publishedAt) {
      article.dateModified = frontmatter.updatedAt ?? frontmatter.publishedAt;
    }
    if (frontmatter.tags && frontmatter.tags.length > 0) {
      article.keywords = frontmatter.tags.join(', ');
    }
    if (frontmatter.reviewer?.name) {
      article.reviewedBy = {
        '@type': 'Person',
        name: frontmatter.reviewer.credentials
          ? `${frontmatter.reviewer.name}, ${frontmatter.reviewer.credentials}`
          : frontmatter.reviewer.name,
      };
    }
    blocks.push(article);
  }

  if (frontmatter.faq && frontmatter.faq.length > 0) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: frontmatter.faq.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return blocks;
}

function kindToSectionHref(kind: ContentKind): string | null {
  switch (kind) {
    case 'essay':
      return '/essays/';
    case 'post':
      return '/posts/';
    case 'release':
      return '/releases/';
    case 'room':
      return '/rooms/';
    default:
      return null;
  }
}

function isNavItemActive(href: string, canonicalPath?: string): boolean {
  if (!canonicalPath) return false;
  if (href === '/') return canonicalPath === '/';
  const normalizedHref = href.includes('.') || href.endsWith('/') ? href : `${href}/`;
  if (normalizedHref.endsWith('/')) {
    return canonicalPath === normalizedHref || canonicalPath.startsWith(normalizedHref);
  }
  return canonicalPath === normalizedHref;
}

export interface PageShellProps {
  portal: PortalConfig;
  title: string;
  description?: string;
  canonicalPath: string;
  hasPortalThemeCss: boolean;
  hasFontsCss?: boolean;
  hasFaviconSvg?: boolean;
  ogImage?: string;
  minimalCss?: boolean;
  bodyClass?: string;
  islandScriptUrl?: string;
  islandStyleUrls?: string[];
  jsonLd?: Record<string, unknown>[];
  children?: SafeHtml;
}

export interface DocumentRenderContext {
  prevDoc?: CompiledDocument;
  nextDoc?: CompiledDocument;
  hasFaviconSvg?: boolean;
  hasTagPages?: boolean;
}

const DEFAULT_FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%23efe4d2'/%3E%3Cpath d='M28 8H36V12H40V16H44V20H48V24H52V28H56V36H52V40H48V44H44V48H40V52H36V56H28V52H24V48H20V44H16V40H12V36H8V28H12V24H16V20H20V16H24V12H28Z' fill='%233b2a22'/%3E%3Cpath d='M28 16H36V20H40V24H44V28H48V36H44V40H40V44H36V48H28V44H24V40H20V36H16V28H20V24H24V20H28Z' fill='%23b24e2e'/%3E%3Cpath d='M28 24H36V28H40V36H36V40H28V36H24V28H28Z' fill='%23efe4d2'/%3E%3Crect x='28' y='28' width='8' height='8' fill='%23c78a3b'/%3E%3C/svg%3E";

const DX_THEME_INIT_SCRIPT =
  "(function(){try{var s=localStorage.getItem('dx-color-scheme');if(s==='light'||s==='dark'){var m=document.querySelector('meta[name=\"color-scheme\"]');if(m)m.content=s;document.documentElement.dataset.colorScheme=s;}}catch(e){}})();";

const DX_THEME_TOGGLE_SCRIPT =
  "(function(){var K='dx-color-scheme',btn=document.getElementById('dx-theme-toggle'),meta=document.querySelector('meta[name=\"color-scheme\"]'),mq=window.matchMedia('(prefers-color-scheme: dark)'),def=(btn&&btn.dataset.defaultScheme)||'auto';function read(){try{var v=localStorage.getItem(K);return v==='light'||v==='dark'?v:null;}catch(e){return null;}}function apply(v){var eff=v||(def==='light'||def==='dark'?def:'light dark');if(meta)meta.content=eff;document.documentElement.dataset.colorScheme=v||def;}if(btn){btn.addEventListener('click',function(){var sys=mq.matches?'dark':'light';var base=def==='light'||def==='dark'?def:sys;var rendered=read()||base;var target=rendered==='dark'?'light':'dark';if(target===base){try{localStorage.removeItem(K);}catch(e){}apply(null);}else{try{localStorage.setItem(K,target);}catch(e){}apply(target);}});}window.addEventListener('storage',function(e){if(e.key===K){apply(read());}});})();";

const DX_MOON_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

const DX_SUN_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

export function HtmlDocument(props: PageShellProps): SafeHtml {
  const {
    portal,
    title,
    description,
    canonicalPath,
    hasPortalThemeCss,
    hasFontsCss = false,
    hasFaviconSvg = false,
    ogImage,
    minimalCss = false,
    bodyClass,
    islandScriptUrl,
    islandStyleUrls,
    jsonLd,
    children,
  } = props;
  const fullTitle = title === portal.title ? portal.title : `${title} — ${portal.title}`;
  const canonicalUrl = joinBaseUrl(portal.baseUrl, canonicalPath);
  const desc = description ?? portal.description;
  const colorScheme = portal.colorScheme ?? 'auto';
  const colorSchemeMeta = resolveColorSchemeMeta(colorScheme);
  const includeThemeToggle = !minimalCss && bodyClass !== 'dx-canvas';
  const rawOgImage = ogImage ?? portal.ogImage;
  const ogImageUrl = rawOgImage
    ? /^https?:\/\//i.test(rawOgImage)
      ? rawOgImage
      : joinBaseUrl(portal.baseUrl, rawOgImage)
    : undefined;
  const faviconHref = hasFaviconSvg ? '/favicon.svg' : DEFAULT_FAVICON_DATA_URI;

  return (
    <html lang={portal.language ?? 'en'} data-color-scheme={colorScheme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content={colorSchemeMeta} />
        {includeThemeToggle ? (
          <script data-dx-theme="init">{raw(DX_THEME_INIT_SCRIPT)}</script>
        ) : null}
        <title>{fullTitle}</title>
        <meta name="description" content={desc} />
        {portal.author ? <meta name="author" content={portal.author} /> : null}
        {canonicalPath === '/404.html' ? <meta name="robots" content="noindex" /> : <link rel="canonical" href={canonicalUrl} />}
        <meta property="og:type" content={canonicalPath === '/' || canonicalPath.endsWith('/essays/') || canonicalPath.endsWith('/posts/') || canonicalPath.endsWith('/releases/') || canonicalPath.endsWith('/rooms/') || canonicalPath.startsWith('/tags/') ? 'website' : 'article'} />
        <meta property="og:title" content={fullTitle} />
        <meta property="og:description" content={desc} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:site_name" content={portal.title} />
        {ogImageUrl ? <meta property="og:image" content={ogImageUrl} /> : null}
        <meta name="twitter:card" content={ogImageUrl ? 'summary_large_image' : 'summary'} />
        <link rel="alternate" type="application/atom+xml" title={`${portal.title} (Atom)`} href="/feed.xml" />
        <link rel="alternate" type="application/feed+json" title={`${portal.title} (JSON)`} href="/feed.json" />
        <link rel="icon" type="image/svg+xml" href={faviconHref} />
        {!minimalCss ? <link rel="stylesheet" href="/assets/base.css" /> : null}
        {!minimalCss && hasFontsCss ? <link rel="stylesheet" href="/assets/fonts.css" /> : null}
        {!minimalCss && hasPortalThemeCss ? <link rel="stylesheet" href="/assets/theme.css" /> : null}
        {islandStyleUrls?.map((href) => (
          <link rel="stylesheet" href={href} />
        ))}
        {jsonLd?.map((entry) => (
          <script type="application/ld+json">{raw(serializeJsonLd(entry))}</script>
        ))}
      </head>
      <body className={bodyClass}>
        {children}
        {includeThemeToggle ? (
          <script data-dx-theme="toggle">{raw(DX_THEME_TOGGLE_SCRIPT)}</script>
        ) : null}
        {islandScriptUrl ? <script type="module" src={islandScriptUrl}></script> : null}
      </body>
    </html>
  );
}

/**
 * Reusable shell helper for custom portal `theme/layouts.ts` modules so they
 * stay automatically in sync with Didxa's <head> SEO, OpenGraph, feeds, and noindex tags.
 */
export function renderPageShell(
  props: Omit<PageShellProps, 'children'> & { bodyHtml: string }
): string {
  const { bodyHtml, ...shellProps } = props;
  return renderHtmlDocument(
    <HtmlDocument {...shellProps}>{raw(bodyHtml)}</HtmlDocument>
  );
}

export function PortalChrome(props: {
  portal: PortalConfig;
  canonicalPath?: string;
  children?: SafeHtml;
}): SafeHtml {
  const { portal, canonicalPath, children } = props;
  const colorScheme = portal.colorScheme ?? 'auto';
  const nav = portal.nav ?? [
    { label: 'Home', href: '/' },
    { label: 'Essays', href: '/essays/' },
    { label: 'Posts', href: '/posts/' },
    { label: 'Releases', href: '/releases/' },
    { label: 'Feed', href: '/feed.xml' },
  ];

  return (
    <>
      <a className="dx-skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="dx-header dx-no-print">
        <div className="dx-shell dx-header-inner">
          <a className="dx-brand" href="/">
            {portal.title}
          </a>
          <button
            type="button"
            id="dx-theme-toggle"
            className="dx-theme-toggle"
            data-default-scheme={colorScheme}
          >
            <span className="dx-theme-opt dx-theme-to-dark">
              {raw(DX_MOON_SVG)}
              <span className="dx-sr-only">Switch to dark mode</span>
            </span>
            <span className="dx-theme-opt dx-theme-to-light">
              {raw(DX_SUN_SVG)}
              <span className="dx-sr-only">Switch to light mode</span>
            </span>
          </button>
          <nav className="dx-nav" aria-label="Primary">
            {nav.map((item) => (
              <a
                href={item.href}
                aria-current={isNavItemActive(item.href, canonicalPath) ? 'page' : undefined}
                title={item.href.endsWith('.xml') ? 'Atom RSS feed (XML)' : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" className="dx-main">
        <div className="dx-shell">{children}</div>
      </main>
      <footer className="dx-footer dx-no-print">
        <div className="dx-shell">
          {portal.footerNote ? <p>{portal.footerNote}</p> : null}
          <p>
            Built with <a href="https://github.com/copalero/didxa">Didxa</a>, a minimalist open-source publishing system.
          </p>
          <div className="dx-footer-feeds">
            <a href="/feed.xml">Atom Feed</a>
            <a href="/feed.json">JSON Feed</a>
          </div>
        </div>
      </footer>
    </>
  );
}

export function renderDocumentPage(
  portal: PortalConfig,
  doc: CompiledDocument,
  hasPortalThemeCss: boolean,
  hasFontsCss = false,
  overrides?: PortalLayoutOverrides | null,
  context?: DocumentRenderContext
): string {
  const { frontmatter, html, readingTimeMinutes } = doc;

  // Full-bleed Canvas Mode (ADR-005): zero portal chrome for immersive pages
  if (frontmatter.layout === 'canvas') {
    return renderHtmlDocument(
      <HtmlDocument
        portal={portal}
        title={frontmatter.title}
        description={frontmatter.summary}
        canonicalPath={doc.url}
        hasPortalThemeCss={hasPortalThemeCss}
        hasFontsCss={hasFontsCss}
        hasFaviconSvg={context?.hasFaviconSvg}
        ogImage={frontmatter.ogImage}
        minimalCss={Boolean(frontmatter.minimalCss)}
        bodyClass="dx-canvas"
        islandScriptUrl={doc.islandScriptUrl}
        islandStyleUrls={doc.islandStyleUrls}
      >
        <main id="didxa-canvas-root" data-portal={portal.id} data-slug={frontmatter.slug}>
          {raw(html)}
        </main>
      </HtmlDocument>
    );
  }

  if (overrides?.renderDocumentPage) {
    return overrides.renderDocumentPage(portal, doc, hasPortalThemeCss, hasFontsCss, context);
  }

  const is404 = doc.url === '/404.html';
  const sectionHref = kindToSectionHref(frontmatter.kind);
  const jsonLd = buildDocumentJsonLd(portal, doc);

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title={frontmatter.title}
      description={frontmatter.summary}
      canonicalPath={doc.url}
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      hasFaviconSvg={context?.hasFaviconSvg}
      ogImage={frontmatter.ogImage}
      islandScriptUrl={doc.islandScriptUrl}
      islandStyleUrls={doc.islandStyleUrls}
      jsonLd={jsonLd.length > 0 ? jsonLd : undefined}
    >
      <PortalChrome portal={portal} canonicalPath={doc.url}>
        <article className="dx-prose">
          <h1>{frontmatter.title}</h1>
          {!is404 ? (
            <div className="dx-meta">
              {frontmatter.draft ? <span className="dx-badge dx-badge--draft">Draft</span> : null}
              {sectionHref ? (
                <a className="dx-badge" href={sectionHref}>
                  {frontmatter.kind}
                </a>
              ) : (
                <span className="dx-badge">{frontmatter.kind}</span>
              )}
              {frontmatter.project && frontmatter.version ? (
                <span>
                  {frontmatter.project} {frontmatter.version}
                </span>
              ) : null}
              {frontmatter.location ?? portal.location ? (
                <span className="dx-location">{frontmatter.location ?? portal.location}</span>
              ) : null}
              {frontmatter.publishedAt ? (
                <time dateTime={frontmatter.publishedAt}>{frontmatter.publishedAt}</time>
              ) : null}
              {frontmatter.updatedAt && frontmatter.updatedAt !== frontmatter.publishedAt ? (
                <span>
                  Updated <time dateTime={frontmatter.updatedAt}>{frontmatter.updatedAt}</time>
                </span>
              ) : null}
              <span>{readingTimeMinutes} min read</span>
              {doc.historyUrl && doc.revisions && doc.revisions.length > 0 ? (
                <a className="dx-history-link dx-no-print" href={doc.historyUrl}>
                  {doc.revisions.length > 1
                    ? `Revision history (${doc.revisions.length})`
                    : 'Revision history'}
                </a>
              ) : null}
            </div>
          ) : null}
          {!is404 && (frontmatter.author || frontmatter.reviewer) ? (
            <div className="dx-byline">
              {frontmatter.author ? (
                <p className="dx-byline-row">
                  <strong>Author:</strong>{' '}
                  {frontmatter.author.url ? (
                    <a href={frontmatter.author.url}>{frontmatter.author.name}</a>
                  ) : (
                    frontmatter.author.name
                  )}
                  {frontmatter.author.credentials ? `, ${frontmatter.author.credentials}` : ''}
                  {frontmatter.author.verifiedPseudonym ? (
                    <span className="dx-badge">Verified pseudonym</span>
                  ) : null}
                </p>
              ) : null}
              {frontmatter.author?.bio ? (
                <p className="dx-byline-bio">{frontmatter.author.bio}</p>
              ) : null}
              {frontmatter.reviewer ? (
                <p className="dx-byline-row">
                  <strong>Reviewed by:</strong> {frontmatter.reviewer.name}
                  {frontmatter.reviewer.credentials ? `, ${frontmatter.reviewer.credentials}` : ''}
                  {frontmatter.reviewer.reviewedAt ? (
                    <>
                      {' '}
                      (<time dateTime={frontmatter.reviewer.reviewedAt}>{frontmatter.reviewer.reviewedAt}</time>)
                    </>
                  ) : null}
                  {frontmatter.reviewer.verifiedPseudonym ? (
                    <span className="dx-badge">Verified pseudonym</span>
                  ) : null}
                </p>
              ) : null}
            </div>
          ) : null}
          {!is404 && frontmatter.verdict ? (
            <aside className={`dx-verdict dx-verdict--${frontmatter.verdict.status}`} aria-label="Verdict">
              <div className="dx-verdict-label">{frontmatter.verdict.label}</div>
              {frontmatter.verdict.summary ? <p>{frontmatter.verdict.summary}</p> : null}
            </aside>
          ) : null}
          {!is404 && frontmatter.facts && frontmatter.facts.length > 0 ? (
            <dl className="dx-facts" aria-label="Summary details">
              {frontmatter.facts.map((fact) => (
                <div className="dx-fact-row">
                  <dt>{fact.label}</dt>
                  <dd>
                    {fact.value ? <span>{fact.value}</span> : null}
                    {fact.tags && fact.tags.length > 0 ? (
                      <span className="dx-fact-tags">
                        {fact.tags.map((tag) => (
                          <a className="dx-tag" href={`/tags/${slugifyTag(tag)}/`}>
                            #{tag}
                          </a>
                        ))}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {raw(html)}
          {!is404 && frontmatter.faq && frontmatter.faq.length > 0 ? (
            <section className="dx-faq" aria-labelledby="dx-faq-heading">
              <h2 id="dx-faq-heading">Frequently Asked Questions</h2>
              {frontmatter.faq.map((item) => (
                <details className="dx-faq-item" open>
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </section>
          ) : null}
          {!is404 && frontmatter.references && frontmatter.references.length > 0 ? (
            <section className="dx-references" aria-labelledby="dx-references-heading">
              <h2 id="dx-references-heading">References</h2>
              <ol>
                {frontmatter.references.map((ref) => (
                  <li>
                    {ref.authors ? `${ref.authors} ` : ''}
                    {ref.year ? `(${ref.year}). ` : ''}
                    {ref.url ? <a href={ref.url}>{ref.title}</a> : <span>{ref.title}</span>}
                    {ref.source ? `. ${ref.source}` : ''}
                    {ref.doi ? (
                      <>
                        {' '}
                        <a href={`https://doi.org/${ref.doi}`}>doi:{ref.doi}</a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {!is404 && frontmatter.tags && frontmatter.tags.length > 0 ? (
            <div className="dx-tags" aria-label="Tags">
              {frontmatter.tags.map((tag) =>
                context?.hasTagPages ? (
                  <a className="dx-tag" href={`/tags/${slugifyTag(tag)}/`}>
                    #{tag}
                  </a>
                ) : (
                  <span className="dx-tag">#{tag}</span>
                )
              )}
            </div>
          ) : null}
          {!is404 && (context?.prevDoc || context?.nextDoc) ? (
            <nav className="dx-doc-nav dx-no-print" aria-label="Adjacent entries">
              {context.prevDoc ? (
                <a href={context.prevDoc.url}>
                  <span className="dx-doc-nav-label">← Newer</span>
                  <span>{context.prevDoc.frontmatter.title}</span>
                </a>
              ) : null}
              {context.nextDoc ? (
                <a href={context.nextDoc.url}>
                  <span className="dx-doc-nav-label">Older →</span>
                  <span>{context.nextDoc.frontmatter.title}</span>
                </a>
              ) : null}
            </nav>
          ) : null}
        </article>
      </PortalChrome>
    </HtmlDocument>
  );
}

export function renderListingPage(
  portal: PortalConfig,
  title: string,
  intro: string,
  canonicalPath: string,
  docs: CompiledDocument[],
  hasPortalThemeCss: boolean,
  hasFontsCss = false,
  overrides?: PortalLayoutOverrides | null,
  hasFaviconSvg = false
): string {
  if (overrides?.renderListingPage) {
    return overrides.renderListingPage(
      portal,
      title,
      intro,
      canonicalPath,
      docs,
      hasPortalThemeCss,
      hasFontsCss
    );
  }

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title={title}
      description={intro}
      canonicalPath={canonicalPath}
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      hasFaviconSvg={hasFaviconSvg}
    >
      <PortalChrome portal={portal} canonicalPath={canonicalPath}>
        <section className="dx-prose">
          <h1>{title}</h1>
          <p>{intro}</p>
          {docs.length === 0 ? (
            <p>Nothing published here yet.</p>
          ) : (
            <ul className="dx-list">
              {docs.map((doc) => (
                <li className="dx-list-item">
                  <a className="dx-list-title" href={doc.url}>
                    {doc.frontmatter.title}
                  </a>
                  <div className="dx-meta" style="margin-bottom: 0.35rem; margin-top: 0.35rem;">
                    {doc.frontmatter.draft ? <span className="dx-badge dx-badge--draft">Draft</span> : null}
                    <span className="dx-badge">{doc.frontmatter.kind}</span>
                    {doc.frontmatter.publishedAt ? (
                      <time dateTime={doc.frontmatter.publishedAt}>{doc.frontmatter.publishedAt}</time>
                    ) : null}
                    {doc.frontmatter.project && doc.frontmatter.version ? (
                      <span>
                        {doc.frontmatter.project} {doc.frontmatter.version}
                      </span>
                    ) : null}
                  </div>
                  {doc.frontmatter.summary ? <p style="margin: 0.35rem 0 0;">{doc.frontmatter.summary}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </PortalChrome>
    </HtmlDocument>
  );
}

/**
 * Render a zero-JS static per-article `/history/` page backed by Git commits (ADR-008).
 */
export function renderHistoryPage(
  portal: PortalConfig,
  doc: CompiledDocument,
  hasPortalThemeCss: boolean,
  hasFontsCss = false,
  hasFaviconSvg = false
): string {
  const revisions = doc.revisions ?? [];
  const historyPath = doc.historyUrl ?? `${doc.url}history/`;

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title={`Revision History: ${doc.frontmatter.title}`}
      description={`Revision history for ${doc.frontmatter.title} on ${portal.title}.`}
      canonicalPath={historyPath}
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      hasFaviconSvg={hasFaviconSvg}
    >
      <PortalChrome portal={portal} canonicalPath={doc.url}>
        <section className="dx-prose">
          <p className="dx-no-print">
            <a className="dx-return-link" href={doc.url}>
              ← Back to article
            </a>
          </p>
          <h1>Revision History</h1>
          <p>
            <strong>{doc.frontmatter.title}</strong> — {revisions.length}{' '}
            {revisions.length === 1 ? 'recorded revision' : 'recorded revisions'}.
          </p>
          {revisions.length === 0 ? (
            <p>No revision history is recorded for this document yet.</p>
          ) : (
            <ol className="dx-history-list">
              {revisions.map((rev, idx) => (
                <li className="dx-history-item">
                  <div className="dx-history-head">
                    <time dateTime={rev.isoDate || rev.date}>{rev.date}</time>
                    <code className="dx-history-hash">{rev.shortHash}</code>
                    {idx === 0 ? <span className="dx-badge">Latest</span> : null}
                    {(rev.addedLines > 0 || rev.removedLines > 0) ? (
                      <span className="dx-diff-stat">
                        <span className="dx-diff-stat-add">+{rev.addedLines}</span>{' '}
                        <span className="dx-diff-stat-del">-{rev.removedLines}</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="dx-history-subject">{rev.subject || 'Update document'}</p>
                  {rev.diff ? (
                    <details className="dx-diff-details">
                      <summary>View diff</summary>
                      <pre className="dx-diff">
                        <code>
                          {rev.diff.split('\n').map((line) => {
                            const cls = line.startsWith('@@')
                              ? 'dx-diff-line dx-diff-hunk'
                              : line.startsWith('+')
                                ? 'dx-diff-line dx-diff-add'
                                : line.startsWith('-')
                                  ? 'dx-diff-line dx-diff-del'
                                  : 'dx-diff-line';
                            return <span className={cls}>{line + '\n'}</span>;
                          })}
                        </code>
                      </pre>
                    </details>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          <p className="dx-no-print" style="margin-top: 2rem;">
            <a className="dx-return-link" href={doc.url}>
              ← Back to article
            </a>
          </p>
        </section>
      </PortalChrome>
    </HtmlDocument>
  );
}

/**
 * Render the `/tags/` topics & tags index page.
 */
export function renderTagIndexPage(
  portal: PortalConfig,
  tags: TagArchive[],
  hasPortalThemeCss: boolean,
  hasFontsCss = false,
  overrides?: PortalLayoutOverrides | null,
  hasFaviconSvg = false
): string {
  if (overrides?.renderTagIndexPage) {
    return overrides.renderTagIndexPage(portal, tags, hasPortalThemeCss, hasFontsCss);
  }

  const grouped = new Map<string, TagArchive[]>();
  for (const tag of tags) {
    const cat = tag.category || 'Topics';
    const list = grouped.get(cat) ?? [];
    list.push(tag);
    grouped.set(cat, list);
  }

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title="Topics & Tags"
      description={`Browse all topics and tags published on ${portal.title}.`}
      canonicalPath="/tags/"
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      hasFaviconSvg={hasFaviconSvg}
    >
      <PortalChrome portal={portal} canonicalPath="/tags/">
        <section className="dx-prose">
          <h1>Topics &amp; Tags</h1>
          <p>Browse entries by topic.</p>
          {tags.length === 0 ? (
            <p>No tagged entries published yet.</p>
          ) : (
            [...grouped.entries()].map(([category, items]) => (
              <div className="dx-tag-group">
                {grouped.size > 1 ? <h2>{category}</h2> : null}
                <ul className="dx-tag-grid">
                  {items.map((tag) => (
                    <li className="dx-tag-card">
                      <a className="dx-tag-card-title" href={tag.url}>
                        {tag.title}
                      </a>
                      <span className="dx-tag-card-count">
                        {tag.documents.length} {tag.documents.length === 1 ? 'entry' : 'entries'}
                      </span>
                      {tag.description ? <p className="dx-tag-card-desc">{tag.description}</p> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </PortalChrome>
    </HtmlDocument>
  );
}

/**
 * Render an individual `/tags/<slug>/` archive page.
 */
export function renderTagPage(
  portal: PortalConfig,
  tag: TagArchive,
  hasPortalThemeCss: boolean,
  hasFontsCss = false,
  overrides?: PortalLayoutOverrides | null,
  hasFaviconSvg = false
): string {
  if (overrides?.renderTagPage) {
    return overrides.renderTagPage(portal, tag, hasPortalThemeCss, hasFontsCss);
  }

  const intro =
    tag.description ??
    `${tag.documents.length} ${tag.documents.length === 1 ? 'entry' : 'entries'} tagged "${tag.title}".`;

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title={tag.title}
      description={intro}
      canonicalPath={tag.url}
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      hasFaviconSvg={hasFaviconSvg}
    >
      <PortalChrome portal={portal} canonicalPath={tag.url}>
        <section className="dx-prose">
          <p className="dx-no-print">
            <a className="dx-return-link" href="/tags/">
              ← All topics
            </a>
          </p>
          <h1>{tag.title}</h1>
          <p>{intro}</p>
          {tag.documents.length === 0 ? (
            <p>Nothing published under this topic yet.</p>
          ) : (
            <ul className="dx-list">
              {tag.documents.map((doc) => (
                <li className="dx-list-item">
                  <a className="dx-list-title" href={doc.url}>
                    {doc.frontmatter.title}
                  </a>
                  <div className="dx-meta" style="margin-bottom: 0.35rem; margin-top: 0.35rem;">
                    {doc.frontmatter.verdict ? (
                      <span className={`dx-badge dx-verdict-badge--${doc.frontmatter.verdict.status}`}>
                        {doc.frontmatter.verdict.label}
                      </span>
                    ) : null}
                    <span className="dx-badge">{doc.frontmatter.kind}</span>
                    {doc.frontmatter.publishedAt ? (
                      <time dateTime={doc.frontmatter.publishedAt}>{doc.frontmatter.publishedAt}</time>
                    ) : null}
                  </div>
                  {doc.frontmatter.summary ? (
                    <p style="margin: 0.35rem 0 0;">{doc.frontmatter.summary}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </PortalChrome>
    </HtmlDocument>
  );
}

