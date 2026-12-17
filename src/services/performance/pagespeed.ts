import { z } from 'zod';
import { readBoundedJson } from '@/services/http/bounded-json';

const endpoint = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const value = z.number().finite().nonnegative();
const experience = z.object({
  id: z.string().optional(),
  origin_fallback: z.boolean().optional(),
  metrics: z.record(z.string(), z.object({ percentile: value.optional() })).optional(),
});
const responseSchema = z.object({
  loadingExperience: experience.optional(),
  lighthouseResult: z.object({
    finalUrl: z.string().optional(),
    lighthouseVersion: z.string().optional(),
    runtimeError: z.unknown().optional(),
    audits: z.record(z.string(), z.object({ numericValue: value.optional(), numericUnit: z.string().optional() })).optional(),
  }).optional(),
});

export type PerformanceDevice = 'mobile' | 'desktop';
export interface PerformanceSample {
  name: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
  value: number;
  unit: 'ms' | 'ratio';
  method: 'lab' | 'field';
}

export interface PerformanceReport {
  provider?: 'pagespeed' | 'crux';
  fieldPeriod?: { first: string; last: string };
  requestedUrl: string;
  labUrl: string | null;
  fieldUrl: string | null;
  lighthouseVersion: string | null;
  strategy: PerformanceDevice;
  receivedAt: string;
  samples: PerformanceSample[];
}

export function fieldVitalBand(sample: PerformanceSample): 'good' | 'needs-improvement' | 'poor' | null {
  if (sample.method !== 'field') return null;
  const thresholds = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] } as const;
  if (sample.name === 'FCP' || sample.name === 'TTFB') return null;
  const [good, poor] = thresholds[sample.name];
  return sample.value <= good ? 'good' : sample.value > poor ? 'poor' : 'needs-improvement';
}

const metrics = [
  { name: 'LCP', lab: 'largest-contentful-paint', field: 'LARGEST_CONTENTFUL_PAINT_MS', unit: 'ms' },
  { name: 'INP', lab: null, field: 'INTERACTION_TO_NEXT_PAINT', unit: 'ms' },
  { name: 'CLS', lab: 'cumulative-layout-shift', field: 'CUMULATIVE_LAYOUT_SHIFT_SCORE', unit: 'ratio' },
  { name: 'FCP', lab: 'first-contentful-paint', field: 'FIRST_CONTENTFUL_PAINT_MS', unit: 'ms' },
  { name: 'TTFB', lab: 'server-response-time', field: 'EXPERIMENTAL_TIME_TO_FIRST_BYTE', unit: 'ms' },
] as const;

export function parsePageSpeed(raw: unknown, requestedUrl: string, strategy: PerformanceDevice, receivedAt: string): PerformanceReport {
  const result = responseSchema.parse(raw);
  const lab = result.lighthouseResult?.runtimeError ? undefined : result.lighthouseResult;
  const field = result.loadingExperience?.origin_fallback !== true ? result.loadingExperience : undefined;
  const fieldUrl = field?.id === requestedUrl ? field.id : null;
  const samples: PerformanceSample[] = [];
  for (const { name, unit, lab: audit, field: metric } of metrics) {
    const entry = audit ? lab?.audits?.[audit] : undefined;
    if (lab?.finalUrl && entry?.numericValue !== undefined && entry.numericUnit === (unit === 'ratio' ? 'unitless' : 'millisecond')) {
      samples.push({ name, unit, method: 'lab', value: entry.numericValue });
    }
    const percentile = fieldUrl ? field?.metrics?.[metric]?.percentile : undefined;
    if (percentile !== undefined) samples.push({ name, unit, method: 'field', value: unit === 'ratio' ? percentile / 100 : percentile });
  }
  return {
    provider: 'pagespeed', requestedUrl, strategy, receivedAt, labUrl: lab?.finalUrl ?? null, fieldUrl,
    lighthouseVersion: lab?.lighthouseVersion ?? null, samples,
  };
}

const day = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) });
const cruxSchema = z.object({
  record: z.object({
    key: z.object({ url: z.string(), formFactor: z.string() }),
    metrics: z.record(z.string(), z.object({ percentiles: z.object({
      p75: z.union([value, z.string().regex(/^\d+(?:\.\d+)?$/).transform(Number)]),
    }).optional() })),
    collectionPeriod: z.object({ firstDate: day, lastDate: day }),
  }),
});
const cruxNames = [
  ['largest_contentful_paint', 'LCP', 'ms'], ['interaction_to_next_paint', 'INP', 'ms'],
  ['cumulative_layout_shift', 'CLS', 'ratio'], ['first_contentful_paint', 'FCP', 'ms'],
  ['experimental_time_to_first_byte', 'TTFB', 'ms'],
] as const;

export function parseCrux(raw: unknown, requestedUrl: string, strategy: PerformanceDevice, receivedAt: string): PerformanceReport {
  const { record } = cruxSchema.parse(raw);
  const factor = strategy === 'mobile' ? 'PHONE' : 'DESKTOP';
  if (record.key.url !== requestedUrl || record.key.formFactor !== factor) throw new Error('CrUX returned a different URL or device.');
  const date = (entry: z.infer<typeof day>) => `${entry.year}-${String(entry.month).padStart(2, '0')}-${String(entry.day).padStart(2, '0')}`;
  return {
    provider: 'crux', requestedUrl, strategy, receivedAt, labUrl: null, fieldUrl: record.key.url, lighthouseVersion: null,
    fieldPeriod: { first: date(record.collectionPeriod.firstDate), last: date(record.collectionPeriod.lastDate) },
    samples: cruxNames.flatMap(([metric, name, unit]) => {
      const p75 = record.metrics[metric]?.percentiles?.p75;
      return p75 !== undefined && Number.isFinite(p75) ? [{ name, unit, method: 'field' as const, value: p75 }] : [];
    }),
  };
}

export async function requestCrux(url: string, strategy: PerformanceDevice, key: string): Promise<PerformanceReport> {
  const target = new URL(url);
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password || !key.trim()) {
    throw new Error('CrUX به URL عمومی و کلید Google Cloud نیاز دارد.');
  }
  target.hash = '';
  const response = await fetch('https://chromeuxreport.googleapis.com/v1/records:queryRecord', {
    method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ url: target.href, formFactor: strategy === 'mobile' ? 'PHONE' : 'DESKTOP' }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(response.status === 404 ? 'CrUX برای این URL و دستگاه داده کافی ندارد.' : `CrUX پاسخ HTTP ${response.status} برگرداند.`);
  }
  return parseCrux(await readBoundedJson(response, 1_000_000), target.href, strategy, new Date().toISOString());
}

export async function requestPageSpeed(url: string, strategy: PerformanceDevice, key?: string): Promise<PerformanceReport> {
  const target = new URL(url);
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) {
    throw new Error('PageSpeed به URL عمومی HTTP یا HTTPS نیاز دارد.');
  }
  target.hash = '';
  const request = new URL(endpoint);
  request.searchParams.set('url', target.href);
  request.searchParams.set('strategy', strategy);
  request.searchParams.set('category', 'performance');

  const response = await fetch(request, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: key ? { 'X-Goog-Api-Key': key } : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`PageSpeed پاسخ HTTP ${response.status} برگرداند.`);
  }
  return parsePageSpeed(await readBoundedJson(response, 8_000_000), target.href, strategy, new Date().toISOString());
}
