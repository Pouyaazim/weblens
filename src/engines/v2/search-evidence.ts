import type { SearchVisibility } from '@/services/visibility/search';
import type { EvidenceReport, Observation } from './report';

export function attachSearchEvidence(report: EvidenceReport, search: SearchVisibility): EvidenceReport {
  const google = search.provider === 'google';
  const hasRows = search.rows.length > 0;
  const entries: Observation[] = [{
    id: google ? 'visibility.google-search' : 'visibility.bing-search',
    category: 'search', name: google ? 'عملکرد جست‌وجوی ثبت‌شده Google' : 'عملکرد جست‌وجوی ثبت‌شده Bing',
    source: google ? 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query'
      : 'https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getpagequerystats',
    basis: 'provider', method: 'دریافت گزارش API با دارایی دارای مجوز', expected: 'پاسخ ثبت‌شده برای URL و دامنه درخواست',
    evidence: [search.property, search.dimension, search.period ? `${search.period.start} تا ${search.period.end}` : 'بازه ارائه‌دهنده',
      `${search.rows.length} ردیف پاسخ`].join(' · '),
    observed: hasRows ? search.rows.length : null, status: hasRows ? 'pass' : 'unavailable', severity: 'info', location: search.page,
    dataSource: 'search-provider', measuredAt: search.receivedAt, confidence: hasRows ? 'high' : null, fix: null, weight: null, earned: null,
  }];
  const inspection = search.inspection;
  const verdict = inspection?.verdict;
  const classified = verdict === 'PASS' ? 'pass' : verdict === 'FAIL' || verdict === 'NEUTRAL' ? 'warning' : 'unavailable';
  if (inspection) entries.push({
    id: 'indexability.google-index', category: 'indexability', name: 'وضعیت ثبت‌شده ایندکس Google',
    source: 'https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect',
    basis: 'provider', method: 'URL Inspection برای نسخهٔ شناخته‌شده توسط Google',
    expected: 'وضعیت ثبت‌شده از API مالکیت دارایی',
    evidence: [inspection.coverage, verdict, inspection.lastCrawl,
      inspection.googleCanonical].filter(Boolean).join(' · ') || 'پاسخ فاقد وضعیت ایندکس بود.',
    observed: inspection.coverage ?? verdict ?? null, status: classified, severity: 'info', location: search.page,
    dataSource: 'search-provider', measuredAt: search.receivedAt, confidence: classified === 'unavailable' ? null : 'high', fix: null, weight: null, earned: null,
  });
  const ids = new Set(entries.map(({ id }) => id));
  const observations = [...report.observations.filter(({ id }) => !ids.has(id)), ...entries];
  const coverage = { ...report.coverage };
  for (const category of ['search', 'indexability'] as const) {
    const group = observations.filter((item) => item.category === category);
    const unavailable = group.filter(({ status }) => status === 'unavailable').length;
    const notApplicable = group.filter(({ status }) => status === 'not-applicable').length;
    coverage[category] = { measured: group.length - unavailable - notApplicable, unavailable, notApplicable };
  }
  return { ...report, observations, coverage };
}
