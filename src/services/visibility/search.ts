import { z } from 'zod';
import { readBoundedJson } from '@/services/http/bounded-json';

const number = z.number().finite().nonnegative();
const googleResponse = z.object({
  rows: z.array(z.object({ keys: z.array(z.string()).length(1), clicks: number,
    impressions: number, ctr: number.max(1), position: number })).max(100).optional(),
});
const bingResponse = z.object({
  d: z.array(z.object({ Query: z.string(), Clicks: number, Impressions: number,
    AvgImpressionPosition: number, Date: z.string() })).max(25000),
});

export interface SearchVisibility {
  provider: 'google' | 'bing';
  property: string;
  page: string;
  dimension: 'query' | 'date' | 'country' | 'device';
  receivedAt: string;
  period: { start: string; end: string } | null;
  rowLimit: number;
  rows: Array<{ key: string; date?: string; clicks: number; impressions: number; ctr: number | null; position: number }>;
  inspectionError?: { status: number | null; retryAt: number | null };
  inspection?: {
    verdict: string | null; coverage: string | null; lastCrawl: string | null;
    googleCanonical: string | null; userCanonical: string | null;
  };
}

export class SearchProviderError extends Error {
  constructor(readonly status: number, readonly retryAt: number | null = null) {
    super(`HTTP ${status}`);
  }
}

export function parseRetryAfter(value: string | null, now = Date.now()): number {
  if (value && /^\d+$/.test(value.trim())) return Math.min(now + Number(value) * 1000, now + 86400000);
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) && timestamp > now ? Math.min(timestamp, now + 86400000) : now + 60000;
}

async function providerJson(url: URL, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, { ...init, credentials: 'omit', redirect: 'error',
    cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new SearchProviderError(response.status,
      response.status === 429 || response.headers.has('Retry-After') ? parseRetryAfter(response.headers.get('Retry-After')) : null);
  }
  return readBoundedJson(response, 2_000_000);
}

export async function loadSearchVisibility(input: {
  provider: SearchVisibility['provider']; property: string; page: string; credential: string;
  dimension: SearchVisibility['dimension']; start: string; end: string;
  inspect?: boolean;
}): Promise<SearchVisibility> {
  const target = new URL(input.page);
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || !input.credential.trim() || !input.property.trim()) {
    throw new Error('URL، نشانی دارایی یا اعتبارنامه معتبر نیست.');
  }
  target.hash = '';
  const page = target.href;
  const { provider, property, dimension, start, end } = input;
  if (provider === 'google') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) {
      throw new Error('بازه تاریخ معتبر نیست.');
    }
    const url = new URL(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`);
    const body = { startDate: start, endDate: end, dimensions: [dimension], rowLimit: 100, dataState: 'final', type: 'web',
      dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'equals', expression: page }] }] };
    const response = googleResponse.parse(await providerJson(url, { method: 'POST',
      headers: { Authorization: `Bearer ${input.credential}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const result: SearchVisibility = {
      provider, property, page, dimension, receivedAt: new Date().toISOString(), period: { start, end }, rowLimit: 100,
      rows: (response.rows ?? []).map(({ keys, ...row }) => ({ ...row, key: keys[0] ?? '' })),
    };
    if (input.inspect) {
      try {
        const inspectionSchema = z.object({ inspectionResult: z.object({ indexStatusResult: z.object({
          verdict: z.string().optional(), coverageState: z.string().optional(), lastCrawlTime: z.string().optional(),
          googleCanonical: z.string().optional(), userCanonical: z.string().optional(),
        }).optional() }) });
        const inspectionUrl = new URL('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
        const inspection = inspectionSchema.parse(await providerJson(inspectionUrl, {
          method: 'POST', headers: { Authorization: `Bearer ${input.credential}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ inspectionUrl: page, siteUrl: property }),
        })).inspectionResult.indexStatusResult;
        if (inspection) result.inspection = {
          verdict: inspection.verdict ?? null, coverage: inspection.coverageState ?? null, lastCrawl: inspection.lastCrawlTime ?? null,
          googleCanonical: inspection.googleCanonical ?? null, userCanonical: inspection.userCanonical ?? null,
        };
      } catch (error) {
        result.inspectionError = error instanceof SearchProviderError
          ? { status: error.status, retryAt: error.retryAt }
          : { status: null, retryAt: null };
      }
    }
    return result;
  }

  const url = new URL('https://ssl.bing.com/webmaster/api.svc/json/GetPageQueryStats');
  url.searchParams.set('siteUrl', property);
  url.searchParams.set('page', JSON.stringify(page));
  url.searchParams.set('apikey', input.credential);
  const response = bingResponse.parse(await providerJson(url, {}));
  return {
    provider, property, page, dimension: 'query', receivedAt: new Date().toISOString(), period: null, rowLimit: 100,
    rows: response.d.slice(0, 100).map((row) => ({
      key: row.Query, date: row.Date, clicks: row.Clicks, impressions: row.Impressions,
      ctr: row.Impressions > 0 ? row.Clicks / row.Impressions : null, position: row.AvgImpressionPosition,
    })),
  };
}
