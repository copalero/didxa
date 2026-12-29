import { escapeHtml } from '../render/jsx-runtime.js';
import type { CompiledDocument, PortalConfig } from '../types.js';

function joinUrl(baseUrl: string, pathname: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const p = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${p}`;
}

const DETERMINISTIC_EPOCH = '1970-01-01T00:00:00.000Z';

function toIsoDate(dateStr?: string): string {
  if (!dateStr) return DETERMINISTIC_EPOCH;
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? DETERMINISTIC_EPOCH : parsed.toISOString();
}

function escapeXml(input: string): string {
  // Ensure valid UTF-16 and strip illegal XML 1.0 characters (W3C XML 1.0 §2.2)
  const maybeWellFormed = input as string & { toWellFormed?: () => string };
  const wellFormed =
    typeof maybeWellFormed.toWellFormed === 'function'
      ? maybeWellFormed.toWellFormed()
      : input.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
  const cleaned = wellFormed.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '');
  return escapeHtml(cleaned);
}

function truncateCodePoints(input: string, maxChars: number): string {
  return Array.from(input).slice(0, maxChars).join('');
}

export function generateAtomFeed(
  portal: PortalConfig,
  docs: CompiledDocument[],
  options: { stylesheetHref?: string } = {}
): string {
  const feedItems = docs
    .filter((d) => d.frontmatter.kind !== 'page')
    .slice(0, 50);

  let maxUpdated = DETERMINISTIC_EPOCH;
  for (const doc of feedItems) {
    const candidate = toIsoDate(doc.frontmatter.updatedAt ?? doc.frontmatter.publishedAt);
    if (candidate > maxUpdated) maxUpdated = candidate;
  }

  const authorName = portal.author || portal.title;
  const homeUrl = joinUrl(portal.baseUrl, '/');

  const entries = feedItems
    .map((doc) => {
      const url = joinUrl(portal.baseUrl, doc.url);
      const pub = toIsoDate(doc.frontmatter.updatedAt ?? doc.frontmatter.publishedAt);
      const summary = doc.frontmatter.summary ?? truncateCodePoints(doc.plainText, 220);
      const publishedTag = doc.frontmatter.publishedAt
        ? `\n    <published>${toIsoDate(doc.frontmatter.publishedAt)}</published>`
        : '';
      const categoryTags = (doc.frontmatter.tags ?? [])
        .map((t) => `\n    <category term="${escapeXml(t)}" />`)
        .join('');
      return `  <entry>
    <title>${escapeXml(doc.frontmatter.title)}</title>
    <link href="${escapeXml(url)}" />
    <id>${escapeXml(url)}</id>
    <updated>${pub}</updated>${publishedTag}${categoryTags}
    <summary>${escapeXml(summary)}</summary>
    <content type="html" xml:base="${escapeXml(url)}">${escapeXml(doc.html)}</content>
  </entry>`;
    })
    .join('\n');

  const stylesheetPi = options.stylesheetHref
    ? `\n<?xml-stylesheet type="text/xsl" href="${escapeXml(options.stylesheetHref)}"?>`
    : '';

  return `<?xml version="1.0" encoding="utf-8"?>${stylesheetPi}
<feed xmlns="http://www.w3.org/2005/Atom" xml:base="${escapeXml(homeUrl)}">
  <title>${escapeXml(portal.title)}</title>
  <subtitle>${escapeXml(portal.tagline || portal.description)}</subtitle>
  <author><name>${escapeXml(authorName)}</name></author>
  <link href="${escapeXml(joinUrl(portal.baseUrl, '/feed.xml'))}" rel="self" />
  <link href="${escapeXml(homeUrl)}" />
  <id>${escapeXml(homeUrl)}</id>
  <updated>${maxUpdated}</updated>
${entries}
</feed>
`;
}

export function generateJsonFeed(portal: PortalConfig, docs: CompiledDocument[]): string {
  const authorName = portal.author || portal.title;
  const items = docs
    .filter((d) => d.frontmatter.kind !== 'page')
    .slice(0, 50)
    .map((doc) => {
      const url = joinUrl(portal.baseUrl, doc.url);
      return {
        id: url,
        url,
        title: doc.frontmatter.title,
        summary: doc.frontmatter.summary ?? truncateCodePoints(doc.plainText, 220),
        content_html: doc.html,
        date_published: doc.frontmatter.publishedAt ? toIsoDate(doc.frontmatter.publishedAt) : undefined,
        date_modified: doc.frontmatter.updatedAt ? toIsoDate(doc.frontmatter.updatedAt) : undefined,
        tags: doc.frontmatter.tags,
      };
    });

  return (
    JSON.stringify(
      {
        version: 'https://jsonfeed.org/version/1.1',
        title: portal.title,
        home_page_url: joinUrl(portal.baseUrl, '/'),
        feed_url: joinUrl(portal.baseUrl, '/feed.json'),
        description: portal.description,
        language: portal.language ?? 'en',
        authors: [{ name: authorName }],
        items,
      },
      null,
      2
    ) + '\n'
  );
}

export function generateSitemap(portal: PortalConfig, urls: string[]): string {
  const entries = [...new Set(urls)]
    .sort()
    .map((u) => `  <url><loc>${escapeXml(joinUrl(portal.baseUrl, u))}</loc></url>`)
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}
