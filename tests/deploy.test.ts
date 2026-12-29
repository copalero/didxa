import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createCloudflarePagesTarget,
  loadPortalConfig,
  resolveDeployTarget,
  resolvePagesProjectName,
  type PortalConfig,
} from '../src/index.js';

const samplePortal: PortalConfig = {
  id: 'sister-shroomy',
  title: 'Sister Shroomy',
  tagline: 'Sanctuary',
  description: 'Nonprofit portal',
  baseUrl: 'https://sister-shroomy.pages.dev',
  deploy: {
    target: 'cloudflare-pages',
    cloudflarePagesProject: 'sister-shroomy',
  },
};

describe('ADR-006: didxa deploy adapter (Cloudflare Pages)', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'didxa-deploy-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('resolves project name with precedence: explicit > portal.yaml > env > default', () => {
    expect(resolvePagesProjectName(samplePortal, 'custom-proj', {})).toBe('custom-proj');
    expect(resolvePagesProjectName(samplePortal, undefined, {})).toBe('sister-shroomy');

    const noDeployPortal: PortalConfig = { ...samplePortal, deploy: undefined };
    expect(
      resolvePagesProjectName(noDeployPortal, undefined, {
        CLOUDFLARE_PAGES_PROJECT_SISTER_SHROOMY: 'env-shroomy',
      })
    ).toBe('env-shroomy');
    expect(resolvePagesProjectName(noDeployPortal, undefined, {})).toBe('didxa-sister-shroomy');
  });

  it('rejects invalid Cloudflare Pages project names', () => {
    expect(() => resolvePagesProjectName(samplePortal, 'Bad_Name!', {})).toThrow(
      /Invalid Cloudflare Pages project name/
    );
  });

  it('supports dry-run without requiring Cloudflare credentials', async () => {
    const target = createCloudflarePagesTarget();
    const res = await target.deploy({
      portal: samplePortal,
      outDir: tmpDir,
      branch: 'preview-pr-12',
      dryRun: true,
      env: {},
    });
    expect(res.dryRun).toBe(true);
    expect(res.projectName).toBe('sister-shroomy');
    expect(res.branch).toBe('preview-pr-12');
    expect(res.command).toEqual([
      'npx',
      '--yes',
      'wrangler',
      'pages',
      'deploy',
      path.resolve(tmpDir),
      '--project-name',
      'sister-shroomy',
      '--branch',
      'preview-pr-12',
    ]);
  });

  it('fails cleanly when credentials or output directory are missing', async () => {
    const target = createCloudflarePagesTarget();
    await expect(
      target.deploy({ portal: samplePortal, outDir: path.join(tmpDir, 'missing'), dryRun: true })
    ).rejects.toThrow(/does not exist/);

    await expect(
      target.deploy({ portal: samplePortal, outDir: tmpDir, dryRun: false, env: {} })
    ).rejects.toThrow(/Missing Cloudflare credentials/);
  });

  it('executes Wrangler via safe argv array and parses deployed pages.dev URL', async () => {
    const calls: Array<{ file: string; args: string[] }> = [];
    const target = resolveDeployTarget('cloudflare-pages', async (file, args) => {
      calls.push({ file, args });
      return {
        stdout: '✨ Deployment complete! Take a peek over at https://abc123.sister-shroomy.pages.dev\n',
        stderr: '',
      };
    });

    const res = await target.deploy({
      portal: samplePortal,
      outDir: tmpDir,
      dryRun: false,
      env: {
        CLOUDFLARE_API_TOKEN: 'test-token',
        CLOUDFLARE_ACCOUNT_ID: 'test-account',
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].file).toBe('npx');
    expect(calls[0].args).toContain('wrangler');
    expect(res.dryRun).toBe(false);
    expect(res.url).toBe('https://abc123.sister-shroomy.pages.dev');
  });

  it('parses deploy block from portal.yaml', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'portal.yaml'),
      `id: personal\ntitle: Personal\nbaseUrl: https://didxa-personal.pages.dev\ndeploy:\n  target: cloudflare-pages\n  cloudflarePagesProject: didxa-personal\n`,
      'utf8'
    );
    const loaded = await loadPortalConfig(tmpDir);
    expect(loaded.deploy).toEqual({
      target: 'cloudflare-pages',
      cloudflarePagesProject: 'didxa-personal',
    });
  });

  it('scopes Wrangler execution cwd to portalDir for per-portal functions isolation', async () => {
    const calls: Array<{ cwd?: string }> = [];
    const target = resolveDeployTarget('cloudflare-pages', async (_file, _args, options) => {
      calls.push({ cwd: options.cwd });
      return { stdout: 'https://demo.sister-shroomy.pages.dev', stderr: '' };
    });

    const portalDir = path.join(tmpDir, 'portals/sister-shroomy');
    const res = await target.deploy({
      portal: samplePortal,
      portalDir,
      outDir: tmpDir,
      dryRun: false,
      env: {
        CLOUDFLARE_API_TOKEN: 'test-token',
        CLOUDFLARE_ACCOUNT_ID: 'test-account',
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].cwd).toBe(path.resolve(portalDir));
    expect(res.cwd).toBe(path.resolve(portalDir));
  });
});
