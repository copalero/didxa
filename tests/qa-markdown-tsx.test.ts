import { describe, expect, it } from 'vitest';
import { renderMarkdownFile, validateFrontmatter } from '../src/markdown/pipeline.js';
import {
  Fragment,
  escapeHtml,
  h,
  raw,
  renderHtmlDocument,
} from '../src/render/jsx-runtime.js';
import { renderDocumentPage, renderListingPage } from '../src/render/layouts.tsx';
import type { CompiledDocument, PortalConfig } from '../src/types.js';

const XSS_SCRIPT = '<script>alert(1)</script>';
const XSS_ATTR = '" onclick="alert(1)';
const XSS_CHARS = `'&<>`;
const XSS_TITLE_BREAKOUT = '</title><script>alert("xss")</script>';

function makePortal(overrides: Partial<PortalConfig> = {}): PortalConfig {
  return {
    id: 'qa-portal',
    title: 'QA Portal',
    tagline: 'Minimalist publishing',
    description: 'A QA test portal',
    baseUrl: 'https://example.org',
    language: 'en',
    ...overrides,
  };
}

function makeDoc(overrides: Partial<CompiledDocument> = {}): CompiledDocument {
  return {
    portalId: 'qa-portal',
    sourcePath: 'content/essays/sample.md',
    frontmatter: {
      title: 'Sample Essay',
      kind: 'essay',
      slug: 'sample',
      layout: 'essay',
      summary: 'A short summary.',
      publishedAt: '2026-12-29',
    },
    url: '/essays/sample/',
    html: '<p>Safe body.</p>',
    plainText: 'Safe body.',
    wordCount: 2,
    readingTimeMinutes: 1,
    ...overrides,
  };
}

