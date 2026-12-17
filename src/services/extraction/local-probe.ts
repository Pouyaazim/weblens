import { z } from 'zod';
import type { EvidenceReport, Observation } from '@/engines/v2/report';
import { inspectRobots } from '@/engines/v2/robots';
import type { PageData } from '@/types/page';
import { readBoundedJson } from '@/services/http/bounded-json';

const probe = z.object({
  chain: z.array(z.object({
    url: z.url(), status: z.number().int().min(100).max(599), robots: z.string().nullable(),
    contentType: z.string().nullable(),
  })).min(1).max(6),
  state: z.enum(['complete', 'redirect-loop', 'redirect-limit', 'missing-location', 'out-of-scope']),
  body: z.string().max(512000).nullable(),
});
const auditSchema = z.object({
  page: probe, robots: probe.nullable(), checkedAt: z.iso.datetime(), agent: z.string(),
  sitemap: z.object({
    checked: z.array(z.object({ url: z.url(), kind: z.enum(['urlset', 'sitemapindex']),
      entries: z.number().int().nonnegative(), member: z.boolean() })).max(4),
    found: z.boolean(), incomplete: z.boolean(),
  }).nullable().optional(),
  linkChecks: z.array(z.object({ url: z.url(), result: probe.nullable(),
    reason: z.enum(['time-budget', 'timeout', 'policy-blocked', 'unavailable']).optional() })).max(12).optional(),
});
export type LocalProbe = z.infer<typeof auditSchema>;

export function collectProbeLinks(page: PageData) {
  const pageUrl = new URL(page.url);
  const inside = new Set<string>();
  const outside = new Set<string>();
  for (const { href } of page.links) {
    try {
      const link = new URL(href, page.technicalSnapshot?.baseUrl ?? page.url);
      if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password || link.href.length > 1024) continue;
      link.hash = '';
      const group = link.hostname === pageUrl.hostname ? inside : outside;
      group.add(link.href);
    } catch {
      continue;
    }
  }
  const selected = [...[...inside].slice(0, 6), ...[...outside].slice(0, 6)];
  const targets = new Set([...selected, ...inside, ...outside]);
  return { urls: [...targets].slice(0, 12), internal: inside.size, external: outside.size };
}

export interface LinkHealthReport {
  checkedAt: string;
  internal: number;
  external: number;
  requested: number;
  checks: NonNullable<LocalProbe['linkChecks']>;
}

export function describeLink(check: NonNullable<LocalProbe['linkChecks']>[number]) {
  const state = check.result?.state;
  const status = check.result?.chain.at(-1)?.status;
  if (!state || state === 'out-of-scope') return check.reason ?? 'unavailable';
  if (state !== 'complete') return state;
  if (status === 404 || status === 410) return 'broken';
  if (status === 429 || (status ?? 0) >= 500) return 'transient';
  if ((status ?? 0) >= 400) return 'access-restricted';
  if ((check.result?.chain.length ?? 0) > 1) return 'redirect';
  return status !== undefined && status >= 200 && status < 300 ? 'ok' : 'unavailable';
}

export async function requestLocalProbe(url: string, token: string, links: string[] = []): Promise<LocalProbe> {
  if (token.length < 32) throw new Error('توکن نشست کاوشگر معتبر نیست.');
  const response = await fetch('http://127.0.0.1:47238/seo/probe', {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, links }), signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`کاوشگر محلی پاسخ HTTP ${response.status} برگرداند.`);
  }
  return auditSchema.parse(await readBoundedJson(response, 2_500_000));
}

const statusSource = 'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes';

