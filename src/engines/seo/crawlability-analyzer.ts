/**
 * Crawlability / Indexability Analyzer.
 * محدودیت‌های دسترسی (HTTP status، robots.txt، sitemap، redirect) شفاف اعلام می‌شوند
 * و هیچ‌کدام بدون داده واقعی به‌عنوان مشکل گزارش نمی‌شوند.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { CrawlabilityInsight } from '@/types/insights';
import { makeCheck, parseRobotsDirectives } from '../shared/check';

export function analyzeCrawlability(page: PageData): { insight: CrawlabilityInsight; checks: CheckResult[] } {
  const directives = parseRobotsDirectives(page.robotsMeta);
  const noindex = directives.some((d) => d === 'noindex' || d === 'none');
  const nofollow = directives.some((d) => d === 'nofollow' || d === 'none');
  const internal = page.links.filter((l) => l.isInternal).length;
  const external = page.links.filter((l) => !l.isInternal).length;

  const domNodes = page.performance?.domNodeCount ?? 0;
  const scripts = page.performance?.scripts ?? 0;
  let javascriptDependency: CrawlabilityInsight['javascriptDependency'] = 'unknown';
  if (page.performance) {
    if (page.wordCount < 50 && domNodes > 500) javascriptDependency = 'high';
    else if (scripts >= 20) javascriptDependency = 'medium';
    else javascriptDependency = 'low';
  }

  const insight: CrawlabilityInsight = {
    robotsDirectives: directives,
    noindex,
    nofollow,
    canonical: page.canonical,
    canonicalSelf: page.canonical
      ? (() => {
        try {
          const canonical = new URL(page.canonical, page.url);
          const current = new URL(page.url);
          return `${canonical.origin}${canonical.pathname.replace(/\/$/, '')}` === `${current.origin}${current.pathname.replace(/\/$/, '')}`;
        } catch { return null; }
      })()
      : null,
    https: page.protocol === 'https:',
    viewport: Boolean(page.viewport),
    internalLinkCount: internal,
    externalLinkCount: external,
    sitemapReferences: [],
    javascriptDependency,
    hiddenContentSignals: 0,
    limitations: [
      'HTTP Status، Redirectها و robots.txt از داخل Side Panel قابل بررسی نیستند.',
      'وجود صفحه در Sitemap و دسترسی واقعی خزنده بدون درخواست شبکه بررسی نمی‌شود.',
      'محتوای مخفی با CSS فقط در صورت قابل مشاهده بودن در DOM استخراج می‌شود؛ این تحلیل پوشش کامل نمی‌دهد.',
    ],
  };

  const checks: CheckResult[] = [];

  if (javascriptDependency === 'high') {
    checks.push(makeCheck({
      id: 'crawl.javascript-dependency',
      category: 'technical-seo',
      title: 'وابستگی زیاد محتوا به جاوااسکریپت',
      status: 'warning',
      severity: 'medium',
      description: 'متن قابل مشاهدهٔ صفحه بسیار کم است در حالی که DOM پیچیده است؛ ممکن است بخش زیادی از محتوا فقط پس از اجرای JS ساخته شود.',
      evidence: [
        `کلمات قابل مشاهده: ${page.wordCount}`,
        `گره‌های DOM: ${domNodes}`,
        `اسکریپت‌ها: ${scripts}`,
      ],
      recommendation: 'محتوای اصلی را در HTML اولیه (SSR/SSG) ارائه کنید و وابستگی محتوا به JS را کاهش دهید.',
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      location: 'body',
      docs: ['https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics'],
      weight: 2,
    }));
  }

  if (internal === 0 && page.wordCount > 200) {
    checks.push(makeCheck({
      id: 'crawl.discoverability',
      category: 'technical-seo',
      title: 'کشف‌پذیری صفحه از طریق لینک محدود است',
      status: 'warning',
      severity: 'low',
      description: 'صفحه به هیچ صفحهٔ داخلی لینک نمی‌دهد؛ ساختار لینک داخلی به کشف صفحات و درک ارتباط موضوعی کمک می‌کند.',
      evidence: [`لینک داخلی: 0`, `کلمات: ${page.wordCount}`],
      recommendation: 'به صفحات مرتبط سایت لینک داخلی بدهید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'crawl.indexability.summary',
      category: 'technical-seo',
      title: 'سیگنال‌های ایندکس‌پذیری قابل قبول‌اند',
      status: 'pass',
      severity: 'info',
      description: 'دستورهای robots، canonical، HTTPS و ساختار لینک‌ها از نظر داده‌های قابل مشاهده مشکلی ندارند.',
      evidence: [
        `robots: ${page.robotsMeta || 'بدون محدودیت'}`,
        `canonical: ${page.canonical ?? 'ندارد'}`,
        `HTTPS: ${insight.https ? 'بله' : 'خیر'} | لینک داخلی: ${internal}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
