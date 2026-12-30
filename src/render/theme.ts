import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CompiledDocument, PortalConfig, TagArchive } from '../types.js';

/**
 * Optional per-portal layout override functions (ADR-005 Layer 2).
 * Portals may export any subset from `portals/<id>/theme/layouts.ts` (or `.js`/`.mjs`/`.tsx`).
 */
export interface PortalLayoutOverrides {
  renderDocumentPage?: (
    portal: PortalConfig,
    doc: CompiledDocument,
    hasPortalThemeCss: boolean,
    hasFontsCss?: boolean,
    context?: { prevDoc?: CompiledDocument; nextDoc?: CompiledDocument; hasFaviconSvg?: boolean }
  ) => string;
  renderListingPage?: (
    portal: PortalConfig,
    title: string,
    intro: string,
    canonicalPath: string,
    docs: CompiledDocument[],
    hasPortalThemeCss: boolean,
    hasFontsCss?: boolean
  ) => string;
  renderTagIndexPage?: (
    portal: PortalConfig,
    tags: TagArchive[],
    hasPortalThemeCss: boolean,
    hasFontsCss?: boolean
  ) => string;
  renderTagPage?: (
    portal: PortalConfig,
    tag: TagArchive,
    hasPortalThemeCss: boolean,
    hasFontsCss?: boolean
  ) => string;
}

const LAYOUT_OVERRIDE_CANDIDATES = [
  'layouts.ts',
  'layouts.tsx',
  'layouts.js',
  'layouts.mjs',
];

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Dynamically loads optional portal layout overrides from `portals/<id>/theme/layouts.{ts,tsx,js,mjs}`.
 * Returns `null` when no override module is present.
 */
export async function loadPortalLayoutOverrides(
  portalDir: string
): Promise<PortalLayoutOverrides | null> {
  const themeDir = path.join(portalDir, 'theme');

  let matchedPath: string | null = null;
  for (const filename of LAYOUT_OVERRIDE_CANDIDATES) {
    const candidate = path.join(themeDir, filename);
    if (await fileExists(candidate)) {
      matchedPath = candidate;
      break;
    }
  }

  if (!matchedPath) {
    return null;
  }

  const stat = await fs.stat(matchedPath);
  const importUrl = `${pathToFileURL(matchedPath).href}?mtime=${Math.trunc(stat.mtimeMs)}`;
  const mod = (await import(importUrl)) as Record<string, unknown>;
  const defaultExport =
    mod.default && typeof mod.default === 'object'
      ? (mod.default as Record<string, unknown>)
      : null;

  const pickFn = <K extends keyof PortalLayoutOverrides>(
    key: K
  ): PortalLayoutOverrides[K] | undefined => {
    if (typeof mod[key] === 'function') return mod[key] as PortalLayoutOverrides[K];
    if (defaultExport && typeof defaultExport[key] === 'function') {
      return defaultExport[key] as PortalLayoutOverrides[K];
    }
    return undefined;
  };

  const renderDocumentPage = pickFn('renderDocumentPage');
  const renderListingPage = pickFn('renderListingPage');
  const renderTagIndexPage = pickFn('renderTagIndexPage');
  const renderTagPage = pickFn('renderTagPage');

  if (!renderDocumentPage && !renderListingPage && !renderTagIndexPage && !renderTagPage) {
    return null;
  }

  return {
    ...(renderDocumentPage ? { renderDocumentPage } : {}),
    ...(renderListingPage ? { renderListingPage } : {}),
    ...(renderTagIndexPage ? { renderTagIndexPage } : {}),
    ...(renderTagPage ? { renderTagPage } : {}),
  };
}

const WEIGHT_MAP: Record<string, number> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
};

interface ParsedFontFace {
  family: string;
  weight: number;
  style: 'normal' | 'italic' | 'oblique';
  filename: string;
}

function formatFontFamily(rawFamily: string): string {
  return rawFamily
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseWeightAndStyle(
  token: string
): { weight: number; style: 'normal' | 'italic' | 'oblique' } | null {
  const lower = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!lower) return null;

  let style: 'normal' | 'italic' | 'oblique' = 'normal';
  let weightPart = lower;

  if (weightPart.endsWith('italic')) {
    style = 'italic';
    weightPart = weightPart.slice(0, -'italic'.length);
  } else if (weightPart.endsWith('oblique')) {
    style = 'oblique';
    weightPart = weightPart.slice(0, -'oblique'.length);
  }

  if (!weightPart) {
    return { weight: 400, style };
  }

  if (weightPart in WEIGHT_MAP) {
    return { weight: WEIGHT_MAP[weightPart], style };
  }

  if (/^[1-9]00$/.test(weightPart)) {
    return { weight: Number(weightPart), style };
  }

  return null;
}

function parseFontFilename(filename: string): ParsedFontFace {
  const stem = filename.replace(/\.woff2$/i, '');
  const lastDash = stem.lastIndexOf('-');

  if (lastDash > 0) {
    const familyPart = stem.slice(0, lastDash);
    const variantPart = stem.slice(lastDash + 1);
    const parsed = parseWeightAndStyle(variantPart);
    if (parsed) {
      return {
        family: formatFontFamily(familyPart),
        weight: parsed.weight,
        style: parsed.style,
        filename,
      };
    }
  }

  return {
    family: formatFontFamily(stem),
    weight: 400,
    style: 'normal',
    filename,
  };
}

/**
 * Scans a portal's `theme/fonts/` directory for `.woff2` files and generates
 * self-hosted `@font-face` rules pointing to `/assets/fonts/<filename>` (ADR-005).
 * Returns an empty string if the directory is missing or contains no `.woff2` files.
 */
export async function generateFontsCss(fontsDir: string): Promise<string> {
  if (!(await fileExists(fontsDir))) {
    return '';
  }

  const entries = await fs.readdir(fontsDir, { withFileTypes: true });
  const woff2Files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.woff2'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  if (woff2Files.length === 0) {
    return '';
  }

  const rules = woff2Files.map((filename) => {
    const { family, weight, style } = parseFontFilename(filename);
    const safeFamily = family
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/[\r\n]+/g, ' ');
    const encodedFilename = encodeURIComponent(filename).replace(
      /[!'()*]/g,
      (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
    );
    return [
      '@font-face {',
      `  font-family: '${safeFamily}';`,
      `  src: url('./fonts/${encodedFilename}') format('woff2');`,
      `  font-weight: ${weight};`,
      `  font-style: ${style};`,
      '  font-display: swap;',
      '}',
    ].join('\n');
  });

  return `${rules.join('\n\n')}\n`;
}

/**
 * Resolves a portal's `colorScheme` setting into the `<meta name="color-scheme">` content value.
 */
export function resolveColorSchemeMeta(
  colorScheme?: 'auto' | 'light' | 'dark'
): string {
  if (colorScheme === 'light') return 'light';
  if (colorScheme === 'dark') return 'dark';
  return 'light dark';
}
