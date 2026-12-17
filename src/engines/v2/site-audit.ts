import type { SiteCrawl } from '@/services/extraction/site-crawl';
import { siteCriteria } from './site-criteria';

export const siteRubric = 'weblens-page-audit-2';
export const auditAxes = ['technical', 'content', 'geo'] as const;
export type AuditAxis = (typeof auditAxes)[number];
type AuditStatus = 'pass' | 'warning' | 'fail' | 'missing' | 'not-applicable' | 'not-tested';
type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
type Page = SiteCrawl['pages'][number];
const technical = 'https://developers.google.com/search/docs/essentials/technical';
const google = 'https://developers.google.com/search/docs/fundamentals/seo-starter-guide';
const helpful = 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content';
const accessibility = 'https://www.w3.org/WAI/tutorials/images/';
const structured = 'https://developers.google.com/search/docs/appearance/structured-data/sd-policies';
const geo = 'https://developers.google.com/search/docs/appearance/ai-features';
const sitemap = 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview';
const axisWeight: Record<AuditAxis, number> = { technical: 45, content: 35, geo: 20 };

export interface AuditFinding {
  id: string;
  axis: AuditAxis;
  title: string;
  url: string;
  status: AuditStatus;
  severity: Severity;
  weight: number;
  weightBasis: string;
  evidence: string;
  explanation: string;
  recommendation: string;
  reference: string;
  basis?: (typeof siteCriteria)[string][0];
}

export interface AuditScore {
  value: number | null;
  raw: number | null;
  coverage: number | null;
  confidence?: 'direct' | 'heuristic' | null;
  measured: number;
  eligible: number;
  earned: number;
  cap: number | null;
}

export interface AuditedPage {
  url: string;
  finalUrl: string | null;
  priority: number;
  inbound: number;
  hasHtml: boolean;
  findings: AuditFinding[];
  scores: Record<AuditAxis, AuditScore>;
}

export interface SiteAudit {
  rubric: typeof siteRubric;
  seed: string;
  analyzedAt: string;
  scope: Pick<SiteCrawl, 'stop' | 'pending' | 'maxPages' | 'maxDepth'>;
  pages: AuditedPage[];
  averages: Record<AuditAxis, { value: number | null; coverage: number | null; scoredPages: number; eligiblePriority: number; scoredPriority: number }>;
  overall: { value: number | null; cap: number | null; weights: Record<AuditAxis, number> };
  severity: Record<Severity, number>;
  common: Array<{ id: string; title: string; urls: string[]; severity: Severity }>;
}

const severityOrder: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
const assessable = (status: AuditStatus) => status === 'pass' || status === 'warning' || status === 'fail';
const problematic = (status: AuditStatus) => status === 'warning' || status === 'fail';

export function auditScore(findings: AuditFinding[], cap: number | null = null, requirePrimary = true): AuditScore {
  const eligible = findings.reduce((sum, finding) => sum + (finding.status === 'not-applicable' ? 0 : finding.weight), 0);
  const observed = findings.filter((finding) => assessable(finding.status));
  const measured = observed.reduce((sum, finding) => sum + finding.weight, 0);
  const earned = observed.reduce((sum, finding) => sum + finding.weight * (finding.status === 'pass' ? 1 : finding.status === 'warning' ? 0.5 : 0), 0);
  const coverage = eligible ? measured / eligible : null;
  const raw = measured ? 100 * earned / measured : null;
  const value = raw !== null && coverage !== null && coverage >= 0.5 && requirePrimary
    ? Math.round(Math.min(raw, cap ?? 100) * 10) / 10 : null;
  const confidence = value === null ? null : observed.some(({ basis }) => !basis || basis === 'Internal heuristic') ? 'heuristic' : 'direct';
  return { value, raw, coverage, measured, eligible, earned, cap, confidence };
}

