/**
 * Metadata Analyzer — تحلیل تفصیلی متادیتای صفحه با شواهد واقعی.
 * هیچ ادعایی درباره وزن رتبه‌بندی طول عنوان/توضیحات مطرح نمی‌شود؛
 * این‌ها سیگنال‌های کیفیت نمایش و هم‌خوانی هستند، نه فرمول رتبه.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { MetadataInsight } from '@/types/insights';
import { makeCheck, parseRobotsDirectives, findDirective, termOverlap } from '../shared/check';
import { textLength } from '@/utils/text';

const OG_REQUIRED = ['og:title', 'og:description', 'og:image', 'og:url'];
const TWITTER_REQUIRED = ['twitter:card', 'twitter:title', 'twitter:description'];
const TRACKING_PARAMS = ['utm_', 'fbclid', 'gclid', 'yclid', 'msclkid', 'ref=', 'aff', 'mc_cid', 'mc_eid'];

function analyzeUrl(page: PageData): MetadataInsight['url'] {
  let parsed: URL | null = null;
  try { parsed = new URL(page.url); } catch { parsed = null; }
  const path = parsed?.pathname ?? '';
  const search = parsed?.search ?? '';
  return {
    length: page.url.length,
    depth: path.split('/').filter(Boolean).length,
    hasQuery: search.length > 0,
    hasUppercasePath: /[A-Z]/.test(path),
    hasUnderscore: path.includes('_'),
    hasSpaces: /\s|%20/.test(page.url),
    hasTrackingParams: TRACKING_PARAMS.some((p) => search.toLowerCase().includes(p)),
    hasFragment: Boolean(parsed?.hash),
  };
}

function analyzeCanonical(page: PageData): MetadataInsight['canonical'] {
  if (!page.canonical) return { value: null, selfReferencing: null, sameHost: null, absolute: null };
  let canonicalUrl: URL | null = null;
  let pageUrl: URL | null = null;
  try { canonicalUrl = new URL(page.canonical, page.url); } catch { canonicalUrl = null; }
  try { pageUrl = new URL(page.url); } catch { pageUrl = null; }
  const strip = (u: URL) => `${u.origin}${u.pathname.replace(/\/$/, '')}`;
  const sameHost = canonicalUrl && pageUrl ? canonicalUrl.hostname === pageUrl.hostname : null;
  const selfReferencing = canonicalUrl && pageUrl ? strip(canonicalUrl) === strip(pageUrl) : null;
  return {
    value: page.canonical,
    selfReferencing,
    sameHost,
    absolute: /^https?:\/\//i.test(page.canonical),
  };
}

/** تحلیل کامل متادیتا + بررسی‌های تکمیلی که موتور فنی پایه پوشش نمی‌دهد. */
export function analyzeMetadata(page: PageData): { insight: MetadataInsight; checks: CheckResult[] } {
  const directives = parseRobotsDirectives(page.robotsMeta);
  const titleLength = textLength(page.title);
  const descriptionLength = textLength(page.metaDescription);
  const ogKeys = Object.keys(page.openGraph);
  const twKeys = Object.keys(page.twitterCard);
  const alignment = page.title && page.visibleText
    ? termOverlap(page.title, page.visibleText, 4)
    : null;
  const viewportValid = page.viewport === null
    ? null
    : /width\s*=\s*device-width/i.test(page.viewport) && !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i.test(page.viewport);

  const insight: MetadataInsight = {
    titleLength,
    descriptionLength,
    titleEmpty: !page.title,
    descriptionEmpty: !page.metaDescription,
    canonical: analyzeCanonical(page),
    robots: {
      raw: page.robotsMeta,
      directives,
      noindex: directives.some((d) => d === 'noindex' || d === 'none'),
      nofollow: directives.some((d) => d === 'nofollow' || d === 'none'),
      noarchive: directives.includes('noarchive'),
      nosnippet: directives.includes('nosnippet'),
      maxSnippet: findDirective(directives, 'max-snippet'),
    },
    openGraph: { count: ogKeys.length, missing: OG_REQUIRED.filter((k) => !page.openGraph[k]) },
    twitter: { count: twKeys.length, missing: TWITTER_REQUIRED.filter((k) => !page.twitterCard[k]) },
    charset: page.charset ?? null,
    lang: page.lang || null,
    viewport: { value: page.viewport, valid: viewportValid },
    url: analyzeUrl(page),
    alignment,
  };

  const checks: CheckResult[] = [];

  if (insight.canonical.value && insight.canonical.sameHost === false) {
    checks.push(makeCheck({
      id: 'metadata.canonical.host-mismatch',
      category: 'metadata',
      title: 'Canonical به دامنهٔ دیگر اشاره می‌کند',
      status: 'warning',
      severity: 'high',
      description: 'مقدار canonical به میزبان دیگری اشاره می‌کند. اگر این جابه‌جایی عمدی نیست، ممکن است نسخهٔ درست صفحه به‌درستی مشخص نشود.',
      evidence: [`canonical: ${insight.canonical.value}`, `URL صفحه: ${page.url}`],
      recommendation: 'canonical را روی دامنهٔ اصلی و نسخهٔ درست همین صفحه تنظیم کنید و از canonical متقابل یا اشتباه پرهیز کنید.',
      findingType: 'risk',
      location: 'link[rel="canonical"]',
      whyItMatters: 'canonical سیگنال اصلی تعیین نسخهٔ منتخب صفحه برای موتورهای جست‌وجو است.',
      docs: ['https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls'],
      weight: 2,
    }));
  }

  if (insight.canonical.value && insight.canonical.absolute === false) {
    checks.push(makeCheck({
      id: 'metadata.canonical.relative',
      category: 'metadata',
      title: 'Canonical نسبی است',
      status: 'warning',
      severity: 'medium',
      description: 'مقدار canonical به‌صورت نسبی نوشته شده است. مرورگر آن را حل می‌کند، اما URL مطلق خواناتر و کم‌ابهام‌تر است.',
      evidence: [`canonical: ${insight.canonical.value}`],
      recommendation: 'canonical را به‌صورت URL کامل و مطلق بنویسید.',
      findingType: 'risk',
      location: 'link[rel="canonical"]',
      weight: 1,
    }));
  }

  if (insight.robots.nofollow) {
    checks.push(makeCheck({
      id: 'metadata.robots.nofollow',
      category: 'metadata',
      title: 'Robots Meta شامل nofollow است',
      status: 'warning',
      severity: 'medium',
      description: 'صفحه به موتورهای جست‌وجو می‌گوید لینک‌های آن را دنبال نکنند؛ این می‌تواند کشف صفحات مقصد را محدود کند.',
      evidence: [`robots: ${page.robotsMeta}`],
      recommendation: 'اگر هدف دنبال‌شدن لینک‌های صفحه است، nofollow را حذف کنید.',
      findingType: 'risk',
      location: 'meta[name="robots"]',
      weight: 1,
    }));
  }

  if (insight.robots.noindex) {
    checks.push(makeCheck({
      id: 'metadata.robots.indexability',
      category: 'metadata',
      title: 'صفحه از ایندکس خارج شده است',
      status: 'warning',
      severity: 'critical',
      description: 'دستور noindex در متای robots وجود دارد؛ در صورت عمدی نبودن، این صفحه در نتایج جست‌وجو نمایش داده نمی‌شود.',
      evidence: [`robots: ${page.robotsMeta}`],
      recommendation: 'اگر صفحه باید در نتایج جست‌وجو دیده شود، noindex را حذف کنید.',
      findingType: 'verified',
      location: 'meta[name="robots"]',
      whyItMatters: 'noindex مستقیماً از نمایش صفحه در نتایج جست‌وجو جلوگیری می‌کند.',
      weight: 3,
    }));
  }

  if (ogKeys.length > 0 && insight.openGraph.missing.length > 0) {
    checks.push(makeCheck({
      id: 'metadata.open-graph.incomplete',
      category: 'metadata',
      title: 'تگ‌های Open Graph ناقص‌اند',
      status: 'warning',
      severity: 'low',
      description: `Open Graph وجود دارد اما ${insight.openGraph.missing.length} تگ ضروری آن خالی است؛ پیش‌نمایش اشتراک‌گذاری ممکن است ناقص باشد.`,
      evidence: insight.openGraph.missing,
      recommendation: 'تگ‌های og:title، og:description، og:image و og:url را کامل کنید.',
      findingType: 'opportunity',
      location: 'head meta[property^="og:"]',
      weight: 1,
    }));
  }

  if (twKeys.length > 0 && insight.twitter.missing.length > 0) {
    checks.push(makeCheck({
      id: 'metadata.twitter.incomplete',
      category: 'metadata',
      title: 'تگ‌های Twitter Card ناقص‌اند',
      status: 'warning',
      severity: 'low',
      description: 'Twitter Card وجود دارد اما برخی تگ‌های ضروری آن تنظیم نشده است.',
      evidence: insight.twitter.missing,
      recommendation: 'twitter:card، twitter:title و twitter:description را کامل کنید.',
      findingType: 'opportunity',
      location: 'head meta[name^="twitter:"]',
      weight: 1,
    }));
  }

  if (!page.charset) {
    checks.push(makeCheck({
      id: 'metadata.charset.missing',
      category: 'metadata',
      title: 'Charset مشخص نیست',
      status: 'warning',
      severity: 'low',
      description: 'charset سند قابل خواندن نبود؛ نبود charset صریح می‌تواند باعث نمایش نادرست کاراکترها شود.',
      evidence: ['meta[charset] و document.characterSet در دسترس نبود.'],
      recommendation: 'در ابتدای head تگ <meta charset="utf-8"> را قرار دهید.',
      findingType: 'risk',
      location: 'head',
      weight: 1,
    }));
  }

  if (insight.viewport.valid === false) {
    checks.push(makeCheck({
      id: 'metadata.viewport.quality',
      category: 'metadata',
      title: 'تنظیمات Viewport محدودکننده است',
      status: 'warning',
      severity: 'medium',
      description: 'viewport از بزرگ‌نمایی کاربر جلوگیری می‌کند یا عرض دستگاه را تنظیم نکرده است؛ این برای دسترسی‌پذیری و تجربهٔ موبایل نامناسب است.',
      evidence: [page.viewport ?? ''],
      recommendation: 'از content="width=device-width, initial-scale=1" استفاده کنید و محدودیت zoom را بردارید.',
      findingType: 'verified',
      location: 'meta[name="viewport"]',
      docs: ['https://web.dev/articles/responsive-web-design-basics'],
      weight: 2,
    }));
  }

  if (insight.url.hasSpaces || insight.url.hasUnderscore) {
    const issues: string[] = [];
    if (insight.url.hasSpaces) issues.push('URL دارای فاصله یا %20 است.');
    if (insight.url.hasUnderscore) issues.push('مسیر URL از زیرخط (_) استفاده می‌کند.');
    checks.push(makeCheck({
      id: 'metadata.url.structure',
      category: 'metadata',
      title: 'ساختار URL قابل بهبود است',
      status: 'warning',
      severity: 'low',
      description: 'URL صفحه از الگوهای خواناتر (خط تیره، بدون فاصله) پیروی نمی‌کند.',
      evidence: issues,
      recommendation: 'برای مسیرها از کلمات خط‌تیره‌دار و حروف کوچک استفاده کنید.',
      findingType: 'opportunity',
      location: 'location.href',
      weight: 1,
    }));
  } else if (insight.url.length > 115) {
    checks.push(makeCheck({
      id: 'metadata.url.length',
      category: 'metadata',
      title: 'URL بسیار طولانی است',
      status: 'warning',
      severity: 'low',
      description: `طول URL ${insight.url.length} نویسه است؛ URLهای کوتاه‌تر خواناتر و قابل اشتراک‌گذاری‌ترند.`,
      evidence: [page.url],
      recommendation: 'پارامترهای غیرضروری را حذف و مسیر را کوتاه‌تر کنید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (alignment && alignment.ratio < 0.34 && titleLength > 0) {
    checks.push(makeCheck({
      id: 'metadata.content.alignment',
      category: 'metadata',
      title: 'عنوان با محتوای صفحه هم‌خوانی کمی دارد',
      status: 'warning',
      severity: 'medium',
      description: 'بخش زیادی از واژه‌های معنادار عنوان در متن قابل مشاهده صفحه دیده نمی‌شود؛ ممکن است عنوان وعده‌ای بدهد که محتوا آن را پوشش نمی‌دهد.',
      evidence: [
        `نسبت واژه‌های مشترک: ${Math.round(alignment.ratio * 100)}٪`,
        ...alignment.missing.slice(0, 5).map((w) => `واژهٔ غایب در متن: ${w}`),
      ],
      recommendation: 'عنوان را با موضوع اصلی متن هم‌خوان کنید یا محتوای متناسب با عنوان اضافه کنید.',
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      location: 'head > title',
      weight: 1,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'metadata.summary',
      category: 'metadata',
      title: 'متادیتای صفحه کامل و سازگار است',
      status: 'pass',
      severity: 'info',
      description: 'عنوان، توضیحات، canonical، robots، Open Graph و Twitter Card در وضعیت قابل قبولی قرار دارند.',
      evidence: [
        `عنوان: ${titleLength} نویسه`,
        `توضیحات: ${descriptionLength} نویسه`,
        `Open Graph: ${ogKeys.length} تگ`,
        `Twitter: ${twKeys.length} تگ`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
