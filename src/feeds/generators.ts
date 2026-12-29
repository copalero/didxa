import { escapeHtml } from '../render/jsx-runtime.js';
import type { CompiledDocument, PortalConfig } from '../types.js';

function joinUrl(baseUrl: string, pathname: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const p = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${p}`;
}

function toIsoDate(dateStr?: string): string {
  if (!dateStr) return new Date().toISOString();
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function escapeXml(input: string): string {
  // Strip illegal XML 1.0 C0 control characters (W3C XML 1.0 §2.2) before entity escaping
  const cleaned = input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return escapeHtml(cleaned);
}

export function generateAtomFeed(portal: PortalConfig, docs: CompiledDocument[]): string {
  const feedItems = docs
    .filter((d) => d.frontmatter.kind !== 'page')
    .slice(0, 50);
  const updated = feedItems[0]?.frontmatter.updatedAt ?? feedItems[0]?.frontmatter.publishedAt;

  const entries = feedItems
    .map((doc) => {
      const url = joinUrl(portal.baseUrl, doc.url);
      const pub = toIsoDate(doc.frontmatter.updatedAt ?? doc.frontmatter.publishedAt);
      const summary = doc.frontmatter.summary ?? doc.plainText.slice(0, 220);
      return `  <entry>
    <title>${escapeXml(doc.frontmatter.title)}</title>
    <link href="${escapeXml(url)}" />
    <id>${escapeXml(url)}</id>
    <updated>${pub}</updated>
    <summary>${escapeXml(summary)}</summary>
  </entry>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(portal.title)}</title>
  <subtitle>${escapeXml(portal.tagline || portal.description)}</subtitle>
  <link href="${escapeXml(joinUrl(portal.baseUrl, '/feed.xml'))}" rel="self" />
  <link href="${escapeXml(joinUrl(portal.baseUrl, '/'))}" />
  <id>${escapeXml(joinUrl(portal.baseUrl, '/'))}</id>
  <updated>${toIsoDate(updated)}</updated>
${entries}
</feed>
`;
}

export function generateJsonFeed(portal: PortalConfig, docs: CompiledDocument[]): string {
  const items = docs
    .filter((d) => d.frontmatter.kind !== 'page')
    .slice(0, 50)
    .map((doc) => {
      const url = joinUrl(portal.baseUrl, doc.url);
      return {
        id: url,
        url,
        title: doc.frontmatter.title,
        summary: doc.frontmatter.summary ?? doc.plainText.slice(0, 220),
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
