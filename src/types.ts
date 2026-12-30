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
  /** Optional default publication location for entries (overridable per document in frontmatter) */
  location?: string;
  nav?: NavItem[];
  footerNote?: string;
  colorScheme?: 'auto' | 'light' | 'dark';
  /** Emit Git-backed /history/ pages for essays, posts, and releases (default: true, ADR-008) */
  history?: boolean;
  /** Optional ISO date/timestamp cutoff passed to `git log --since` for /history/ pages */
  historySince?: string;
  /** Optional default Open Graph image path (e.g. "/images/og.png") or absolute URL */
  ogImage?: string;
  /** Emit /tags/ index and /tags/<slug>/ archive pages (also auto-enabled by tags.yaml or a /tags/ nav item) */
  tagPages?: boolean;
  /** Optional provider-agnostic deployment configuration (ADR-006) */
  deploy?: PortalDeployConfig;
}

export interface PortalDeployConfig {
  target?: 'cloudflare-pages';
  cloudflarePagesProject?: string;
}

export type VerdictStatus =
  | 'low-risk'
  | 'caution'
  | 'not-recommended'
  | 'dangerous'
  | 'unsure';

export interface DocumentVerdict {
  status: VerdictStatus;
  label: string;
  summary?: string;
}

export interface DocumentFact {
  label: string;
  value: string;
  /** Optional tag slugs/names to render as clickable /tags/<slug>/ links */
  tags?: string[];
}

export interface DocumentAuthor {
  name: string;
  credentials?: string;
  bio?: string;
  url?: string;
  verifiedPseudonym?: boolean;
}

export interface DocumentReviewer {
  name: string;
  credentials?: string;
  reviewedAt?: string;
  verifiedPseudonym?: boolean;
}

export interface DocumentReference {
  title: string;
  authors?: string;
  source?: string;
  year?: string;
  url?: string;
  doi?: string;
}

export interface DocumentFaqItem {
  question: string;
  answer: string;
}

export interface TagMeta {
  slug: string;
  title?: string;
  description?: string;
  category?: string;
  aliases?: string[];
}

export interface TagArchive {
  slug: string;
  label: string;
  title: string;
  description?: string;
  category?: string;
  aliases?: string[];
  url: string;
  documents: CompiledDocument[];
}

export interface Frontmatter {
  title: string;
  kind: ContentKind;
  slug: string;
  summary?: string;
  publishedAt?: string;
  updatedAt?: string;
  /** Optional publication location (e.g. "Los Angeles", "Mexico City") */
  location?: string;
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
  /** Optional top-of-article TL;DR verdict badge */
  verdict?: DocumentVerdict;
  /** Optional structured key-value summary card at the top of an article */
  facts?: DocumentFact[];
  /** Optional per-article author with credentials/bio */
  author?: DocumentAuthor;
  /** Optional clinical or peer reviewer metadata */
  reviewer?: DocumentReviewer;
  /** Optional primary-source references/citations */
  references?: DocumentReference[];
  /** Optional conversational Q&A pairs (also emitted as FAQPage JSON-LD) */
  faq?: DocumentFaqItem[];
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
