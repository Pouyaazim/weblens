/**
 * تایپ‌های تحلیل تفصیلی (Insights) که موتورهای تخصصی تولید می‌کنند.
 * هر مقدار قابل اندازه‌گیری با منبع واقعی همراه است و موارد استنباطی مشخص می‌شوند.
 */
import type { ConfidenceLevel } from './analysis';

export type IntentType =
  | 'informational'
  | 'navigational'
  | 'commercial'
  | 'transactional'
  | 'local'
  | 'mixed';

export interface MetadataInsight {
  titleLength: number;
  descriptionLength: number;
  titleEmpty: boolean;
  descriptionEmpty: boolean;
  canonical: {
    value: string | null;
    selfReferencing: boolean | null;
    sameHost: boolean | null;
    absolute: boolean | null;
  };
  robots: {
    raw: string;
    directives: string[];
    noindex: boolean;
    nofollow: boolean;
    noarchive: boolean;
    nosnippet: boolean;
    maxSnippet: string | null;
  };
  openGraph: { count: number; missing: string[] };
  twitter: { count: number; missing: string[] };
  charset: string | null;
  lang: string | null;
  viewport: { value: string | null; valid: boolean | null };
  url: {
    length: number;
    depth: number;
    hasQuery: boolean;
    hasUppercasePath: boolean;
    hasUnderscore: boolean;
    hasSpaces: boolean;
    hasTrackingParams: boolean;
    hasFragment: boolean;
  };
  alignment: {
    ratio: number;
    matched: string[];
    missing: string[];
  } | null;
}

export interface HeadingInsight {
  h1Count: number;
  outline: Array<{ level: number; text: string; index: number }>;
  emptyCount: number;
  duplicateCount: number;
  duplicateTexts: Array<{ text: string; count: number }>;
  firstHeadingLevel: number | null;
  levelCounts: Record<1 | 2 | 3 | 4 | 5 | 6, number>;
  jump: { from: number; to: number; index: number } | null;
  /** بخش‌هایی از متن که پیش از اولین هدینگ آمده‌اند. */
  introWords: number;
  sectionsWithoutSubheading: number;
  deepestLevel: number;
}

export interface LinkInsight {
  total: number;
  internal: number;
  external: number;
  emptyAnchor: number;
  genericAnchors: Array<{ text: string; count: number }>;
  duplicateTargets: Array<{ href: string; count: number }>;
  relCounts: { nofollow: number; sponsored: number; ugc: number; noopener: number; noreferrer: number };
  targetBlankWithoutRel: number;
  trackingParams: number;
  suspiciousUrls: string[];
  javascriptLinks: number;
  internalOpportunities: string[];
  statusVerification: 'not-checked';
  statusLimitation: string;
}

export interface ImageInsight {
  total: number;
  missingAlt: number;
  emptyAlt: number;
  filenameAlt: number;
  genericAlt: number;
  duplicateAlt: Array<{ alt: string; count: number }>;
  missingDimensions: number;
  lazyLoaded: number;
  withSrcset: number;
  formats: Record<string, number>;
  decorativeCandidates: number;
  dynamicSources: number;
}

export interface StructuredDataInsight {
  blocks: number;
  valid: number;
  invalid: number;
  types: string[];
  entities: Array<{ type: string; count: number }>;
  missingProperties: Array<{ type: string; missing: string[] }>;
  inconsistencies: string[];
  microdata: { items: number; types: string[] };
  rdfa: string[];
}

export interface PerformanceInsight {
  available: boolean;
  source: 'performance-api' | 'unavailable';
  domNodeCount: number | null;
  resourceCount: number | null;
  transferBytes: number | null;
  blockingResources: number | null;
  slowResources: number | null;
  scripts: number | null;
  stylesheets: number | null;
  images: number | null;
  ttfbMs: number | null;
  domContentLoadedMs: number | null;
  loadMs: number | null;
  notes: string[];
}

export interface CrawlabilityInsight {
  robotsDirectives: string[];
  noindex: boolean;
  nofollow: boolean;
  canonical: string | null;
  canonicalSelf: boolean | null;
  https: boolean;
  viewport: boolean;
  internalLinkCount: number;
  externalLinkCount: number;
  sitemapReferences: string[];
  javascriptDependency: 'unknown' | 'low' | 'medium' | 'high';
  hiddenContentSignals: number;
  limitations: string[];
}

export interface ContentMetrics {
  wordCount: number;
  paragraphCount: number;
  averageParagraphWords: number;
  headingCount: number;
  h2Count: number;
  questionCount: number;
  /** نسبت کلمات یکتا به کل کلمات (تنوع واژگانی). */
  uniqueWordRatio: number;
  /** تراکم اطلاعات: نسبت جملات حاوی عدد/نام/تعریف به کل جملات. */
  specificSentenceRatio: number;
  /** نسبت جملات تکراری. */
  redundancyRatio: number;
  /** میانگین طول جمله برحسب کلمه. */
  averageSentenceWords: number;
  externalReferenceCount: number;
  internalReferenceCount: number;
  hasAuthor: boolean;
  hasDates: boolean;
  hasTables: boolean;
  hasLists: boolean;
  titleAlignmentRatio: number | null;
}

export interface IntentInsight {
  primary: IntentType;
  secondary: IntentType[];
  confidence: ConfidenceLevel;
  evidence: string[];
  limitations: string[];
  method: 'deterministic';
  signals: {
    questionCount: number;
    commercialTerms: number;
    transactionalTerms: number;
    navigationalTerms: number;
    localTerms: number;
    priceSignals: number;
    ctaSignals: number;
  };
}

export interface EntityInsight {
  name: string;
  kind: 'organization' | 'person' | 'product' | 'place' | 'technology' | 'topic';
  mentions: number;
  source: 'schema' | 'heading' | 'text';
}

export interface ContentInsight {
  intent: IntentInsight;
  metrics: ContentMetrics;
  entities: EntityInsight[];
  gaps: string[];
  strengths: string[];
  limitations: string[];
}

export interface GeoDimension {
  key: 'extractability' | 'answerability' | 'entity-clarity' | 'citation-readiness' | 'content-quality' | 'machine-readability';
  label: string;
  score: number;
  evidence: string[];
  limitations: string[];
  measured: boolean;
}

export interface GeoInsight {
  dimensions: GeoDimension[];
  /** میانگین سادهٔ ابعاد قابل اندازه‌گیری؛ روش در UI و گزارش نمایش داده می‌شود. */
  readiness: number;
  method: string;
  limitations: string[];
  strengths: string[];
  weaknesses: string[];
}

export type SignalStatus = 'strong' | 'fair' | 'weak' | 'unknown';

export interface SearchSignal {
  id: string;
  label: string;
  status: SignalStatus;
  evidence: string[];
  measured: boolean;
  limitation: string | null;
}

export interface SearchSignalsInsight {
  signals: SearchSignal[];
  disclaimer: string;
}

export interface PageInsight {
  metadata: MetadataInsight;
  headings: HeadingInsight;
  links: LinkInsight;
  images: ImageInsight;
  structuredData: StructuredDataInsight;
  performance: PerformanceInsight;
  crawlability: CrawlabilityInsight;
  content: ContentInsight;
  geo: GeoInsight;
  searchSignals: SearchSignalsInsight;
}
