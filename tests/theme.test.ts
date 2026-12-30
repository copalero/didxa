import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  generateFontsCss,
  loadPortalLayoutOverrides,
  resolveColorSchemeMeta,
} from '../src/render/theme.js';
import { renderDocumentPage, renderListingPage } from '../src/render/layouts.js';
import type { CompiledDocument, PortalConfig } from '../src/types.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const STUDIO_DIR = path.join(REPO_ROOT, 'examples/content/portals/studio');
const PERSONAL_DIR = path.join(REPO_ROOT, 'examples/content/portals/personal');

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function makePortal(overrides: Partial<PortalConfig> = {}): PortalConfig {
  return {
    id: 'studio',
    title: 'Studio Atelier',
    tagline: 'A quiet sanctuary for reflection, community care, and contemplative spaces.',
    description: 'Studio Atelier — nonprofit contemplative portal and immersive prayer rooms.',
    baseUrl: 'https://studio.example.org',
    language: 'en',
    colorScheme: 'dark',
    ...overrides,
  };
}

function makeDoc(overrides: Partial<CompiledDocument> = {}): CompiledDocument {
  return {
    portalId: 'studio',
    sourcePath: '/tmp/note.md',
    frontmatter: {
      title: 'Evening Stillness',
      kind: 'post',
      slug: 'evening-stillness',
      summary: 'A quiet reflection for dusk.',
      publishedAt: '2026-12-28',
      ...overrides.frontmatter,
    },
    url: '/posts/evening-stillness/',
    html: '<p>Breathe in slowly.</p>',
    plainText: 'Breathe in slowly.',
    wordCount: 3,
    readingTimeMinutes: 1,
    ...overrides,
  };
}

describe('generateFontsCss', () => {
  it('generates @font-face rules for Regular, Bold, Italic, BoldItalic, and simple .woff2 files', async () => {
    const fontsDir = await makeTempDir('didxa-fonts-');
    await Promise.all([
      fs.writeFile(path.join(fontsDir, 'CormorantGaramond-Regular.woff2'), ''),
      fs.writeFile(path.join(fontsDir, 'CormorantGaramond-Bold.woff2'), ''),
      fs.writeFile(path.join(fontsDir, 'CormorantGaramond-Italic.woff2'), ''),
      fs.writeFile(path.join(fontsDir, 'CormorantGaramond-BoldItalic.woff2'), ''),
      fs.writeFile(path.join(fontsDir, 'MyFont.woff2'), ''),
      fs.writeFile(path.join(fontsDir, 'notes.txt'), 'ignored'),
    ]);

    const css = await generateFontsCss(fontsDir);

    expect(css).not.toContain('notes.txt');

    // Regular
    expect(css).toContain(
      [
        '@font-face {',
        "  font-family: 'Cormorant Garamond';",
        "  src: url('./fonts/CormorantGaramond-Regular.woff2') format('woff2');",
        '  font-weight: 400;',
        '  font-style: normal;',
        '  font-display: swap;',
        '}',
      ].join('\n')
    );

    // Bold
    expect(css).toContain(
      [
        '@font-face {',
        "  font-family: 'Cormorant Garamond';",
        "  src: url('./fonts/CormorantGaramond-Bold.woff2') format('woff2');",
        '  font-weight: 700;',
        '  font-style: normal;',
        '  font-display: swap;',
        '}',
      ].join('\n')
    );

    // Italic
    expect(css).toContain(
      [
        '@font-face {',
        "  font-family: 'Cormorant Garamond';",
        "  src: url('./fonts/CormorantGaramond-Italic.woff2') format('woff2');",
        '  font-weight: 400;',
        '  font-style: italic;',
        '  font-display: swap;',
        '}',
      ].join('\n')
    );

    // BoldItalic
    expect(css).toContain(
      [
        '@font-face {',
        "  font-family: 'Cormorant Garamond';",
        "  src: url('./fonts/CormorantGaramond-BoldItalic.woff2') format('woff2');",
        '  font-weight: 700;',
        '  font-style: italic;',
        '  font-display: swap;',
        '}',
      ].join('\n')
    );

    // Simple filename without variant suffix
    expect(css).toContain(
      [
        '@font-face {',
        "  font-family: 'My Font';",
        "  src: url('./fonts/MyFont.woff2') format('woff2');",
        '  font-weight: 400;',
        '  font-style: normal;',
        '  font-display: swap;',
        '}',
      ].join('\n')
    );
  });

  it('returns an empty string for an empty or missing directory', async () => {
    const emptyDir = await makeTempDir('didxa-fonts-empty-');
    expect(await generateFontsCss(emptyDir)).toBe('');
    expect(await generateFontsCss(path.join(emptyDir, 'nonexistent'))).toBe('');
  });
});

