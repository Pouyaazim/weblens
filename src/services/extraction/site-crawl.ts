import { z } from 'zod';
import { readBoundedJson } from '@/services/http/bounded-json';

const count = z.number().int().nonnegative();
const factsSchema = z.object({
  title: z.string().max(300), description: z.string().max(300),
  canonical: z.array(z.object({ value: z.string().max(300), http: z.boolean() })).max(8), canonicalCount: count,
  robots: z.array(z.string().max(500)).max(32), headingCount: count,
  headings: z.array(z.object({ level: z.number().int().min(1).max(6), text: z.string().max(160) })).max(40),
  imageCount: count, missingAlt: count, viewport: z.boolean(), invalidJsonLd: count,
  skippedJsonLd: count, jsonLdCount: count, schemaNodes: count, otherMarkupCount: count, internalLinks: count,
  linksCapped: z.boolean(), mainText: z.string().max(4000), textClipped: z.boolean(), mainWords: count,
  bodyText: z.string().max(4000), bodyClipped: z.boolean(),
  firstParagraph: z.string().max(450), paragraphCount: count,
  questionHeadings: z.array(z.object({ question: z.string().max(160), following: z.string().max(220) })).max(8).optional(),
  blockFormats: z.array(z.enum(['ul', 'ol', 'dl', 'table'])).max(4),
  citedHosts: z.array(z.string().max(253)).max(12),
  author: z.string().max(300), published: z.string().max(300), modified: z.string().max(300),
  sitemapMembership: z.enum(['listed', 'not-listed', 'missing']),
});

const crawlSchema = z.object({
  stop: z.enum(['robots-unavailable', 'complete', 'time-budget', 'scope-budget']),
  pending: z.number().int().nonnegative(),
  pages: z.array(z.object({
    url: z.url(), depth: z.number().int().min(0).max(4),
    state: z.enum(['complete', 'redirect-loop', 'redirect-limit', 'missing-location', 'out-of-scope', 'robots-blocked', 'unavailable']),
    chain: z.array(z.object({
      url: z.url(), status: z.number().int().min(100).max(599),
      robots: z.string().nullable(), contentType: z.string().nullable(),
    })).max(6),
    facts: factsSchema.optional(),
    googleAccess: z.object({ decision: z.enum(['no-policy', 'allowed', 'blocked', 'missing']), rule: z.string().max(300) }).optional(),
    internalTargets: z.array(z.url().max(512)).max(100).optional(),
  })).max(30),
  externalLinks: z.array(z.url()).max(100),
  duplicates: z.array(z.array(z.url()).min(2).max(30)).max(15),
  sitemap: z.object({
    checked: z.array(z.object({ url: z.url(), kind: z.enum(['urlset', 'sitemapindex']), entries: z.number().int().nonnegative() })).max(12),
    incomplete: z.boolean(),
  }).nullable(),
});

export type SiteCrawl = z.infer<typeof crawlSchema> & { measuredAt: string; maxPages: number; maxDepth: number };

export async function requestSiteCrawl(url: string, token: string, maxPages: number, maxDepth: number, includeAudit = false): Promise<SiteCrawl> {
  if (token.length < 32) throw new Error('توکن نشست کاوشگر معتبر نیست.');
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 30 || !Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 4) {
    throw new Error('سقف صفحه یا عمق خزش نامعتبر است.');
  }
  const response = await fetch('http://127.0.0.1:47238/seo/crawl', {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, maxPages, maxDepth, includeAudit }), signal: AbortSignal.timeout(52_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`کاوشگر محلی پاسخ HTTP ${response.status} برگرداند.`);
  }
  return {
    ...crawlSchema.parse(await readBoundedJson(response, includeAudit ? 5_000_000 : 2_500_000)),
    measuredAt: new Date().toISOString(), maxPages, maxDepth,
  };
}
