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
  /** Required when kind === 'release' */
  project?: string;
  version?: string;
  /** Optional legacy URLs that should redirect to this document's canonical URL */
  aliases?: string[];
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
  outDir: string;
  documents: CompiledDocument[];
  publishedUrls: string[];
  redirects: RedirectRule[];
  issues: CheckIssue[];
}