describe('color-scheme metadata and fonts.css ordering', () => {
  it('resolves colorScheme values to <meta name="color-scheme"> content', () => {
    expect(resolveColorSchemeMeta(undefined)).toBe('light dark');
    expect(resolveColorSchemeMeta('auto')).toBe('light dark');
    expect(resolveColorSchemeMeta('light')).toBe('light');
    expect(resolveColorSchemeMeta('dark')).toBe('dark');
  });

  it('renders data-color-scheme and <meta name="color-scheme"> in renderDocumentPage', () => {
    const darkHtml = renderDocumentPage(makePortal({ colorScheme: 'dark' }), makeDoc(), true);
    expect(darkHtml).toContain('<html lang="en" data-color-scheme="dark">');
    expect(darkHtml).toContain('<meta name="color-scheme" content="dark">');

    const autoHtml = renderDocumentPage(
      makePortal({ colorScheme: undefined }),
      makeDoc(),
      true
    );
    expect(autoHtml).toContain('<html lang="en" data-color-scheme="auto">');
    expect(autoHtml).toContain('<meta name="color-scheme" content="light dark">');
  });

  it('emits /assets/fonts.css before /assets/theme.css when hasFontsCss is true', () => {
    const withFonts = renderDocumentPage(makePortal(), makeDoc(), true, true);
    const fontsIdx = withFonts.indexOf('<link rel="stylesheet" href="/assets/fonts.css">');
    const themeIdx = withFonts.indexOf('<link rel="stylesheet" href="/assets/theme.css">');
    expect(fontsIdx).toBeGreaterThan(-1);
    expect(themeIdx).toBeGreaterThan(fontsIdx);

    const withoutFonts = renderDocumentPage(makePortal(), makeDoc(), true, false);
    expect(withoutFonts).not.toContain('/assets/fonts.css');
  });

  it('renders the top-right day/night toggle on standard pages and omits it on canvas pages', () => {
    const html = renderDocumentPage(makePortal({ colorScheme: 'auto' }), makeDoc(), true);
    expect(html).toContain('id="dx-theme-toggle"');
    expect(html).toContain('class="dx-theme-toggle"');
    expect(html).toContain('data-default-scheme="auto"');
    expect(html).toContain('<script data-dx-theme="init">');
    expect(html).toContain('<script data-dx-theme="toggle">');

    const darkHtml = renderDocumentPage(makePortal({ colorScheme: 'dark' }), makeDoc(), true);
    expect(darkHtml).toContain('data-default-scheme="dark"');

    const canvasDoc = makeDoc({
      frontmatter: {
        title: 'Immersive Canvas',
        kind: 'room',
        slug: 'immersive',
        layout: 'canvas',
      },
    });
    const canvasHtml = renderDocumentPage(makePortal(), canvasDoc, true);
    expect(canvasHtml).not.toContain('id="dx-theme-toggle"');
    expect(canvasHtml).not.toContain('data-dx-theme');
  });
});

describe('loadPortalLayoutOverrides', () => {
  it('returns null when a portal has no theme/layouts override module', async () => {
    const overrides = await loadPortalLayoutOverrides(PERSONAL_DIR);
    expect(overrides).toBeNull();
  });

  it('loads Studio Atelier layout overrides and renders bespoke markup while keeping layout: canvas chrome-free', async () => {
    const overrides = await loadPortalLayoutOverrides(STUDIO_DIR);
    expect(overrides).not.toBeNull();
    expect(typeof overrides?.renderDocumentPage).toBe('function');
    expect(typeof overrides?.renderListingPage).toBe('function');

    const portal = makePortal();
    const noteDoc = makeDoc();
    const prayerRoomDoc = makeDoc({
      url: '/rooms/exhibition/',
      frontmatter: {
        title: 'Sanctuary Prayer Room',
        kind: 'room',
        slug: 'exhibition',
        layout: 'canvas',
        summary: 'An immersive contemplative space.',
      },
      html: '<div class="prayer-stage">Quiet light</div>',
    });

    const listingHtml = renderListingPage(
      portal,
      'Studio Atelier',
      portal.tagline,
      '/',
      [prayerRoomDoc, noteDoc],
      true,
      true,
      overrides
    );
    expect(listingHtml).toContain('class="st-sidebar dx-no-print"');
    expect(listingHtml).toContain('data-portal-theme="studio"');
    expect(listingHtml).toContain('class="st-card-grid"');
    expect(listingHtml).toContain('Interactive Canvas');
    expect(listingHtml).toContain('<link rel="stylesheet" href="/assets/fonts.css">');

    const noteHtml = renderDocumentPage(portal, noteDoc, true, false, overrides);
    expect(noteHtml).toContain('class="st-sidebar dx-no-print"');
    expect(noteHtml).toContain('class="dx-prose st-article"');

    const canvasHtml = renderDocumentPage(portal, prayerRoomDoc, true, false, overrides);
    expect(canvasHtml).toContain('<body class="dx-canvas">');
    expect(canvasHtml).toContain('id="didxa-canvas-root"');
    expect(canvasHtml).toContain('data-portal="studio"');
    expect(canvasHtml).toContain('data-slug="exhibition"');
    expect(canvasHtml).not.toContain('st-sidebar');
    expect(canvasHtml).not.toContain('dx-header');
  });
});
