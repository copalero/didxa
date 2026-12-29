import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { PortalConfig } from '../types.js';

const execFileAsync = promisify(execFile);

const SAFE_PROJECT_NAME = /^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/;

export interface DeployContext {
  portal: PortalConfig;
  portalDir?: string;
  outDir: string;
  projectName?: string;
  branch?: string;
  dryRun?: boolean;
  env?: NodeJS.ProcessEnv;
}

export interface DeployResult {
  target: string;
  portalId: string;
  projectName: string;
  outDir: string;
  branch?: string;
  dryRun: boolean;
  command: string[];
  cwd?: string;
  url?: string;
  output?: string;
}

export interface DeployTarget {
  name: string;
  deploy(ctx: DeployContext): Promise<DeployResult>;
}

export type CommandRunner = (
  file: string,
  args: string[],
  options: { env: NodeJS.ProcessEnv; cwd?: string }
) => Promise<{ stdout: string; stderr: string }>;

/**
 * Resolve the Cloudflare Pages project name for a portal:
 * 1. Explicit `--project` flag
 * 2. `deploy.cloudflarePagesProject` in `portal.yaml`
 * 3. `CLOUDFLARE_PAGES_PROJECT_<PORTAL_ID>` env var (hyphens -> underscores, uppercased)
 * 4. Default `didxa-<portal-id>`
 */
export function resolvePagesProjectName(
  portal: PortalConfig,
  explicitProject?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const envKey = `CLOUDFLARE_PAGES_PROJECT_${portal.id.replace(/-/g, '_').toUpperCase()}`;
  const candidate = (
    explicitProject ??
    portal.deploy?.cloudflarePagesProject ??
    env[envKey] ??
    `didxa-${portal.id}`
  ).trim();

  if (!SAFE_PROJECT_NAME.test(candidate)) {
    throw new Error(
      `Invalid Cloudflare Pages project name "${candidate}" for portal "${portal.id}". Use lowercase letters, numbers, and hyphens (2–58 chars).`
    );
  }
  return candidate;
}

/**
 * Provider-agnostic Cloudflare Pages deploy adapter (ADR-006).
 * Invokes Wrangler (`npx --yes wrangler pages deploy`) with safe argv arrays (zero shell interpolation).
 */
export function createCloudflarePagesTarget(
  runner?: CommandRunner
): DeployTarget {
  const execRunner: CommandRunner =
    runner ??
    (async (file, args, options) => {
      const { stdout, stderr } = await execFileAsync(file, args, {
        env: options.env,
        cwd: options.cwd,
        maxBuffer: 8 * 1024 * 1024,
      });
      return { stdout, stderr };
    });

  return {
    name: 'cloudflare-pages',
    async deploy(ctx: DeployContext): Promise<DeployResult> {
      const env = ctx.env ?? process.env;
      const resolvedOut = path.resolve(ctx.outDir);
      const resolvedCwd = ctx.portalDir ? path.resolve(ctx.portalDir) : undefined;
      try {
        const stat = await fs.stat(resolvedOut);
        if (!stat.isDirectory()) {
          throw new Error(`Deploy output path is not a directory: ${resolvedOut}`);
        }
      } catch (err: any) {
        if (err?.code === 'ENOENT') {
          throw new Error(`Deploy output directory does not exist: ${resolvedOut}. Run \`didxa build\` first.`);
        }
        throw err;
      }

      const projectName = resolvePagesProjectName(ctx.portal, ctx.projectName, env);
      const args = [
        '--yes',
        'wrangler',
        'pages',
        'deploy',
        resolvedOut,
        '--project-name',
        projectName,
      ];
      if (ctx.branch && ctx.branch.trim()) {
        args.push('--branch', ctx.branch.trim());
      }

      const command = ['npx', ...args];
      if (ctx.dryRun) {
        return {
          target: 'cloudflare-pages',
          portalId: ctx.portal.id,
          projectName,
          outDir: resolvedOut,
          branch: ctx.branch?.trim() || undefined,
          dryRun: true,
          command,
          cwd: resolvedCwd,
        };
      }

      if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
        throw new Error(
          'Missing Cloudflare credentials: set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (or pass --dry-run to preview).'
        );
      }

      const { stdout, stderr } = await execRunner('npx', args, { env, cwd: resolvedCwd });
      const combined = `${stdout}\n${stderr}`.trim();
      const urlMatch = combined.match(/https:\/\/[a-z0-9.-]+\.pages\.dev[^\s]*/i);

      return {
        target: 'cloudflare-pages',
        portalId: ctx.portal.id,
        projectName,
        outDir: resolvedOut,
        branch: ctx.branch?.trim() || undefined,
        dryRun: false,
        command,
        cwd: resolvedCwd,
        url: urlMatch?.[0],
        output: combined,
      };
    },
  };
}

export function resolveDeployTarget(
  targetName = 'cloudflare-pages',
  runner?: CommandRunner
): DeployTarget {
  if (targetName === 'cloudflare-pages') {
    return createCloudflarePagesTarget(runner);
  }
  throw new Error(
    `Unsupported deploy target "${targetName}". Supported targets: cloudflare-pages.`
  );
}