describe('1. Static TSX runtime & layout XSS / HTML escaping', () => {
  it('escapes all HTML special characters in escapeHtml, text children, and attributes', () => {
    expect(escapeHtml(`${XSS_SCRIPT}${XSS_ATTR}${XSS_CHARS}`)).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;&quot; onclick=&quot;alert(1)&#39;&amp;&lt;&gt;'
    );

    const node = h(
      'div',
      {
        className: 'box',
        'data-payload': XSS_ATTR,
        title: XSS_SCRIPT,
        hidden: true,
        disabled: false,
        'data-empty': null,
      },
      XSS_SCRIPT,
      ' ',
      XSS_CHARS,
      0,
      false,
      null,
      undefined,
      [h('span', null, XSS_ATTR)]
    );

    expect(node.__html).not.toContain('<script>');
    expect(node.__html).not.toContain(' onclick="alert(1)"');
    expect(node.__html).toContain('class="box"');
    expect(node.__html).toContain(' hidden');
    expect(node.__html).not.toContain('disabled');
    expect(node.__html).not.toContain('data-empty');
    expect(node.__html).toContain('data-payload="&quot; onclick=&quot;alert(1)"');
    expect(node.__html).toContain('title="&lt;script&gt;alert(1)&lt;/script&gt;"');
    expect(node.__html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &#39;&amp;&lt;&gt;0');
    expect(node.__html).toContain('<span>&quot; onclick=&quot;alert(1)</span>');
  });

  it('handles Fragment, void elements, htmlFor, and explicit raw() passthrough', () => {
    const frag = h(
      Fragment,
      null,
      h('label', { htmlFor: 'q' }, 'Search'),
      h('input', { id: 'q', type: 'text' }),
      raw('<em>trusted</em>')
    );

    expect(frag.__html).toBe('<label for="q">Search</label><input id="q" type="text"><em>trusted</em>');
    expect(renderHtmlDocument(frag)).toBe(
      '<!DOCTYPE html>\n<label for="q">Search</label><input id="q" type="text"><em>trusted</em>\n'
    );
  });

  it('escapes malicious strings in portal metadata, nav, document fields, and footerNote on document pages', () => {
    const portal = makePortal({
      title: `Portal ${XSS_SCRIPT} ${XSS_ATTR}`,
      tagline: `Tagline ${XSS_SCRIPT} ${XSS_CHARS}`,
      description: `Desc ${XSS_ATTR} ${XSS_CHARS}`,
      footerNote: `Footer ${XSS_SCRIPT} ${XSS_ATTR} ${XSS_CHARS}`,
      nav: [
        { label: `Nav ${XSS_SCRIPT} ${XSS_CHARS}`, href: `/search?q=${XSS_ATTR}` },
      ],
    });

    const doc = makeDoc({
      frontmatter: {
        title: `Doc ${XSS_TITLE_BREAKOUT} ${XSS_ATTR}`,
        kind: 'release',
        slug: 'safe-slug',
        layout: 'release',
        summary: `Summary ${XSS_SCRIPT} ${XSS_ATTR} ${XSS_CHARS}`,
        project: `proj${XSS_SCRIPT}`,
        version: `v1${XSS_ATTR}`,
        publishedAt: '2026-12-29',
      },
    });

    const html = renderDocumentPage(portal, doc, true, false);

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('alert(1)</script>');
    expect(html).not.toContain('alert("xss")</script>');
    expect(html).not.toMatch(/\sonclick="alert\(1\)"/);

    // Title tag breakout must be escaped
    expect(html).toContain('&lt;/title&gt;&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    // Portal title, nav label, nav href, footerNote, document summary, project/version all escaped
    expect(html).toContain('Portal &lt;script&gt;alert(1)&lt;/script&gt; &quot; onclick=&quot;alert(1)');
    expect(html).toContain('Nav &lt;script&gt;alert(1)&lt;/script&gt; &#39;&amp;&lt;&gt;');
    expect(html).toContain('href="/search?q=&quot; onclick=&quot;alert(1)"');
    expect(html).toContain('Footer &lt;script&gt;alert(1)&lt;/script&gt; &quot; onclick=&quot;alert(1) &#39;&amp;&lt;&gt;');
    expect(html).toContain('content="Summary &lt;script&gt;alert(1)&lt;/script&gt; &quot; onclick=&quot;alert(1) &#39;&amp;&lt;&gt;"');
    expect(html).toContain('proj&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('v1&quot; onclick=&quot;alert(1)');
  });

  it('escapes malicious strings in canvas layout document pages', () => {
    const portal = makePortal({
      id: `portal${XSS_ATTR}`,
      title: `Canvas ${XSS_SCRIPT}`,
    });
    const doc = makeDoc({
      frontmatter: {
        title: `Room ${XSS_SCRIPT} ${XSS_CHARS}`,
        kind: 'room',
        slug: `room${XSS_ATTR}`,
        layout: 'canvas',
        summary: `Room summary ${XSS_ATTR}`,
      },
    });

    const html = renderDocumentPage(portal, doc, false, false);

    expect(html).not.toContain('<script>');
    expect(html).not.toMatch(/\sonclick="alert\(1\)"/);
    expect(html).toContain('data-portal="portal&quot; onclick=&quot;alert(1)"');
    expect(html).toContain('data-slug="room&quot; onclick=&quot;alert(1)"');
    expect(html).toContain('content="Room summary &quot; onclick=&quot;alert(1)"');
  });

  it('escapes malicious strings in listing pages (portal title, tagline/intro, nav, doc titles & summaries, footerNote)', () => {
    const portal = makePortal({
      title: `Portal ${XSS_SCRIPT}`,
      tagline: `Tagline ${XSS_SCRIPT} ${XSS_ATTR} ${XSS_CHARS}`,
      footerNote: `Footer ${XSS_SCRIPT}`,
      nav: [{ label: `Essays ${XSS_ATTR}`, href: '/essays/' }],
    });

    const doc = makeDoc({
      frontmatter: {
        title: `Listed ${XSS_SCRIPT} ${XSS_CHARS}`,
        kind: 'essay',
        slug: 'listed-essay',
        layout: 'essay',
        summary: `Listed summary ${XSS_SCRIPT} ${XSS_ATTR}`,
      },
    });

    const html = renderListingPage(
      portal,
      portal.title,
      portal.tagline,
      '/',
      [doc],
      true,
      false
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toMatch(/\sonclick="alert\(1\)"/);
    expect(html).toContain('<h1>Portal &lt;script&gt;alert(1)&lt;/script&gt;</h1>');
    expect(html).toContain('<p>Tagline &lt;script&gt;alert(1)&lt;/script&gt; &quot; onclick=&quot;alert(1) &#39;&amp;&lt;&gt;</p>');
    expect(html).toContain('Listed &lt;script&gt;alert(1)&lt;/script&gt; &#39;&amp;&lt;&gt;');
    expect(html).toContain('Listed summary &lt;script&gt;alert(1)&lt;/script&gt; &quot; onclick=&quot;alert(1)');
    expect(html).toContain('Essays &quot; onclick=&quot;alert(1)');
    expect(html).toContain('Footer &lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('2. Unicode & linguistic script preservation (Zapotec, IPA, diacritics, emoji)', () => {
  it('preserves Zapotec glottal stops, diacritics, IPA, combining marks, tone marks, and emoji in frontmatter, headings, body, and rendered HTML', async () => {
    const combiningA = 'a\u0301'; // a + combining acute
    const combiningE = 'e\u0300'; // e + combining grave
    const md = `---
title: "Diidxa' nzhàb ʔ — ${combiningA}${combiningE} a˧˥ 🍄"
kind: essay
slug: diidxa-unicode
summary: "Glottal ʔ & nzhàb with diidxa' 🇲🇽"
---

## Diidxa'

Zapotec prose with **diidxa'**, *nzhàb*, IPA glottal stop \`ʔ\`, combining marks ${combiningA} / ${combiningE}, tone contours a˧˥ / a˥˩, and emoji 🍄🇲🇽.
`;

    const parsed = await renderMarkdownFile(md, 'content/essays/diidxa-unicode.md');
    expect(parsed.frontmatter.title).toBe(`Diidxa' nzhàb ʔ — ${combiningA}${combiningE} a˧˥ 🍄`);
    expect(parsed.frontmatter.summary).toBe("Glottal ʔ & nzhàb with diidxa' 🇲🇽");
    expect(parsed.html).toContain(`<h2 id="diidxa">Diidxa'</h2>`);
    expect(parsed.html).toContain("<strong>diidxa'</strong>");
    expect(parsed.html).toContain('<em>nzhàb</em>');
    expect(parsed.html).toContain('<code>ʔ</code>');
    expect(parsed.html).toContain(combiningA);
    expect(parsed.html).toContain(combiningE);
    expect(parsed.html).toContain('a˧˥ / a˥˩');
    expect(parsed.html).toContain('🍄🇲🇽');

    const pageHtml = renderDocumentPage(
      makePortal({ language: 'zai' }),
      makeDoc({
        frontmatter: parsed.frontmatter,
        html: parsed.html,
        plainText: parsed.plainText,
        wordCount: parsed.wordCount,
        readingTimeMinutes: parsed.readingTimeMinutes,
      }),
      false,
      false
    );
    expect(pageHtml).toContain('lang="zai"');
    expect(pageHtml).toContain('nzhàb');
    expect(pageHtml).toContain('ʔ');
    expect(pageHtml).toContain('🍄');
  });

  it('handles heading anchor slugification for purely non-ASCII headings with deterministic fallbacks', async () => {
    const md = `---
title: Non-ASCII Headings
kind: essay
slug: non-ascii-headings
---

## ʔ

First glottal heading.

## 🍄

Second emoji heading.

## ʔ

Third glottal heading.
`;
    const parsed = await renderMarkdownFile(md, 'content/essays/non-ascii-headings.md');
    expect(parsed.html).toContain('<h2 id="section">ʔ</h2>');
    expect(parsed.html).toContain('<h2 id="section-2">🍄</h2>');
    expect(parsed.html).toContain('<h2 id="section-3">ʔ</h2>');
  });

  it('normalizes diacritics consistently in heading slugs (NFC vs NFD)', async () => {
    const md = `---
title: Diacritic Slugs
kind: essay
slug: diacritic-slugs
---

## Nzhàb

Precomposed NFC grave accent.

## Nzha\u0300b

Decomposed NFD grave accent.
`;
    const parsed = await renderMarkdownFile(md, 'content/essays/diacritic-slugs.md');
    // Expected: diacritics stripped cleanly so "Nzhàb" -> "nzhab" and duplicate NFD -> "nzhab-2"
    expect(parsed.html).toContain('<h2 id="nzhab">Nzhàb</h2>');
    expect(parsed.html).toContain('<h2 id="nzhab-2">Nzha\u0300b</h2>');
  });
});

describe('3. Frontmatter validation edge cases', () => {
  it('rejects missing, blank, or non-string title', () => {
    expect(() => validateFrontmatter({}, 'content/pages/a.md')).toThrow(/Missing required frontmatter "title"/);
    expect(() => validateFrontmatter({ title: '   ' }, 'content/pages/a.md')).toThrow(
      /Missing required frontmatter "title"/
    );
    expect(() => validateFrontmatter({ title: 42 }, 'content/pages/a.md')).toThrow(
      /Missing required frontmatter "title"/
    );
  });

  it('rejects invalid kind and infers kind from sourcePath when omitted', () => {
    expect(() =>
      validateFrontmatter({ title: 'T', kind: 'podcast' }, 'content/pages/a.md')
    ).toThrow(/Invalid frontmatter "kind"/);

    expect(validateFrontmatter({ title: 'T' }, 'content/posts/hello.md').kind).toBe('post');
    expect(validateFrontmatter({ title: 'T' }, 'content/essays/hello.md').kind).toBe('essay');
    expect(validateFrontmatter({ title: 'T' }, 'content/rooms/hello.md').kind).toBe('room');
    expect(validateFrontmatter({ title: 'T' }, 'content/pages/hello.md').kind).toBe('page');
    expect(validateFrontmatter({ title: 'T' }, 'content/misc/hello.md').kind).toBe('page');
  });

  it('rejects path-traversal, uppercase, spaced, and malformed slugs', () => {
    const badSlugs = [
      '../evil',
      '../../etc/passwd',
      'nested/path',
      'Bad Slug',
      'UpperCase',
      '-leading',
      'trailing-',
      'double--hyphen',
      'special!char',
    ];
    for (const slug of badSlugs) {
      expect(() =>
        validateFrontmatter({ title: 'T', slug }, 'content/essays/test.md')
      ).toThrow(/Invalid slug/);
    }
  });

  it('accepts slug "index" and infers parent directory slug for nested index.md', () => {
    const rootIndex = validateFrontmatter({ title: 'Home' }, 'content/pages/index.md');
    expect(rootIndex.slug).toBe('index');

    const nestedIndex = validateFrontmatter({ title: 'Prayer Room' }, 'content/rooms/exhibition/index.md');
    expect(nestedIndex.slug).toBe('exhibition');
  });

  it('infers a valid kebab-case slug from filenames containing spaces around hyphens or double hyphens', () => {
    const fromSpacedHyphen = validateFrontmatter({ title: 'My Essay' }, 'content/essays/my - essay.md');
    expect(fromSpacedHyphen.slug).toBe('my-essay');

    const fromDoubleHyphen = validateFrontmatter({ title: 'My Essay' }, 'content/essays/my--essay.md');
    expect(fromDoubleHyphen.slug).toBe('my-essay');
  });

  it('rejects invalid layout and applies kind-based default layouts', () => {
    expect(() =>
      validateFrontmatter({ title: 'T', layout: 'sidebar' }, 'content/pages/a.md')
    ).toThrow(/Invalid frontmatter "layout"/);

    expect(validateFrontmatter({ title: 'T', kind: 'room' }, 'content/rooms/r.md').layout).toBe('canvas');
    expect(validateFrontmatter({ title: 'T', kind: 'essay' }, 'content/essays/e.md').layout).toBe('essay');
    expect(validateFrontmatter({ title: 'T', kind: 'post' }, 'content/posts/p.md').layout).toBe('post');
    expect(
      validateFrontmatter({ title: 'T', kind: 'release', project: 'didxa', version: 'v0.1.0' }, 'content/releases/r.md')
        .layout
    ).toBe('release');
    expect(validateFrontmatter({ title: 'T', kind: 'page' }, 'content/pages/p.md').layout).toBe('default');
  });

  it('requires both non-empty project and version for release documents', () => {
    expect(() =>
      validateFrontmatter({ title: 'Rel', kind: 'release', project: 'didxa' }, 'content/releases/r.md')
    ).toThrow(/project.*version/i);
    expect(() =>
      validateFrontmatter({ title: 'Rel', kind: 'release', version: 'v1.0.0' }, 'content/releases/r.md')
    ).toThrow(/project.*version/i);
    expect(() =>
      validateFrontmatter({ title: 'Rel', kind: 'release', project: '   ', version: 'v1.0.0' }, 'content/releases/r.md')
    ).toThrow(/project.*version/i);

    const valid = validateFrontmatter(
      { title: 'Rel', kind: 'release', project: ' didxa ', version: ' v1.0.0 ' },
      'content/releases/r.md'
    );
    expect(valid.project).toBe('didxa');
    expect(valid.version).toBe('v1.0.0');
  });

  it('normalizes YAML Date objects and trimmed date strings identically for publishedAt and updatedAt', async () => {
    const withYamlDates = `---
title: YAML Dates
kind: post
slug: yaml-dates
publishedAt: 2026-12-28
updatedAt: 2026-12-29
---
Body.
`;
    const withStringDates = `---
title: String Dates
kind: post
slug: string-dates
publishedAt: " 2026-12-28 "
updatedAt: "2026-12-29"
---
Body.
`;

    const parsedDate = await renderMarkdownFile(withYamlDates, 'content/posts/yaml-dates.md');
    const parsedStr = await renderMarkdownFile(withStringDates, 'content/posts/string-dates.md');

    expect(parsedDate.frontmatter.publishedAt).toBe('2026-12-28');
    expect(parsedDate.frontmatter.updatedAt).toBe('2026-12-29');
    expect(parsedStr.frontmatter.publishedAt).toBe('2026-12-28');
    expect(parsedStr.frontmatter.updatedAt).toBe('2026-12-29');
  });

  it('cleans tags and aliases arrays and ignores non-array values', () => {
    const fm = validateFrontmatter(
      {
        title: 'Tagged',
        tags: [' zapotec ', '', '   ', 2026, 'linguistics'],
        aliases: [' /old-url/ ', '', '/legacy/'],
      },
      'content/essays/tagged.md'
    );
    expect(fm.tags).toEqual(['zapotec', '2026', 'linguistics']);
    expect(fm.aliases).toEqual(['/old-url/', '/legacy/']);

    const nonArray = validateFrontmatter(
      { title: 'Plain', tags: 'not-an-array', aliases: '/single/' },
      'content/essays/plain.md'
    );
    expect(nonArray.tags).toBeUndefined();
    expect(nonArray.aliases).toBeUndefined();
  });

  it('computes readingTimeMinutes >= 1 even for an empty or whitespace-only body', async () => {
    const emptyBody = `---
title: Empty Body
kind: page
slug: empty-body
---
`;
    const parsed = await renderMarkdownFile(emptyBody, 'content/pages/empty-body.md');
    expect(parsed.wordCount).toBe(0);
    expect(parsed.plainText).toBe('');
    expect(parsed.readingTimeMinutes).toBeGreaterThanOrEqual(1);
    expect(parsed.readingTimeMinutes).toBe(1);
  });
});

describe('4. Markdown AST & plugin extensibility', () => {
  it('renders GFM tables, footnotes, task lists, and fenced code blocks with escaped code content', async () => {
    const md = `---
title: GFM Showcase
kind: essay
slug: gfm-showcase
---

| Language | Family |
| --- | --- |
| Zapotec | Oto-Manguean |

A claim with a footnote[^1].

- [x] Finished item
- [ ] Pending item

\`\`\`ts
const tag = "<script>alert(1)</script>";
\`\`\`

[^1]: Footnote body text.
`;

    const parsed = await renderMarkdownFile(md, 'content/essays/gfm-showcase.md');
    // Table
    expect(parsed.html).toContain('<table>');
    expect(parsed.html).toContain('<th>Language</th>');
    expect(parsed.html).toContain('<td>Zapotec</td>');
    // Footnote
    expect(parsed.html).toContain('data-footnotes');
    expect(parsed.html).toContain('Footnote body text.');
    // Task list
    expect(parsed.html).toContain('type="checkbox"');
    expect(parsed.html).toContain('checked');
    // Fenced code block & escaping inside code (rehype-stringify encodes `<` as `&#x3C;`)
    expect(parsed.html).toContain('<pre><code class="language-ts">');
    expect(parsed.html).toMatch(/(?:&lt;|&#x3C;)script(?:&gt;|>)alert\(1\)(?:&lt;|&#x3C;)\/script(?:&gt;|>)/);
    expect(parsed.html).not.toContain('<script>alert(1)</script>');
  });

  it('deduplicates 3+ identical headings (#sec, #sec-2, #sec-3) and scopes anchors to h2-h4', async () => {
    const md = `---
title: Duplicate Headings
kind: essay
slug: duplicate-headings
---

# Top Heading

## Sec

### Sec

#### Sec

##### Deep Heading

## **Bold** & \`Code\`
`;

    const parsed = await renderMarkdownFile(md, 'content/essays/duplicate-headings.md');
    expect(parsed.html).toContain('<h1>Top Heading</h1>');
    expect(parsed.html).toContain('<h2 id="sec">Sec</h2>');
    expect(parsed.html).toContain('<h3 id="sec-2">Sec</h3>');
    expect(parsed.html).toContain('<h4 id="sec-3">Sec</h4>');
    expect(parsed.html).toContain('<h5>Deep Heading</h5>');
    expect(parsed.html).toContain('<h2 id="bold-code"><strong>Bold</strong> &#x26; <code>Code</code></h2>');
  });

  it('supports custom remarkPlugins and rehypePlugins hooks via MarkdownRenderOptions', async () => {
    const remarkGlossMarker = () => (tree: any) => {
      const visit = (node: any) => {
        if (node?.type === 'text' && typeof node.value === 'string') {
          node.value = node.value.replace(/\{\{GLOSS\}\}/g, '[INTERLINEAR-GLOSS]');
        }
        if (Array.isArray(node?.children)) {
          for (const child of node.children) visit(child);
        }
      };
      visit(tree);
    };

    const rehypeTagParagraphs = () => (tree: any) => {
      const visit = (node: any) => {
        if (node?.type === 'element' && node.tagName === 'p') {
          node.properties = { ...(node.properties ?? {}), 'data-qa-rehype': 'applied' };
        }
        if (Array.isArray(node?.children)) {
          for (const child of node.children) visit(child);
        }
      };
      visit(tree);
    };

    const md = `---
title: Plugin Test
kind: essay
slug: plugin-test
---

Testing {{GLOSS}} extensibility.
`;

    const parsed = await renderMarkdownFile(md, 'content/essays/plugin-test.md', {
      remarkPlugins: [remarkGlossMarker],
      rehypePlugins: [rehypeTagParagraphs],
    });

    expect(parsed.html).toContain('<p data-qa-rehype="applied">Testing [INTERLINEAR-GLOSS] extensibility.</p>');
  });
});
