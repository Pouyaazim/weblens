/**
 * تایپ‌های مربوط به داده استخراج‌شده از صفحه وب.
 * این تایپ‌ها قرارداد بین ماژول استخراج و موتورهای تحلیل هستند.
 */

export interface ExtractedHeading {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export interface ExtractedImage {
  src: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  /** مقدار loading (lazy/eager) در صورت وجود. */
  loading?: string | null;
  /** وجود srcset برای تصاویر واکنش‌گرا. */
  hasSrcset?: boolean;
  /** آیا تصویر از یک اسکریپت/داده پویا آمده و src آن پس از رندر پر شده است. */
  dynamicSource?: boolean;
  /** متن کوتاه اطراف تصویر برای راهکار Alt؛ در امتیازدهی استفاده نمی‌شود. */
  nearbyText?: string;
  /** نزدیک‌ترین عنوان بخش تصویر برای پیشنهاد Alt؛ در امتیازدهی استفاده نمی‌شود. */
  sectionHeading?: string;
}

export interface ExtractedLink {
  href: string;
  text: string;
  isInternal: boolean;
  rel: string;
  target: string | null;
}

export interface ExtractedMeta {
  name: string;
  property: string;
  content: string;
}

export interface ExtractedJsonLd {
  skipped?: boolean | undefined;
  raw: string;
  parsed: unknown;
  parseError: string | null;
  types: string[];
}

export interface ExtractedParagraph {
  text: string;
  wordCount: number;
}

/** داده واقعی Performance API که در صفحه اندازه‌گیری می‌شود. */
export interface PagePerformance {
  /** منبع داده — همیشه اندازه‌گیری واقعی مرورگر است. */
  source: 'performance-api';
  domNodeCount: number;
  resourceCount: number;
  transferBytes: number;
  /** منابعی که مرورگر آنها را render-blocking اعلام کرده یا اسکریپت/استایل همگام‌اند. */
  blockingResources: number;
  /** منابعی با مدت بارگذاری بیش از ۵۰۰ms. */
  slowResources: number;
  scripts: number;
  stylesheets: number;
  images: number;
  ttfbMs: number | null;
  domContentLoadedMs: number | null;
  loadMs: number | null;
  measuredAt: string;
}

/** سیگنال‌های ساختار معنایی HTML برای ارزیابی Machine Readability. */
export interface PageSemantics {
  main: boolean;
  nav: boolean;
  article: boolean;
  section: number;
  tables: number;
  lists: number;
  blockquotes: number;
  time: number;
  /** تعداد عناصر دارای role مشخص (ARIA). */
  ariaRoles: number;
}

/** Microdata و RDFa استخراج‌شده از HTML. */
export interface PageItemData {
  microdataTypes: string[];
  microdataItems: number;
  rdfaTypes: string[];
}

/** داده خام و اعتبارسنجی‌شده صفحه که موتورهای تحلیل روی آن کار می‌کنند. */
export interface PageData {
  mainContent?: { text: string; root: string; truncated: boolean } | undefined;
  technicalSnapshot?: {
    microdataTypes?: string[] | undefined;
    rdfaTypes?: string[] | undefined;
    baseUrl: string;
    canonicalHrefs: string[];
    canonicalTruncated: boolean;
    navigation: { status: number | null; redirects: number; ttfbMs: number | null } | null;
  } | undefined;
  url: string;
  protocol: 'http:' | 'https:' | 'other';
  title: string;
  lang: string;
  metaDescription: string;
  canonical: string | null;
  robotsMeta: string;
  viewport: string | null;
  headings: ExtractedHeading[];
  images: ExtractedImage[];
  links: ExtractedLink[];
  metas: ExtractedMeta[];
  openGraph: Record<string, string>;
  twitterCard: Record<string, string>;
  jsonLd: ExtractedJsonLd[];
  paragraphs: ExtractedParagraph[];
  visibleText: string;
  wordCount: number;
  author: string | null;
  publishedTime: string | null;
  modifiedTime: string | null;
  extractedAt: string;
  truncated: boolean;
  /** charset اعلام‌شده در meta یا هدر سند. */
  charset?: string | null;
  /** اندازه‌گیری واقعی Performance API؛ نبودن آن یعنی دسترسی نداشته‌ایم. */
  performance?: PagePerformance | null;
  semantics?: PageSemantics;
  itemData?: PageItemData;
}