export function attachProbeEvidence(report: EvidenceReport, audit: LocalProbe, inspectedPage: string): EvidenceReport {
  const final = audit.page.chain.at(-1);
  const network: Observation[] = [];
  function add(
    id: string, name: string, category: Observation['category'], source: string,
    status: Observation['status'], observed: Observation['observed'], evidence: string, location: string | null, fix: string | null,
  ) {
    network.push({
      id, name, category, source, basis: 'provider', status, observed, evidence, location, fix,
      method: 'درخواست HTTP بدون اطلاعات ورود با کاوشگر محلی WebLens',
      expected: 'مشاهدهٔ معتبر برای URL و عامل ثبت‌شده',
      severity: status === 'fail' ? 'high' : status === 'warning' ? 'medium' : 'info',
      dataSource: status === 'unavailable' ? 'unavailable' : 'local-http',
      measuredAt: audit.checkedAt, confidence: status === 'unavailable' ? null : 'high', weight: null, earned: null,
    });
  }
  const chainComplete = audit.page.state === 'complete';
  add('crawlability.http-probe', 'پاسخ HTTP و زنجیره تغییر مسیر', 'crawlability', statusSource,
    audit.page.state === 'out-of-scope' ? 'unavailable' : !chainComplete || (final?.status ?? 500) >= 400 ? 'fail'
      : (final?.status ?? 300) >= 300 || (final?.status ?? 100) < 200 ? 'warning' : 'pass',
    final?.status ?? null,
    `${audit.agent} · ${audit.page.state}\n${audit.page.chain.map(({ url, status }) => `${status} ${url}`).join('\n')}`,
    final?.url ?? null, !chainComplete ? 'تغییرمسیرها را بررسی و مقصد نهایی قابل دسترسی را مشخص کنید.' : null);
  const header = final?.robots;
  // Report raw evidence. Scoped directives and date-valued directives require separate interpretation.
  add('indexability.header-robots', 'هدر X-Robots-Tag', 'indexability',
    'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
    !chainComplete ? 'unavailable' : header ? 'warning' : 'pass',
    header ?? null, chainComplete ? header || 'هدر در پاسخ نهایی این کاوش پیدا نشد.' : 'پاسخ نهایی قابل بررسی نبود.',
    final?.url ?? null, header ? 'دستور و دامنه عامل را با هدف ایندکس صفحه تطبیق دهید.' : null);
  const robotsText = audit.robots?.body;
  const parsed = audit.robots?.state === 'complete' && robotsText != null ? inspectRobots(robotsText, inspectedPage) : null;
  const robotsFinal = audit.robots?.chain.at(-1);
  const policyAbsent = audit.robots?.state === 'complete' && (robotsFinal?.status === 404 || robotsFinal?.status === 410);
  if (parsed) {
    add('crawlability.googlebot-rep', 'قاعده robots.txt برای Googlebot', 'crawlability',
      'https://www.rfc-editor.org/info/rfc9309/', parsed.allowed ? 'pass' : 'warning',
      parsed.allowed ? 'allowed' : 'disallowed',
      `${parsed.rule ? `خط ${parsed.rule.line}: ${parsed.rule.pattern}` : 'قاعده منطبق وجود ندارد.'} · Sitemap: ${parsed.sitemaps.join('، ') || '—'}`,
      audit.robots?.chain.at(-1)?.url ?? null,
      parsed.allowed ? null : 'در صورت نیاز به خزش، قاعده منطبق را بازبینی کنید.');
  } else if (policyAbsent) {
    add('crawlability.googlebot-rep', 'قاعده robots.txt برای Googlebot', 'crawlability',
      'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec', 'pass',
      'no-policy-observed',
      `robots.txt پاسخ HTTP ${robotsFinal.status} داد. این پاسخ قاعده‌ای برای محدود کردن خزش ارائه نکرد.`,
      robotsFinal.url, null);
  }
  const sitemap = audit.sitemap;
  if (sitemap?.checked.length) {
    add('indexability.sitemap', 'عضویت در Sitemapهای بررسی‌شده', 'indexability',
      'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap',
      sitemap.found ? 'pass' : sitemap.incomplete ? 'unavailable' : 'warning',
      sitemap.found ? 'listed' : sitemap.incomplete ? null : 'not-listed-in-sample',
      sitemap.checked.map((entry) => `${entry.kind} · ${entry.entries} · ${entry.url}`).join('\n'),
      sitemap.checked.find((entry) => entry.member)?.url ?? sitemap.checked[0]?.url ?? null, null);
  }
  const links = audit.linkChecks ?? [];
  if (links.length) {
    const confirmed = links.filter((link) => ['broken', 'redirect-loop', 'redirect-limit', 'missing-location'].includes(describeLink(link)));
    const uncertain = links.filter((link) => !['ok', 'redirect', 'broken', 'redirect-loop', 'redirect-limit', 'missing-location'].includes(describeLink(link)));
    add('crawlability.link-health', 'سلامت نمونه مقصد لینک‌ها', 'crawlability', statusSource,
      confirmed.length ? 'warning' : uncertain.length ? 'unavailable' : 'pass',
      uncertain.length && !confirmed.length ? null : confirmed.length,
      links.map((link) => `${link.url} · ${describeLink(link)} · ${link.result?.chain.map(({ status, url }) => `${status} ${url}`).join(' ← ') || '—'}`).join('\n'),
      'a[href]', confirmed.length ? 'مقصدهای خراب یا تغییرمسیرهای ناقص را اصلاح کنید.' : null);
  }
  const ids = new Set(network.map(({ id }) => id));
  const observations = [...report.observations.filter(({ id }) => !ids.has(id)), ...network];
  const coverage = { ...report.coverage };
  for (const category of ['crawlability', 'indexability'] as const) {
    const group = observations.filter((item) => item.category === category);
    const unavailable = group.filter(({ status }) => status === 'unavailable').length;
    const notApplicable = group.filter(({ status }) => status === 'not-applicable').length;
    coverage[category] = { measured: group.length - unavailable - notApplicable, unavailable, notApplicable };
  }
  return { ...report, observations, coverage };
}
