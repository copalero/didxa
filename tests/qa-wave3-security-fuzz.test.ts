import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateFrontmatter } from '../src/markdown/pipeline.js';
import {
  checkInternalLinks,
  formatCloudflareRedirects,
  loadRedirects,
  resolveCanonicalUrl,
  urlPathToOutputFile,
} from '../src/router/urls.js';
import { generateAtomFeed, generateSitemap } from '../src/feeds/generators.js';
import { buildPortal } from '../src/builder/build.js';
import type { CompiledDocument, PortalConfig } from '../src/types.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix = 'didxa-sec-fuzz-'): Promise<string> {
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
    id: 'sec-test',
    title: 'Security Test Portal',
    tagline: 'Hardening tests',
    description: 'Security fuzz suite portal',
    baseUrl: 'https://sec.example.test',
    language: 'en',
    ...overrides,
  };
}

// ============================================================================
// 1. Release `project` & `version` path traversal
// ============================================================================
describe('1. Release project & version path traversal', () => {
  const maliciousProjects = [
    '../../evil',
    '../../../tmp/escape',
    'foo/bar',
    '..',
    '.',
    'foo\\bar',
    'proj\x00null',
    'proj with spaces',
  ];

  const maliciousVersions = [
    '../pwned',
    '../../outside',
    '1.0/../../escape',
    'v1/sub',
    '..',
    '.',
    'v1\\win',
    'v1\x00null',
  ];

  for (const project of maliciousProjects) {
    it(`validateFrontmatter rejects malicious release project: ${JSON.stringify(project)}`, () => {
      expect(() =>
        validateFrontmatter(
          {
            title: 'Malicious Release',
            kind: 'release',
            project,
            version: 'v1.0.0',
          },
          '/portal/content/releases/evil.md'
        )
      ).toThrow();
    });
  }

  for (const version of maliciousVersions) {
    it(`validateFrontmatter rejects malicious release version: ${JSON.stringify(version)}`, () => {
      expect(() =>
        validateFrontmatter(
          {
            title: 'Malicious Release',
            kind: 'release',
            project: 'didxa',
            version,
          },
          '/portal/content/releases/evil.md'
        )
      ).toThrow();
    });
  }

  it('urlPathToOutputFile refuses to escape outDir via traversal segments', () => {
    const outDir = '/tmp/didxa-sandbox/out';
    const canonical = resolveCanonicalUrl({
      title: 'Traversal Release',
      kind: 'release',
      slug: 'evil',
      project: '../../evil',
      version: '../pwned',
    });

    expect(() => {
      const resolved = urlPathToOutputFile(outDir, canonical);
      const rel = path.relative(outDir, resolved);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Escaped outDir: ${resolved}`);
      }
    }).toThrow();

    // Direct traversal into urlPathToOutputFile must also be rejected cleanly by the function itself
    expect(() => urlPathToOutputFile(outDir, '/releases/../../evil/v1/')).toThrow();
    expect(() => urlPathToOutputFile(outDir, '/../../outside/index.html')).toThrow();
  });

  it('buildPortal does NOT write files outside outDir when release has traversal project/version', async () => {
    const tmpRoot = await makeTempDir();
    const portalDir = path.join(tmpRoot, 'portal');
    const outDir = path.join(tmpRoot, 'nested', 'out');
    await fs.mkdir(path.join(portalDir, 'content', 'releases'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      'id: sec\ntitle: Sec\nbaseUrl: https://sec.example.test\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'content', 'releases', 'escape.md'),
      `---
title: Escape Attempt
kind: release
project: "../../escaped-release"
version: "v1"
---
Attempting to write outside outDir.
`,
      'utf8'
    );

    await expect(buildPortal(portalDir, outDir)).rejects.toThrow();

    // Confirm no file was written outside outDir
    const escapedPath = path.join(tmpRoot, 'nested', 'escaped-release', 'v1', 'index.html');
    const escapedExists = await fs
      .access(escapedPath)
      .then(() => true)
      .catch(() => false);
    expect(escapedExists).toBe(false);
  });
});

// ============================================================================
// 2. Island path traversal
// ============================================================================
describe('2. Island path traversal', () => {
  it('buildPortal rejects relative parent traversal island: "../../package.json"', async () => {
    const tmpRoot = await makeTempDir();
    const portalDir = path.join(tmpRoot, 'a', 'b', 'portal');
    const outDir = path.join(tmpRoot, 'out');
    await fs.mkdir(path.join(portalDir, 'content', 'rooms'), { recursive: true });

    // Place a target package.json two levels above portalDir (at tmpRoot/a/package.json)
    await fs.writeFile(
      path.join(tmpRoot, 'a', 'package.json'),
      JSON.stringify({ name: 'SECRET_OUTSIDE_PKG', private: true, secret: 'TOP_SECRET_TOKEN' }),
      'utf8'
    );

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      'id: sec\ntitle: Sec\nbaseUrl: https://sec.example.test\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'content', 'rooms', 'pwn.md'),
      `---
title: Pwn Room
kind: room
slug: pwn-room
island: "../../package.json"
---
Trying to bundle ../../package.json as an island.
`,
      'utf8'
    );

    let threw = false;
    let issues: Array<{ level: string; code: string; message: string }> = [];
    try {
      const result = await buildPortal(portalDir, outDir);
      issues = result.issues;
    } catch {
      threw = true;
    }

    const bundledPath = path.join(outDir, 'assets', 'islands', 'pwn-room', 'index.js');
    const bundledExists = await fs
      .access(bundledPath)
      .then(() => true)
      .catch(() => false);

    // Must NOT bundle an external file outside portalDir
    expect(bundledExists).toBe(false);
    // Must either throw or record an explicit error issue
    expect(threw || issues.some((i) => i.level === 'error')).toBe(true);
  });

  it('buildPortal rejects absolute island path "/etc/passwd" before Vite bundling', async () => {
    const tmpRoot = await makeTempDir();
    const portalDir = path.join(tmpRoot, 'portal');
    const outDir = path.join(tmpRoot, 'out');
    await fs.mkdir(path.join(portalDir, 'content', 'rooms'), { recursive: true });

    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      'id: sec\ntitle: Sec\nbaseUrl: https://sec.example.test\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'content', 'rooms', 'etc-passwd.md'),
      `---
title: Passwd Room
kind: room
slug: passwd-room
island: "/etc/passwd"
---
Trying to reference /etc/passwd.
`,
      'utf8'
    );

    let caughtError: Error | undefined;
    let issues: Array<{ level: string; code: string; message: string }> = [];
    try {
      const result = await buildPortal(portalDir, outDir);
      issues = result.issues;
    } catch (err) {
      caughtError = err as Error;
    }

    // Should be rejected cleanly by Didxa's own path validation (NOT a Rollup/Vite JS parse error on /etc/passwd)
    if (caughtError) {
      expect(caughtError.message).toMatch(/island|traversal|outside|portal|relative|invalid/i);
      expect(caughtError.message).not.toMatch(/Expression expected|Unexpected token|Rollup/i);
    } else {
      expect(issues.some((i) => i.level === 'error' && /ISLAND|TRAVERSAL|PATH/i.test(i.code))).toBe(true);
    }
  });

  it('buildPortal rejects absolute path to an external JS file outside portalDir', async () => {
    const tmpRoot = await makeTempDir();
    const portalDir = path.join(tmpRoot, 'portal');
    const outDir = path.join(tmpRoot, 'out');
    const externalJs = path.join(tmpRoot, 'external-secret.js');
    await fs.mkdir(path.join(portalDir, 'content', 'rooms'), { recursive: true });

    await fs.writeFile(externalJs, 'export const leaked = "EXFILTRATED_SECRET";\n', 'utf8');
    await fs.writeFile(
      path.join(portalDir, 'portal.yaml'),
      'id: sec\ntitle: Sec\nbaseUrl: https://sec.example.test\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(portalDir, 'content', 'rooms', 'abs-js.md'),
      `---
title: Abs JS Room
kind: room
slug: abs-js-room
island: "${externalJs.replace(/\\/g, '/')}"
---
Trying to bundle an absolute path outside portalDir.
`,
      'utf8'
    );

    let threw = false;
    let issues: Array<{ level: string; code: string; message: string }> = [];
    try {
      const result = await buildPortal(portalDir, outDir);
      issues = result.issues;
    } catch {
      threw = true;
    }

    const bundledPath = path.join(outDir, 'assets', 'islands', 'abs-js-room', 'index.js');
    const bundledExists = await fs
      .access(bundledPath)
      .then(() => true)
      .catch(() => false);

    expect(bundledExists).toBe(false);
    expect(threw || issues.some((i) => i.level === 'error')).toBe(true);
  });
});

// ============================================================================
// 3. Cloudflare `_redirects` newline / CRLF / whitespace injection
// ============================================================================
describe('3. Cloudflare _redirects newline/CRLF/whitespace injection', () => {
  it('loadRedirects rejects newline, CRLF, and whitespace injection in redirects.yaml', async () => {
    const tmpRoot = await makeTempDir();

    const cases = [
      {
        name: 'LF injection in from',
        yaml: `- from: "/old/\\n/evil/ /pwn/ 200"\n  to: "/ok/"\n`,
      },
      {
        name: 'LF injection in to',
        yaml: `- from: "/old/"\n  to: "/ok/ 200\\n/hacked/ /x/ 301"\n`,
      },
      {
        name: 'CRLF injection in external to',
        yaml: `- from: "/old/"\n  to: "https://example.com\\r\\n/evil/ https://evil.test 302"\n`,
      },
      {
        name: 'space injection in from',
        yaml: `- from: "/old/ /injected/ 200"\n  to: "/ok/"\n`,
      },
      {
        name: 'tab injection in to',
        yaml: `- from: "/old/"\n  to: "/ok/\\t200"\n`,
      },
    ];

    for (const tc of cases) {
      const file = path.join(tmpRoot, `${tc.name.replace(/\s+/g, '-')}.yaml`);
      await fs.writeFile(file, tc.yaml, 'utf8');
      await expect(loadRedirects(file), `Expected loadRedirects to reject: ${tc.name}`).rejects.toThrow();
    }
  });

  it('formatCloudflareRedirects cannot inject extra lines or tokens via LF/CRLF/spaces', () => {
    const payloads = [
      [{ from: '/old/\n/evil/ /pwn/ 200', to: '/ok/', status: 301 }],
      [{ from: '/old/', to: '/ok/ 200\n/hacked/ /x/ 301', status: 301 }],
      [{ from: '/old/', to: 'https://example.com\r\n/hacked/ https://evil.test 302', status: 301 }],
      [{ from: '/old/ /injected/ 200', to: '/ok/', status: 301 }],
      [{ from: '/old/\r/evil/', to: '/ok/', status: 301 }],
    ];

    for (const rules of payloads) {
      let threw = false;
      let formatted = '';
      try {
        formatted = formatCloudflareRedirects(rules);
      } catch {
        threw = true;
      }

      if (!threw) {
        // If it chooses to sanitize instead of throwing, it MUST still guarantee:
        // 1) No CR/control chars
        expect(formatted).not.toMatch(/[\r\x00-\x08\x0B\x0C\x0E-\x1F]/);
        // 2) Exactly rules.length non-empty lines (no injected extra rule lines)
        const lines = formatted.split('\n').filter((l) => l.length > 0);
        expect(lines).toHaveLength(rules.length);
        // 3) Each line has exactly 3 whitespace-separated tokens: <from> <to> <status>
        for (const line of lines) {
          expect(line.trim().split(/\s+/)).toHaveLength(3);
        }
      }
    }
  });

  it('validateFrontmatter rejects frontmatter aliases containing newlines, CR, or spaces', () => {
    const badAliases = [
      '/old/\n/evil/ /pwn/ 200',
      '/old/\r\n/evil/ /pwn/ 200',
      '/old/ /pwn/ 200',
      '/old/\t/pwn/',
    ];

    for (const alias of badAliases) {
      expect(
        () =>
          validateFrontmatter(
            {
              title: 'Alias Injection',
              kind: 'post',
              slug: 'alias-test',
              aliases: [alias],
            },
            '/portal/content/posts/alias-test.md'
          ),
        `Expected validateFrontmatter to reject alias: ${JSON.stringify(alias)}`
      ).toThrow();
    }
  });
});

// ============================================================================
// 4. XML 1.0 illegal control characters & CDATA/comment sequences in Atom & Sitemap
// ============================================================================
describe('4. XML 1.0 illegal control chars & CDATA/comment escaping in Atom & Sitemap', () => {
  // XML 1.0 §2.2 forbids C0 controls except TAB (0x09), LF (0x0A), CR (0x0D)
  const ILLEGAL_XML10_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F]/;

  it('generateAtomFeed strips illegal XML 1.0 control chars and escapes <, >, &, ]]>, <!--', () => {
    const portal = makePortal({
      title: 'Portal \x00\x07\x08\x0B\x0C\x1F ]]> <!-- <script>&"',
      tagline: 'Tagline \x00\x07\x1F ]]> <!-- & <>',
    });

    const docs: CompiledDocument[] = [
      {
        portalId: portal.id,
        sourcePath: '/portal/content/posts/fuzz.md',
        frontmatter: {
          title: 'Title \x00\x07\x08\x0B\x0C\x1F ]]> <!-- <evil>&',
          kind: 'post',
          slug: 'fuzz',
          summary: 'Summary \x00\x07\x08\x0B\x0C\x1F ]]> <!-- <tag>&amp;',
          publishedAt: '2026-01-15',
        },
        url: '/posts/fuzz/',
        html: '<p>body</p>',
        plainText: 'Plain \x00\x07\x08\x0B\x0C\x1F ]]> <!--',
        wordCount: 5,
        readingTimeMinutes: 1,
      },
    ];

    const xml = generateAtomFeed(portal, docs);

    // Must contain ZERO illegal XML 1.0 control characters
    expect(xml).not.toMatch(ILLEGAL_XML10_CHARS);

    // Must escape XML metacharacters, CDATA close sequence, and comment open sequence
    expect(xml).not.toContain(']]>');
    expect(xml).not.toContain('<!--');
    expect(xml).not.toContain('<script>');
    expect(xml).not.toContain('<evil>');
    expect(xml).toContain(']]&gt;');
    expect(xml).toContain('&lt;!--');
  });

  it('generateSitemap strips illegal XML 1.0 control chars and escapes <, >, &, ]]>, <!--', () => {
    const portal = makePortal({
      baseUrl: 'https://sec.example.test',
    });

    const urls = [
      '/posts/normal/',
      '/posts/ctrl-\x00\x07\x08\x0B\x0C\x1F/',
      '/posts/cdata-]]>--<!--&<tag>/',
    ];

    const xml = generateSitemap(portal, urls);

    expect(xml).not.toMatch(ILLEGAL_XML10_CHARS);
    expect(xml).not.toContain(']]>');
    expect(xml).not.toContain('<!--');
    expect(xml).not.toContain('<tag>');
    expect(xml).toContain(']]&gt;');
    expect(xml).toContain('&lt;!--');
  });
});

// ============================================================================
// 5. Pathological HTML & Link Checker Fuzzing
// ============================================================================
describe('5. Pathological HTML & Link Checker Fuzzing', () => {
  const validPaths = new Set<string>(['/', '/posts/hello/', '/assets/base.css']);

  it('flags javascript:alert(1) and vbscript:msgbox(1) schemes in href', () => {
    const issues = checkInternalLinks(
      [
        {
          url: '/posts/hello/',
          html: '<a href="javascript:alert(1)">js</a><a href="vbscript:msgbox(1)">vbs</a>',
        },
      ],
      validPaths,
      []
    );

    expect(issues.length).toBeGreaterThanOrEqual(2);
    expect(issues.some((i) => i.message.includes('javascript:alert(1)'))).toBe(true);
    expect(issues.some((i) => i.message.includes('vbscript:msgbox(1)'))).toBe(true);
  });

  it('flags dangerous data:text/html URIs in href instead of silently ignoring them', () => {
    const issues = checkInternalLinks(
      [
        {
          url: '/posts/hello/',
          html: '<a href="data:text/html,<script>alert(1)</script>">xss</a>',
        },
      ],
      validPaths,
      []
    );

    expect(issues.length).toBeGreaterThanOrEqual(1);
  });

  it('handles malformed/unclosed quotes without hanging and still catches subsequent broken links', () => {
    const bigPrefix = '<a href="/unclosed-' + 'a'.repeat(5000) + '>broken</a>';
    const html = `${bigPrefix}<a href="/missing-after-unclosed/">next</a>`;

    const start = Date.now();
    const issues = checkInternalLinks([{ url: '/posts/hello/', html }], validPaths, []);
    const elapsedMs = Date.now() - start;

    // Must not suffer catastrophic backtracking
    expect(elapsedMs).toBeLessThan(1000);
    // Should still detect the broken link after the malformed tag
    expect(issues.some((i) => i.message.includes('/missing-after-unclosed/'))).toBe(true);
  });

  it('catches broken internal links using single-quoted attributes', () => {
    const issues = checkInternalLinks(
      [
        {
          url: '/posts/hello/',
          html: `<a href='/missing-single-quoted/'>broken</a>`,
        },
      ],
      validPaths,
      []
    );

    expect(issues.some((i) => i.message.includes('/missing-single-quoted/'))).toBe(true);
  });

  it('flags deeply nested relative path traversal in href (../../../../etc/passwd)', () => {
    const issues = checkInternalLinks(
      [
        {
          url: '/posts/deep/nested/page/',
          html: '<a href="../../../../etc/passwd">passwd</a><a href="/posts/../../../../../../etc/shadow">shadow</a>',
        },
      ],
      validPaths,
      []
    );

    expect(issues).toHaveLength(2);
    expect(issues.every((i) => i.code === 'BROKEN_INTERNAL_LINK')).toBe(true);
  });
});
