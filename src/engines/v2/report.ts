import type { CheckStatus, Severity } from '@/types/analysis';
import type { PageData } from '@/types/page';
import { technicalObservations } from './technical';
import { inspectRobots } from './robots';
import { inspectSitemap } from './sitemap';
import { contentObservations } from './content';

type Status = CheckStatus | 'unavailable';
type Category = 'technical' | 'crawlability' | 'indexability' | 'content' | 'geo' | 'search' | 'citations';

export interface Observation {
  id: string;
  name: string;
  category: Category;
  source: string;
  basis: 'requirement' | 'recommendation' | 'provider' | 'internal';
  method: string;
  expected: string;
  status: Status;
  severity: Severity;
  observed: string | number | null;
  evidence: string;
  location: string | null;
  dataSource: 'rendered-dom' | 'browser-timing' | 'user-supplied' | 'local-http' | 'ai-model' | 'search-provider' | 'unavailable';
  measuredAt: string | null;
  confidence: 'low' | 'medium' | 'high' | null;
  fix: string | null;
  weight: number | null;
  earned: number | null;
}

export interface EvidenceReport {
  algorithmVersion: 'V2';
  criteriaVersion: '2.0.0-preview.1' | '2.0.0-preview.2' | '2.0.0-preview.3' | '2.0.0-preview.4' | '2.0.0-preview.5';
  evaluator: { model: string; rubricVersion: string } | null;
  observations: Observation[];
  coverage: Record<Category, { measured: number; unavailable: number; notApplicable: number }>;
}

type Definition = Pick<Observation, 'id' | 'name' | 'category' | 'source' | 'basis' | 'method' | 'expected'>;
type Finding = Pick<Observation, 'status' | 'severity' | 'observed' | 'evidence' | 'location' | 'fix'>;

function observed(page: PageData, definition: Definition, finding: Finding): Observation {
  return {
    ...definition, ...finding,
    dataSource: 'rendered-dom', measuredAt: page.extractedAt, confidence: 'high',
    weight: null, earned: null,
  };
}

function unavailable(definition: Definition, reason: string): Observation {
  return {
    ...definition, evidence: reason, status: 'unavailable', severity: 'info',
    observed: null, location: null, fix: null, dataSource: 'unavailable',
    measuredAt: null, confidence: null, weight: null, earned: null,
  };
}

function technical(page: PageData): Observation[] {
  const metadata = [
    {
      id: 'technical.title', name: 'عنوان صفحه', value: page.title, location: 'title',
      source: 'https://developers.google.com/search/docs/appearance/title-link',
      fix: 'یک عنوان توصیفی برای صفحه بنویسید.',
    },
    {
      id: 'technical.description', name: 'توضیح متا', value: page.metaDescription,
      location: 'meta[name="description"]',
      source: 'https://developers.google.com/search/docs/appearance/snippet',
      fix: 'خلاصه‌ای مرتبط با محتوای صفحه در توضیح متا بنویسید.',
    },
  ].map(({ id, name, value, location, source, fix }) => {
    const present = value.trim().length > 0;
    return observed(page, {
      id, name, source, category: 'technical', basis: 'recommendation',
      method: 'خواندن مقدار استخراج‌شده از DOM', expected: 'مقدار غیرخالی',
    }, {
      status: present ? 'pass' : 'warning', severity: present ? 'info' : 'medium',
      observed: present ? value : null, evidence: present ? 'مقدار غیرخالی در DOM ثبت شد.' : 'مقدار غیرخالی پیدا نشد.',
      location, fix: present ? null : fix,
    });
  });
  const failures = page.jsonLd.flatMap((block, index) => block.parseError ? [index + 1] : []);
  const skipped = page.jsonLd.filter((block) => block.skipped).length;
  const malformed = failures.length > 0;
  return [...metadata, observed(page, {
    id: 'technical.json-ld-syntax', category: 'technical', name: 'نحو JSON در JSON-LD',
    source: 'https://www.rfc-editor.org/rfc/rfc8259', basis: 'requirement',
    method: 'خواندن نتیجه پردازش JSON برای بلوک‌های استخراج‌شده',
    expected: 'همه بلوک‌های موجود از نظر نحو JSON خواندنی باشند.',
  }, {
    status: page.jsonLd.length === 0 ? 'not-applicable' : malformed ? 'fail' : skipped ? 'unavailable' : 'pass',
    severity: malformed ? 'medium' : 'info', observed: failures.length,
    evidence: malformed ? `شماره بلوک‌های دارای خطای نحو: ${failures.join('، ')}`
      : `تعداد بلوک‌های بررسی‌شده: ${page.jsonLd.length - skipped} · خارج از سقف حجم: ${skipped}`,
    location: 'script[type="application/ld+json"]',
    fix: malformed ? 'نحو JSON را در بلوک‌های مشخص‌شده اصلاح کنید.' : null,
  })];
}

function indexability(page: PageData): Observation {
  const directives = page.metas.filter((meta) => ['robots', 'googlebot'].includes(meta.name.trim().toLowerCase()));
  // Compare directive names, leaving values such as unavailable_after timestamps intact.
  const exclusions = directives.filter((meta) =>
    meta.content.split(',').some((rule) => /^(noindex|none)$/i.test(rule.trim())),
  );
  return observed(page, {
    id: 'indexability.googlebot-meta', name: 'دستور منع ایندکس در HTML',
    category: 'indexability', basis: 'requirement',
    source: 'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
    method: 'بررسی noindex و none در متای robots و googlebot در DOM',
    expected: 'برای صفحه‌ای که باید ایندکس شود، دستور منع ایندکس وجود نداشته باشد.',
  }, {
    status: exclusions.length ? 'warning' : 'pass', severity: exclusions.length ? 'high' : 'info',
    observed: exclusions.length,
    evidence: exclusions.length ? exclusions.map(({ name, content }) => `${name} = ${content}`).join('\n')
      : 'در متاهای استخراج‌شده دستور منع ایندکس برای Googlebot پیدا نشد.',
    location: 'meta[name="robots"], meta[name="googlebot"]',
    fix: exclusions.length ? 'اگر این صفحه باید ایندکس شود، دستور منع را بازبینی کنید.' : null,
  });
}

