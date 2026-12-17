import type { PageData } from '@/types/page';
import type { Observation } from './report';

const canonicalSource = 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls';
const httpSource = 'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes';
const vitalsSource = 'https://web.dev/articles/vitals';

function webUrl(value: string, base: string): URL | null {
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function technicalObservations(page: PageData): Observation[] {
  const snapshot = page.technicalSnapshot;
  const timing = snapshot?.navigation;
  const base = snapshot?.baseUrl ?? page.url;
  const result: Observation[] = [];

  function record(
    definition: Pick<Observation, 'id' | 'category' | 'name' | 'source' | 'basis' | 'method' | 'expected'>,
    finding: Pick<Observation, 'status' | 'observed' | 'evidence' | 'location' | 'fix'>,
    dataSource: Observation['dataSource'] = 'rendered-dom',
  ) {
    const missing = finding.status === 'unavailable';
    result.push({
      ...definition, ...finding, dataSource: missing ? 'unavailable' : dataSource,
      severity: finding.status === 'fail' ? 'high' : finding.status === 'warning' ? 'medium' : 'info',
      confidence: missing ? null : 'high', measuredAt: missing ? null : page.extractedAt,
      weight: null, earned: null,
    });
  }

  for (const [id, name, location, types] of [
    ['technical.microdata-types', 'نوع‌های اعلان‌شده Microdata', '[itemscope][itemtype]', snapshot?.microdataTypes],
    ['technical.rdfa-types', 'نوع‌های اعلان‌شده RDFa', '[typeof]', snapshot?.rdfaTypes],
  ] as const) {
    const declared = types?.filter((type) => type.trim()) ?? [];
    record({
      id, name, category: 'technical', basis: 'recommendation',
      source: 'https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data',
      method: 'خواندن حداکثر ۵۰ اعلان نوع از DOM', expected: 'وجود نوع در نمونه در صورت استفاده از این قالب',
    }, {
      status: !types ? 'unavailable' : declared.length ? 'pass' : 'not-applicable',
      observed: types ? declared.length : null,
      evidence: declared.length ? declared.slice(0, 10).join('، ') : types ? 'در نمونه نوع غیرخالی پیدا نشد.' : 'این اعلان‌ها در snapshot قبلی ثبت نشده‌اند.',
      location, fix: null,
    });
  }

  const canonicals = snapshot?.canonicalHrefs ?? (page.canonical === null ? [] : [page.canonical]);
  const destinations = canonicals.map((href) => href.trim() ? webUrl(href, base) : null);
  const invalid = destinations.some((url) => !url || url.hash);
  const conflict = new Set(destinations.filter(Boolean).map((url) => url?.href)).size > 1;
  record({
    id: 'indexability.canonical-dom', category: 'indexability', name: 'Canonical در HTML',
    method: 'خواندن canonicalهای head و حل مقصد نسبت به base URL',
    expected: 'در صورت اعلان canonical، مقصد HTTP(S) معتبر و بدون تعارض باشد.',
    source: canonicalSource, basis: 'recommendation',
  }, {
    status: snapshot?.canonicalTruncated ? 'unavailable' : !canonicals.length ? 'not-applicable'
      : invalid || conflict ? 'warning' : 'pass',
    observed: canonicals.length,
    evidence: snapshot?.canonicalTruncated ? 'تعداد اعلان‌ها از ظرفیت snapshot بیشتر است.'
      : canonicals.length ? canonicals.map((value) => value.slice(0, 300) || '(خالی)').join('\n')
        : 'اعلان canonical در داده DOM پیدا نشد.',
    location: 'head link[rel~="canonical"]',
    fix: invalid || conflict ? 'اعلان‌های نامعتبر یا متعارض canonical را اصلاح کنید.' : null,
  });

  const pageUrl = webUrl(page.url, base);
  const linkHosts = new Set<string>();
  let sameHost = 0;
  let otherHost = 0;
  for (const link of page.links) {
    const target = webUrl(link.href, base);
    if (!target || !pageUrl) continue;
    linkHosts.add(target.hostname);
    if (target.hostname === pageUrl.hostname) sameHost++;
    else otherHost++;
  }
  record({
    id: 'crawlability.anchor-targets', category: 'crawlability', name: 'مقصد لینک‌های HTML',
    source: 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable',
    basis: 'recommendation', method: 'حل href لینک‌های استخراج‌شده، بدون واکشی مقصد',
    expected: 'مقصدهای HTTP(S) قابل تحلیل باشند.',
  }, {
    status: pageUrl && sameHost + otherHost > 0 ? 'pass' : 'not-applicable', observed: sameHost + otherHost,
    evidence: `در نمونه استخراج‌شده ${sameHost} لینک هم‌میزبان و ${otherHost} لینک به میزبان دیگر دیده شد. میزبان‌ها: ${[...linkHosts].slice(0, 8).join('، ') || '—'}`,
    location: 'a[href]', fix: null,
  });

  const status = timing?.status ?? null;
  record({
    id: 'crawlability.navigation-status', category: 'crawlability', name: 'پاسخ HTTP مشاهده‌شده در مرورگر',
    source: httpSource, basis: 'provider', method: 'خواندن responseStatus از Navigation Timing',
    expected: 'وضعیت ثبت‌شده برای ناوبری صفحه',
  }, {
    status: status === null ? 'unavailable' : status >= 400 ? 'fail' : status >= 300 ? 'warning' : 'pass',
    observed: status, evidence: status === null ? 'مرورگر وضعیت پاسخ را گزارش نکرد.' : `پاسخ مشاهده‌شده: HTTP ${status}`,
    location: 'PerformanceNavigationTiming.responseStatus',
    fix: status !== null && status >= 400 ? 'پاسخ HTTP همین URL را در سرور بررسی کنید.' : null,
  }, 'browser-timing');
  record({
    id: 'crawlability.navigation-redirects', category: 'crawlability', name: 'ریدایرکت‌های قابل مشاهده در مرورگر',
    source: httpSource, basis: 'provider', method: 'خواندن redirectCount از Navigation Timing',
    expected: 'شمار ریدایرکت‌های قابل مشاهده در همین ناوبری',
  }, {
    status: timing ? 'pass' : 'unavailable', observed: timing?.redirects ?? null,
    evidence: timing ? `مرورگر ${timing.redirects} ریدایرکت قابل مشاهده ثبت کرد. زنجیره و مقصد هر مرحله در این داده وجود ندارد.`
      : 'داده ناوبری متناظر با URL فعلی پیدا نشد.',
    location: 'PerformanceNavigationTiming.redirectCount', fix: null,
  }, 'browser-timing');
  record({
    id: 'technical.browser-ttfb', category: 'technical', name: 'TTFB در ناوبری جاری',
    source: 'https://web.dev/articles/ttfb', basis: 'recommendation',
    method: 'خواندن responseStart بر حسب میلی‌ثانیه نسبت به شروع ناوبری',
    expected: 'زمان مشاهده‌شده برای یک ناوبری',
  }, {
    status: timing?.ttfbMs == null ? 'unavailable' : 'pass', observed: timing?.ttfbMs ?? null,
    evidence: timing?.ttfbMs == null ? 'زمان دریافت اولین بایت در دسترس نیست.'
      : 'نمونه تک‌ناوبری مرورگر ثبت شد. این مقدار داده تجمیعی CrUX یا اجرای Lighthouse نیست.',
    location: 'PerformanceNavigationTiming.responseStart', fix: null,
  }, 'browser-timing');

  for (const [metric, category, name, source, reason] of [
    ['indexability.sitemap', 'indexability', 'عضویت در Sitemap',
      'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap', 'Sitemap دریافت نشده است.'],
    ['indexability.header-robots', 'indexability', 'X-Robots-Tag',
      'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag', 'هدر HTTP در snapshot مرورگر ثبت نشده است.'],
    ['crawlability.link-health', 'crawlability', 'سلامت مقصد لینک‌ها', httpSource, 'پاسخ HTTP مقصد لینک‌ها اندازه‌گیری نشده است.'],
    ['technical.vitals-lab', 'technical', 'Core Web Vitals آزمایشگاهی', vitalsSource, 'اجرای Lighthouse ثبت نشده است.'],
    ['technical.vitals-field', 'technical', 'Core Web Vitals میدانی', vitalsSource, 'داده واقعی و تجمیعی کاربران در دسترس نیست.'],
  ] as const) {
    record({ id: metric, category, name, source, basis: 'provider', method: name, expected: 'داده معتبر در محدوده بررسی' },
      { status: 'unavailable', observed: null, evidence: reason, location: null, fix: null });
  }
  return result;
}
