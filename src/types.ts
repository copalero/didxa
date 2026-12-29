export type ContentKind = 'post' | 'essay' | 'release' | 'room' | 'page';

export type LayoutKind = 'default' | 'essay' | 'post' | 'release' | 'home' | 'canvas';

export interface NavItem {
  label: string;
  href: string;
}

export interface PortalConfig {
  id: string;
  title: string;
  tagline: string;
  description: string;
  baseUrl: string;
  language?: string;
  author?: string;
  nav?: NavItem[];
  footerNote?: string;
  colorScheme?: 'auto' | 'light' | 'dark';
  /** Emit Git-backed /history/ pages for essays, posts, and releases (default: true, ADR-008) */
  history?: boolean;
  /** Optional ISO date/timestamp cutoff passed to `git log --since` for /history/ pages */
  historySince?: string;
  /** Optional default Open Graph image path (e.g. "/images/og.png") or absolute URL */
  ogImage?: string;
  /** Optional provider-agnostic deployment configuration (ADR-006) */
  deploy?: PortalDeployConfig;
}

export interface PortalDeployConfig {
  target?: 'cloudflare-pages';
  cloudflarePagesProject?: string;
}

export interface Frontmatter {
  title: string;
  kind: ContentKind;
  slug: string;
  summary?: string;
  publishedAt?: string;
  updatedAt?: string;
  draft?: boolean;
  tags?: string[];
  layout?: LayoutKind;
  /** Optional relative path (from portal dir) to a TS/JS interactive island entry */
  island?: string;
  /** Skip prose base.css/fonts.css/theme.css on layout: canvas pages for minimal dial-up payloads */
  minimalCss?: boolean;
  /** Required when kind === 'release' */
  project?: string;
  version?: string;
  /** Optional legacy URLs that should redirect to this document's canonical URL */
  aliases?: string[];
  /** Override portal default for emitting a Git-backed /history/ page (ADR-008) */
  history?: boolean;
  /** Optional per-page Open Graph image path or absolute URL */
  ogImage?: string;
  /** Stable Google Doc ID tracked by `didxa sync` to preserve slugs across re-syncs (ADR-008) */
  sourceDocId?: string;
}

export interface RevisionEntry {
  hash: string;
  shortHash: string;
  date: string;
  isoDate: string;
  subject: string;
  author: string;
  addedLines: number;
  removedLines: number;
  diff?: string;
}

export interface CompiledDocument {
  portalId: string;
  sourcePath: string;
  frontmatter: Frontmatter;
  url: string;
  html: string;
  plainText: string;
  wordCount: number;
  readingTimeMinutes: number;
  islandScriptUrl?: string;
  islandStyleUrls?: string[];
  revisions?: RevisionEntry[];
  historyUrl?: string;
}

export interface RedirectRule {
  from: string;
  to: string;
  status?: number;
}

export interface UrlLedger {
  portalId: string;
  updatedAt: string;
  urls: string[];
}

export interface CheckIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
}

export interface PortalBuildResult {
  portal: PortalConfig;
  portalDir: string;
  outDir: string;
  documents: CompiledDocument[];
  publishedUrls: string[];
  redirects: RedirectRule[];
  issues: CheckIssue[];
}