const external: Array<Definition & { reason: string }> = [
  { id: 'crawlability.googlebot-rep', name: 'دسترسی Googlebot', category: 'crawlability', basis: 'requirement',
    source: 'https://www.rfc-editor.org/info/rfc9309/', method: 'بررسی robots.txt برای مسیر و عامل',
    expected: 'نتیجه پردازش قواعد ربات', reason: 'پاسخ robots.txt در تحلیل تب دریافت نشده است.' },
  { id: 'indexability.google-index', name: 'وضعیت واقعی ایندکس گوگل', category: 'indexability', basis: 'provider',
    source: 'https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect',
    method: 'خواندن URL Inspection', expected: 'وضعیت ثبت‌شده توسط گوگل', reason: 'داده URL Inspection در دسترس نیست.' },
  { id: 'visibility.google-search', name: 'عملکرد واقعی جست‌وجو', category: 'search', basis: 'provider',
    source: 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query',
    method: 'خواندن Search Analytics', expected: 'مشاهده ثبت‌شده برای بازه و صفحه', reason: 'داده Search Console در دسترس نیست.' },
  { id: 'citations.bing-ai', name: 'استنادهای مشاهده‌شده در Bing AI Performance', category: 'citations', basis: 'provider',
    source: 'https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c',
    method: 'خواندن گزارش رسمی دارای بازه', expected: 'داده استناد با منشأ مشخص', reason: 'داده Bing AI Performance در دسترس نیست.' },
];

export function analyzeEvidence(page: PageData, robotsText?: string, sitemapText?: string): EvidenceReport {
  const observations = [...technical(page), indexability(page), ...technicalObservations(page), ...contentObservations(page),
    ...external.map(({ reason, ...metric }) => unavailable(metric, reason))];
  if (robotsText !== undefined) {
    const metric = observations.find(({ id }) => id === 'crawlability.googlebot-rep');
    const robots = inspectRobots(robotsText, page.url);
    if (metric && robots) {
      Object.assign(metric, {
        status: robots.allowed ? 'pass' : 'warning',
        severity: robots.allowed ? 'info' : 'medium',
        observed: robots.allowed ? 'allowed' : 'disallowed',
        evidence: (robots.rule ? `قاعده منطبق در خط ${robots.rule.line}: ${robots.rule.pattern}`
          : 'در متن ورودی قاعده منطبق پیدا نشد.')
          + ` · مسیر بررسی‌شده: ${robots.path} · نشانی‌های اعلام‌شده Sitemap: ${robots.sitemaps.join('، ') || '—'}`,
        location: robots.origin + '/robots.txt',
        dataSource: 'user-supplied',
        measuredAt: page.extractedAt,
        fix: robots.allowed ? null : 'اگر مسیر باید قابل خزش باشد، قاعده منطبق را بازبینی کنید.',
      });
    } else if (metric) {
      metric.evidence = 'پردازش متن ورودی از محدودیت حجم یا هزینه عبور کرد، یا طرح URL پشتیبانی نمی‌شود.';
    }
  }
  if (sitemapText !== undefined) {
    const metric = observations.find(({ id }) => id === 'indexability.sitemap');
    const sitemap = inspectSitemap(sitemapText, page.url);
    if (metric && sitemap?.kind === 'urlset') {
      Object.assign(metric, {
        status: sitemap.member ? 'pass' : 'warning',
        severity: sitemap.member ? 'info' : 'low',
        observed: sitemap.member ? 'listed' : 'not-listed',
        evidence: `تطبیق URL در ${sitemap.entries} ورودی معتبر فایل واردشده. ${sitemap.member ? 'URL پیدا شد.' : 'URL در همین فایل پیدا نشد.'}`,
        location: '/urlset/url/loc',
        dataSource: 'user-supplied',
        measuredAt: page.extractedAt,
        fix: sitemap.member ? null : 'در صورت نیاز به ثبت این صفحه، نقشه‌های دیگر سایت و URL مورد نظر را بررسی کنید.',
      });
    } else if (metric) {
      metric.evidence = sitemap?.kind === 'index'
        ? 'فایل یک Sitemap index است. برای بررسی عضویت، XML نقشه حاوی URLها را وارد کنید.'
        : 'متن ورودی XML Sitemap قابل پردازش در محدوده مجاز نبود.';
    }
  }
  const categories: Category[] = ['technical', 'crawlability', 'indexability', 'content', 'geo', 'search', 'citations'];
  const coverage = Object.fromEntries(categories.map((category) => {
    const group = observations.filter((item) => item.category === category);
    const unavailable = group.filter((item) => item.status === 'unavailable').length;
    const notApplicable = group.filter((item) => item.status === 'not-applicable').length;
    return [category, { measured: group.length - unavailable - notApplicable, unavailable, notApplicable }];
  })) as EvidenceReport['coverage'];
  return { algorithmVersion: 'V2', criteriaVersion: '2.0.0-preview.5', evaluator: null, observations, coverage };
}
