import { h, Fragment, raw, renderHtmlDocument, type SafeHtml } from './jsx-runtime.js';
import { resolveColorSchemeMeta, type PortalLayoutOverrides } from './theme.js';
import type { CompiledDocument, PortalConfig } from '../types.js';

function joinBaseUrl(baseUrl: string, pathname: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanBase}${cleanPath}`;
}

export interface PageShellProps {
  portal: PortalConfig;
  title: string;
  description?: string;
  canonicalPath: string;
  hasPortalThemeCss: boolean;
  hasFontsCss?: boolean;
  bodyClass?: string;
  islandScriptUrl?: string;
  islandStyleUrls?: string[];
  children?: SafeHtml;
}

export function HtmlDocument(props: PageShellProps): SafeHtml {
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
    children,
  } = props;
  const fullTitle = title === portal.title ? portal.title : `${title} — ${portal.title}`;
  const canonicalUrl = joinBaseUrl(portal.baseUrl, canonicalPath);
  const desc = description ?? portal.description;
  const colorScheme = portal.colorScheme ?? 'auto';
  const colorSchemeMeta = resolveColorSchemeMeta(colorScheme);

  return (
    <html lang={portal.language ?? 'en'} data-color-scheme={colorScheme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content={colorSchemeMeta} />
        <title>{fullTitle}</title>
        <meta name="description" content={desc} />
        {portal.author ? <meta name="author" content={portal.author} /> : null}
        {canonicalPath === '/404.html' ? <meta name="robots" content="noindex" /> : <link rel="canonical" href={canonicalUrl} />}
        <meta property="og:type" content={canonicalPath === '/' || canonicalPath.endsWith('/essays/') || canonicalPath.endsWith('/posts/') || canonicalPath.endsWith('/releases/') || canonicalPath.endsWith('/rooms/') ? 'website' : 'article'} />
        <meta property="og:title" content={fullTitle} />
        <meta property="og:description" content={desc} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:site_name" content={portal.title} />
        <meta name="twitter:card" content="summary" />
        <link rel="alternate" type="application/atom+xml" title={`${portal.title} (Atom)`} href="/feed.xml" />
        <link rel="alternate" type="application/feed+json" title={`${portal.title} (JSON)`} href="/feed.json" />
        <link
          rel="icon"
          type="image/svg+xml"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23181816'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-family='Georgia,serif' font-size='18' fill='%23fafaf8'%3ED%3C/text%3E%3C/svg%3E"
        />
        <link rel="stylesheet" href="/assets/base.css" />
        {hasFontsCss ? <link rel="stylesheet" href="/assets/fonts.css" /> : null}
        {hasPortalThemeCss ? <link rel="stylesheet" href="/assets/theme.css" /> : null}
        {islandStyleUrls?.map((href) => (
          <link rel="stylesheet" href={href} />
        ))}
      </head>
      <body className={bodyClass}>
        {children}
        {islandScriptUrl ? <script type="module" src={islandScriptUrl}></script> : null}
      </body>
    </html>
  );
}

export function PortalChrome(props: {
  portal: PortalConfig;
  children?: SafeHtml;
}): SafeHtml {
  const { portal, children } = props;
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
      <header className="dx-header">
        <div className="dx-shell dx-header-inner">
          <a className="dx-brand" href="/">
            {portal.title}
          </a>
          <nav className="dx-nav" aria-label="Primary">
            {nav.map((item) => (
              <a href={item.href}>{item.label}</a>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" className="dx-main">
        <div className="dx-shell">{children}</div>
      </main>
      <footer className="dx-footer">
        <div className="dx-shell">
          {portal.footerNote ? <p>{portal.footerNote}</p> : null}
          <p>
            Built with <a href="https://github.com/copalero/didxa">Didxa</a>, a minimalist open-source publishing system.
          </p>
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
  overrides?: PortalLayoutOverrides | null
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
    return overrides.renderDocumentPage(portal, doc, hasPortalThemeCss, hasFontsCss);
  }

  return renderHtmlDocument(
    <HtmlDocument
      portal={portal}
      title={frontmatter.title}
      description={frontmatter.summary}
      canonicalPath={doc.url}
      hasPortalThemeCss={hasPortalThemeCss}
      hasFontsCss={hasFontsCss}
      islandScriptUrl={doc.islandScriptUrl}
      islandStyleUrls={doc.islandStyleUrls}
    >
      <PortalChrome portal={portal}>
        <article className="dx-prose">
          <h1>{frontmatter.title}</h1>
          <div className="dx-meta">
            <span className="dx-badge">{frontmatter.kind}</span>
            {frontmatter.project && frontmatter.version ? (
              <span>
                {frontmatter.project} {frontmatter.version}
              </span>
            ) : null}
            {frontmatter.publishedAt ? <time dateTime={frontmatter.publishedAt}>{frontmatter.publishedAt}</time> : null}
            <span>{readingTimeMinutes} min read</span>
          </div>
          {raw(html)}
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
  overrides?: PortalLayoutOverrides | null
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
    >
      <PortalChrome portal={portal}>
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