const stops = new Set('the and that from this with your about more you are for of to and was which into their how what why when or not can have has که این برای است های شده خود های یا یک نیز بود آن می‌شود'.split(' '));
function terms(text: string) {
  return new Set((text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((term) => term.length > 2 && !stops.has(term)));
}

function excludesIndex(text: string, scoped: boolean) {
  let agent = '';
  for (const part of text.toLowerCase().split(',')) {
    let token = part.trim();
    const prefix = /^([a-z][\w-]*)\s*:\s*(.*)$/.exec(token);
    if (scoped && prefix && !['unavailable_after', 'max-snippet', 'max-image-preview', 'max-video-preview'].includes(prefix[1] ?? '')) {
      agent = prefix[1] ?? '';
      token = (prefix[2] ?? '').trim();
    }
    if ((!agent || agent === 'googlebot') && /^(noindex|none)$/.test(token)) return true;
  }
  return false;
}

function auditPage(page: Page, duplicates: ReadonlySet<string>, comparableDocuments: number, inbound: number, seed: string, measuredAt: string): AuditedPage {
  const facts = page.facts;
  const findings: AuditFinding[] = [];
  function add(axis: AuditAxis, id: string, title: string, weight: number, status: AuditStatus, severity: Severity,
    evidence: string, explanation: string, recommendation: string, reference: string) {
    const weightBasis = axis === 'technical' && weight >= 12 ? 'پیش‌شرط دسترسی یا تفسیر صفحه'
      : axis === 'content' && weight >= 12 ? 'سیگنال اصلی کفایت یا ساختار محتوای صفحه'
        : axis === 'geo' && weight >= 12 ? 'سیگنال اصلی خواندن، استخراج یا استناد به قطعهٔ متن'
          : 'نشانهٔ تکمیلی یا وابسته به نوع صفحه';
    const criterion = siteCriteria[id];
    findings.push({ axis, id, title, url: page.url, weight, status, severity: problematic(status) ? severity : 'info',
      evidence, explanation, recommendation, reference: criterion?.[1] ?? reference, basis: criterion?.[0], weightBasis });
  }
  const final = page.chain.at(-1);
  const redirect = page.chain.length > 1;
  const missing = 'در HTML این URL یا در بودجهٔ این خزش اندازه‌گیری نشد.';
  const absent = (value: string) => value ? 'pass' : 'warning';
  let http: AuditStatus = 'missing';
  if (page.state === 'redirect-loop' || page.state === 'redirect-limit' || page.state === 'missing-location') http = 'fail';
  else if (page.state === 'complete' && final) {
    http = final.status === 200 ? 'pass' : final.status >= 400 && final.status !== 429 && final.status < 500 ? 'fail' : 'warning';
  }
  add('technical', 'http', 'پاسخ HTTP', 24, http, http === 'fail' ? 'critical' : 'high',
    page.chain.map(({ status, url }) => `${status} ${url}`).join(' → ') || `وضعیت خزش · ${page.state}`,
    'کد مشاهده‌شده و زنجیرهٔ پاسخ، دسترسی به نسخهٔ این کاوش را نشان می‌دهند.',
    'اگر URL مقصد قابل ایندکس است، آن را به پاسخ ۲۰۰ پایدار و زنجیرهٔ بدون حلقه برسانید.', technical);
  add('technical', 'redirect', 'مسیر تغییر مسیر', 6, http === 'missing' ? 'missing' : http === 'fail' ? 'not-applicable' : redirect ? 'warning' : 'pass',
    'low', `${Math.max(0, page.chain.length - 1)} تغییر مسیر مشاهده شد.`,
    'جهش اضافی شبکه هزینه دارد. خطای زنجیره در معیار HTTP حساب می‌شود.',
    'در لینک‌ها و Sitemap، نشانی نهایی را مستقیم به کار ببرید.', google);
  const access = page.googleAccess;
  const blocked = access?.decision === 'blocked';
  const googleEvidence = access && access.decision !== 'missing'
    ? `Googlebot · ${access.decision}${access.rule ? ` · ${access.rule}` : ''}` : missing;
  add('technical', 'robots', 'قواعد robots.txt', 15,
    blocked ? 'fail' : access && access.decision !== 'missing' ? 'pass' : 'missing', 'critical',
    page.state === 'robots-blocked' ? `عامل WebLens اجازهٔ درخواست URL را نداشت. ${googleEvidence}` : googleEvidence,
    'قواعد مشاهده‌شده برای Googlebot و محدودیت عملی عامل کاوشگر در نظر گرفته می‌شوند.',
    'در صورت نیاز به خزش، عامل و مسیر منطبق در robots.txt را بازبینی کنید.', technical);
  const exclusion = Boolean(facts?.robots.some((content) => excludesIndex(content, false))
    || (final?.url === page.url && final.robots && excludesIndex(final.robots, true)));
  add('technical', 'index-directive', 'دستور منع ایندکس', 15, exclusion ? 'fail' : facts ? 'pass' : 'missing', 'critical',
    facts || exclusion ? [...(facts?.robots ?? []), final?.robots].filter(Boolean).join(' · ') || 'دستور منع مشاهده نشد.' : missing,
    'دستورهای HTML و HTTP درخواستی از ایندکس‌اند. ثبت واقعی Google در این معیار سنجیده نمی‌شود.',
    'اگر این URL باید نمایش‌پذیر باشد، noindex یا none مربوط به آن را بازبینی کنید.', technical);
  const conflicting = new Set(facts?.canonical.filter(({ http }) => http).map(({ value }) => value)).size > 1;
  add('technical', 'canonical', 'Canonical', 8, !facts ? 'missing' : !facts.canonicalCount ? 'not-applicable'
    : conflicting || facts.canonical.some(({ http }) => !http) ? 'warning' : facts.canonicalCount > facts.canonical.length ? 'missing' : 'pass',
    'medium', facts?.canonical.map(({ value }) => value || '(خالی)').join(' · ') || missing,
    'نحوهٔ اعلان canonical بررسی می‌شود. انتخاب URL مرجع موتور جست‌وجو به‌صورت مستقل انجام می‌شود.',
    'canonicalهای متعارض، خالی یا نامعتبر را به یک URL معتبر و ترجیحی تبدیل کنید.', google);
  add('technical', 'title', 'عنوان HTML', 9, facts ? absent(facts.title) : 'missing', 'high', facts?.title || (facts ? 'عنوان خالی است.' : missing),
    'عنوان غیرخالی شناسایی صفحه را آسان‌تر می‌کند.', 'یک عنوان توصیفی و متمایز داخل title اضافه کنید.', google);
  add('technical', 'description', 'توضیح متا', 4, facts ? absent(facts.description) : 'missing', 'low', facts?.description || (facts ? 'توضیح متا خالی است.' : missing),
    'توضیح متا یک پیشنهاد برای خلاصهٔ صفحه است.', 'توضیح مشخصی مطابق محتوای صفحه بنویسید.', google);
  const headings = facts?.headings ?? [];
  const headingIssue = headings.some(({ level }, index) => index > 0 && level > (headings[index - 1]?.level ?? level) + 1);
  add('technical', 'headings', 'ساختار تیترها', 6, !facts ? 'missing' : !headings.length || headingIssue || headings.some(({ text }) => !text)
    ? 'warning' : facts.headingCount > headings.length ? 'missing' : 'pass',
    'medium', facts ? `${facts.headingCount} تیتر · ${headings.slice(0, 5).map(({ level, text }) => `H${level} ${text}`).join(' | ')}` : missing,
    'پیوستگی سطح و تیترهای قابل خواندن برای ساختار سند اندازه‌گیری می‌شوند.',
    'تیتر خالی را حذف و بخش‌ها را با ترتیب منطقی دسته‌بندی کنید.', google);
  add('technical', 'internal-links', 'لینک‌های داخلی', 5, facts ? facts.internalLinks ? 'pass' : facts.linksCapped ? 'missing' : 'warning' : 'missing',
    'medium', facts ? `${facts.internalLinks} مقصد داخلی در نمونهٔ لینک‌ها.` : missing,
    'پیوندهای داخلی قابل استخراج به کشف صفحات مرتبط کمک می‌کنند.',
    'در صورت ارتباط، با href به صفحات مکمل لینک بدهید.', google);
  add('technical', 'image-alt', 'ویژگی alt تصاویر', 5, !facts ? 'missing' : !facts.imageCount ? 'not-applicable' : facts.missingAlt ? 'warning' : 'pass',
    'medium', facts ? `${facts.missingAlt} تصویر از ${facts.imageCount} بدون ویژگی alt.` : missing,
    'وجود alt بررسی می‌شود. کیفیت متن جایگزین و تشخیص تصویر تزئینی نیازمند زمینه‌اند.',
    'برای تصویر معنادار alt توصیفی و برای تصویر تزئینی alt خالی تعیین کنید.', accessibility);
  add('technical', 'schema', 'نحو دادهٔ ساخت‌یافته', 5, !facts ? 'missing' : facts.invalidJsonLd ? 'fail'
    : facts.skippedJsonLd ? 'missing' : facts.jsonLdCount ? 'pass' : facts.otherMarkupCount ? 'not-tested' : 'not-applicable',
    'medium', facts ? `${facts.jsonLdCount} بلوک JSON-LD · ${facts.invalidJsonLd} خطای نحو · ${facts.skippedJsonLd} خارج از سقف · ${facts.otherMarkupCount} اعلان قالب دیگر` : missing,
    'خوانایی JSON سنجیده می‌شود. انطباق واژگان و Rich Results در این خزش آزموده نشده‌اند.',
    'نحو بلوک‌ها را اصلاح و واژگان Schema.org را با ابزار اعتبارسنجی جدا بررسی کنید.', structured);
  add('technical', 'viewport', 'اعلان viewport', 3, facts ? facts.viewport ? 'pass' : 'warning' : 'missing',
    'low', facts ? facts.viewport ? 'viewport در head وجود دارد.' : 'اعلان viewport دیده نشد.' : missing,
    'وجود اعلان اولیهٔ موبایل بررسی می‌شود. رندر موبایل اندازه‌گیری نشده است.',
    'viewport واکنش‌گرا اضافه و صفحه را در دستگاه واقعی آزمایش کنید.', google);
  add('technical', 'performance', 'عملکرد واقعی', 8, 'not-tested', 'info', 'خزش HTTP سنجهٔ عملکرد مرورگر یا کاربران ندارد.',
    'امتیاز عملکرد تنها با سنجش مستقل معتبر است.', 'در صورت نیاز Lighthouse یا CrUX را جدا اجرا کنید.', 'https://web.dev/articles/vitals');
  add('technical', 'sitemap', 'عضویت در Sitemap', 4, !facts || facts.sitemapMembership === 'missing' ? 'missing'
    : facts.sitemapMembership === 'listed' ? 'pass' : 'warning', 'low', facts?.sitemapMembership ?? missing,
    'عضویت فقط در فایل‌های بررسی‌شده و با پوشش اعلام‌شده سنجیده می‌شود.',
    'برای صفحات مهم قابل ایندکس، URL نهایی را در Sitemap بررسی کنید.', sitemap);

  const hasText = Boolean(facts?.mainText);
  const headerTerms = terms([facts?.title ?? '', ...headings.slice(0, 4).map((heading) => heading.text)].join(' '));
  const bodyTerms = terms(facts?.bodyText ?? '');
  const overlap = [...headerTerms].filter((term) => bodyTerms.has(term));
  const overlapEnough = overlap.length >= Math.ceil(headerTerms.size / 3);
  add('content', 'main-content', 'متن قابل تحلیل', 24, !facts ? 'missing' : hasText ? 'pass' : 'missing',
    'medium', facts ? `${facts.mainWords} واژهٔ استخراج‌شده · ${facts.mainText.slice(0, 200)}` : missing,
    'وجود متن، شرط مشاهدهٔ عناصر محتوایی است. شمار واژه آزمون کامل بودن پاسخ نیست.',
    'اگر محتوا سمت کاربر ساخته می‌شود، نسخهٔ رندرشده یا HTML اصلی را بازبینی کنید.', helpful);
  add('content', 'topic-coherence', 'هم‌خوانی واژگانی عنوان و متن', 17,
    !hasText ? 'missing' : headerTerms.size < 2 || bodyTerms.size < 10 ? 'not-applicable' : overlapEnough ? 'pass' : facts?.bodyClipped ? 'missing' : 'warning',
    'medium', `${overlap.length} از ${headerTerms.size} واژهٔ عنوان و تیترهای نمونه · ${overlap.slice(0, 8).join('، ') || '—'}`,
    'اشتراک واژگانی یک نشانهٔ محدود از هم‌خوانی است. قصد جست‌وجو و پوشش معنایی از آن نتیجه نمی‌شوند.',
    'عنوان و تیترها را با موضوع اصلی هماهنگ کنید و ارتباط بخش‌های متن را روشن بنویسید.', helpful);
  add('content', 'readable-structure', 'بخش‌بندی قابل مشاهده', 14,
    !hasText ? 'missing' : (facts?.paragraphCount ?? 0) < 3 ? 'not-applicable'
      : headings.length || facts?.blockFormats.length ? 'pass' : 'warning',
    'low', `${facts?.paragraphCount ?? 0} پاراگراف · ${facts?.headingCount ?? 0} تیتر · ${facts?.blockFormats.join('، ') || '—'}`,
    'برای متن چندپاراگرافی، ساختار قابل مشاهده سنجیده می‌شود. سطح خوانایی زبان اندازه‌گیری نشده است.',
    'متن چندبخشی را با تیتر مرتبط، فهرست یا جدول خواناتر کنید.', helpful);
  const duplicate = duplicates.has(page.url);
  add('content', 'duplicate', 'متن یکسان در نمونهٔ سایت', 18, !facts || facts.mainText.length < 80 || comparableDocuments < 2 ? 'missing'
    : duplicate ? 'warning' : 'pass', 'medium',
    duplicate ? 'اثر انگشت متن اصلی با URL دیگری در خزش یکسان است.' : `${comparableDocuments} سند در نمونهٔ این خزش قابل مقایسه بودند.`,
    'تطبیق دقیق متن نمونه فقط دامنهٔ همین خزش را پوشش می‌دهد.',
    'محتوای همسان را ادغام کنید یا علت نسخه‌های جداگانه و canonical را مشخص کنید.', google);
  const date = facts?.modified || facts?.published;
  const day = date?.slice(0, 10) ?? '';
  const dayTime = Date.parse(day);
  const parsedDate = date && /^\d{4}-\d\d-\d\d(?:T|$)/.test(date) && Number.isFinite(dayTime)
    && new Date(dayTime).toISOString().slice(0, 10) === day ? Date.parse(date) : NaN;
  add('content', 'declared-date', 'تاریخ اعلام‌شده', 5, !date ? 'missing' : !Number.isFinite(parsedDate) || parsedDate > Date.parse(measuredAt) + 86400000 ? 'warning' : 'pass',
    'low', date ?? 'تاریخ قابل استناد اعلام نشده است.',
    'اعتبار قالب و معقول بودن تاریخ اعلام‌شده سنجیده می‌شود. این سیگنال تازه بودن ادعاها را ثابت نمی‌کند.',
    'تاریخ واقعی انتشار یا به‌روزرسانی را اعلام کنید. مطالب زمان‌حساس را بازبینی کنید.', helpful);
  add('content', 'intent-and-quality', 'قصد جست‌وجو، کفایت و صحت اطلاعات', 14, 'not-tested', 'info',
    'پرس‌وجوی هدف، مرجع صحت ادعا و معیار کفایت محتوایی در خزش موجود نیست.',
    'کیفیت اطلاعات، پوشش معنایی و قصد جست‌وجو به شواهدی فراتر از ساختار HTML نیاز دارند.',
    'پرس‌وجوهای هدف و صحت ادعاهای کلیدی را با داده یا بازبینی مستقل بسنجید.', helpful);

  add('geo', 'extractable-text', 'متن قابل استخراج', 23, hasText ? 'pass' : 'missing', 'high',
    facts?.mainText.slice(0, 220) || missing, 'این معیار داخلی وجود قطعهٔ متن در HTML سنجیده‌شده را نشان می‌دهد.',
    'اطلاعات اصلی را در متن HTML قابل دسترس قرار دهید.', geo);
  add('geo', 'lead-paragraph', 'پاراگراف آغازین قابل نقل', 16, !hasText ? 'missing' : facts?.firstParagraph ? 'pass' : 'warning',
    'medium', facts?.firstParagraph || 'پاراگراف آغازین با متن کافی مشاهده نشد.',
    'وجود قطعهٔ آغازین سنجیده می‌شود. پاسخ مستقیم به پرسش مشخص ارزیابی نشده است.',
    'در ابتدای بخش اصلی پاسخ یا خلاصهٔ مستقل و قابل نقل بنویسید.', geo);
  add('geo', 'structured-sections', 'نشانه‌های ساختار اطلاعات', 15, !hasText ? 'missing'
    : (facts?.paragraphCount ?? 0) < 3 && !headings.length && !facts?.blockFormats.length ? 'not-applicable'
      : headings.length || facts?.blockFormats.length ? 'pass' : 'warning', 'low',
    `تیترهای نمونه · ${headings.length} · گروه‌های ساختار · ${facts?.blockFormats.join('، ') || '—'}`,
    'تیتر، فهرست، جدول و فهرست تعاریف به تفکیک قطعه‌ها کمک می‌کنند.',
    'اطلاعات هم‌موضوع را در بخش نشانه‌گذاری‌شده قرار دهید.', geo);
  const hosts = facts?.citedHosts ?? [];
  add('geo', 'attribution', 'نشانهٔ انتساب و منبع', 13, !hasText ? 'missing' : hosts.length || facts?.author ? 'pass' : 'missing',
    'medium', [facts?.author, ...hosts].filter(Boolean).join(' · ') || 'نویسنده یا لینک بیرونی با متن قابل مشاهده ثبت نشد.',
    'نام اعلام‌شده یا مقصد بیرونی فقط نشانهٔ انتساب است. اعتبار منبع و پشتیبانی از ادعا بررسی نشده‌اند.',
    'نویسنده و منبع مرتبط را کنار ادعا با نام و پیوند مشخص ثبت کنید.', geo);
  add('geo', 'structured-data', 'اعلان ساخت‌یافته', 7, !facts ? 'missing' : facts.schemaNodes || facts.otherMarkupCount ? 'pass' : 'not-applicable',
    'low', facts ? `${facts.schemaNodes} بلوک دارای نوع یا گراف · ${facts.otherMarkupCount} اعلان قالب دیگر` : missing,
    'نوع یا گراف اعلام‌شده شمارش می‌شود. این معیار داخلی معادل تایید Rich Results یا استناد نیست.',
    'برای اطلاعات مناسب از قالب ساخت‌یافتهٔ سازگار با متن استفاده کنید.', geo);
  const questions = facts?.questionHeadings ?? [];
  const withText = questions.filter(({ following }) => Boolean(following));
  add('geo', 'question-sections', 'متن زیر تیترهای پرسشی', 9, !facts?.questionHeadings ? 'missing' : !questions.length ? 'not-applicable'
    : withText.length === questions.length ? 'pass' : 'warning', 'medium', questions.length
    ? `${withText.length} از ${questions.length} تیتر نمونه دارای پاراگراف · ${questions.slice(0, 3).map(({ question, following }) => `${question} ${following || '(بدون پاراگراف)'}`).join(' | ')}`
    : 'تیتر پایان‌یافته با نشانهٔ پرسش در نمونه پیدا نشد.',
    'وجود متن زیر تیتر پرسشی یک مشاهدهٔ ساختاری است. ارتباط معنایی و صحت پاسخ بررسی نشده‌اند.',
    'پس از تیتر پرسشی، پاسخ مستقیم و مستقل را در یک پاراگراف قرار دهید.', geo);
  add('geo', 'answer-and-entities', 'پاسخ‌پذیری، موجودیت و دقت گزاره', 17, 'not-tested', 'info',
    'پرسش هدف، مرجع ادعا و ارزیابی موجودیت در مسیر ایستای خزش در دسترس نیست.',
    'وجود پاراگراف و تیتر برای تایید دقت گزاره، کامل بودن موضوع یا کیفیت پاسخ کافی نیست.',
    'پاسخ، نام موجودیت و منبع ادعا را برای پرسش‌های هدف به‌صورت مستقل بررسی کنید.', geo);

  const scores = Object.fromEntries(auditAxes.map((axis) => {
    const group = findings.filter((finding) => finding.axis === axis);
    return [axis, auditScore(group, group.some(({ severity }) => severity === 'critical') ? 49 : null, axis === 'technical' ? assessable(http) : hasText)];
  })) as AuditedPage['scores'];
  return { url: page.url, finalUrl: final?.url ?? null, priority: page.url === seed ? 3 : inbound >= 2 ? 2 : 1, inbound, hasHtml: Boolean(facts), findings, scores };
}

export function analyzeSite(seed: string, crawl: SiteCrawl): SiteAudit {
  const normalized = new URL(seed);
  normalized.hash = '';
  const inbound = new Map<string, number>();
  for (const page of crawl.pages) {
    for (const target of new Set(page.internalTargets)) {
      if (target !== page.url) inbound.set(target, (inbound.get(target) ?? 0) + 1);
    }
  }
  const duplicates = new Set(crawl.duplicates.flat());
  const comparableDocuments = crawl.pages.filter(({ facts }) => facts && facts.mainText.length >= 80).length;
  const pages = crawl.pages.map((page) => auditPage(page, duplicates, comparableDocuments, inbound.get(page.url) ?? 0, normalized.href, crawl.measuredAt));
  const averages = Object.fromEntries(auditAxes.map((axis) => {
    const eligible = pages.filter((page) => axis === 'technical' || page.hasHtml);
    const scored = eligible.filter((page) => page.scores[axis].value !== null);
    const eligiblePriority = eligible.reduce((total, page) => total + page.priority, 0);
    const scoredPriority = scored.reduce((total, page) => total + page.priority, 0);
    const coverage = eligiblePriority ? scoredPriority / eligiblePriority : null;
    const value = scoredPriority && coverage !== null && coverage >= 0.5
      ? Math.round(10 * scored.reduce((total, page) => total + page.priority * (page.scores[axis].value ?? 0), 0) / scoredPriority) / 10 : null;
    return [axis, { value, coverage, scoredPages: scored.length, eligiblePriority, scoredPriority }];
  })) as SiteAudit['averages'];
  const severity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const groups = new Map<string, SiteAudit['common'][number]>();
  const criticalPages = new Set<string>();
  for (const page of pages) {
    for (const finding of page.findings) {
      if (!problematic(finding.status)) continue;
      severity[finding.severity]++;
      if (finding.severity === 'critical') criticalPages.add(page.url);
      const group = groups.get(finding.id) ?? { id: finding.id, title: finding.title, urls: [], severity: finding.severity };
      group.urls.push(page.url);
      if (severityOrder.indexOf(finding.severity) < severityOrder.indexOf(group.severity)) group.severity = finding.severity;
      groups.set(finding.id, group);
    }
  }
  const cap = criticalPages.has(normalized.href) ? 49 : criticalPages.size ? 69 : null;
  const overall = auditAxes.every((axis) => averages[axis].value !== null) ? Math.round(10 * Math.min(cap ?? 100,
    auditAxes.reduce((sum, axis) => sum + (averages[axis].value ?? 0) * axisWeight[axis] / 100, 0))) / 10 : null;
  return {
    rubric: siteRubric, seed: normalized.href, analyzedAt: crawl.measuredAt, pages, averages, severity,
    scope: { stop: crawl.stop, pending: crawl.pending, maxPages: crawl.maxPages, maxDepth: crawl.maxDepth },
    overall: { value: overall, cap, weights: { ...axisWeight } },
    common: [...groups.values()].filter(({ urls }) => urls.length > 1)
      .sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity) || b.urls.length - a.urls.length),
  };
}
