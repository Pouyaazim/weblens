/**
 * سرویس ارکستراسیون تحلیل — اجرای همه موتورها روی داده صفحه و تولید نتیجه نهایی.
 * این سرویس مستقل از UI است و قابل تست است.
 *
 * ترتیب اجرا:
 * 1) بررسی‌های پایه (فنی، محتوا، GEO) برای حفظ سازگاری با نسخه‌های قبلی.
 * 2) آنالایزرهای تخصصی که Insight و بررسی‌های تکمیلی تولید می‌کنند.
 * 3) یکپارچه‌سازی یافته‌ها، اولویت‌بندی و پوشش تحلیل.
 */
import type { PageData } from '@/types/page';
import type { AnalysisResult, CheckResult } from '@/types/analysis';
import type { PageInsight } from '@/types/insights';
import { runTechnicalSeoChecks } from '@/engines/seo/engine';
import { extractMetadataChecks, excludeMetadataChecks } from '@/engines/seo/metadata';
import { analyzeMetadata } from '@/engines/seo/metadata-analyzer';
import { analyzeHeadings } from '@/engines/seo/heading-analyzer';
import { analyzeLinks } from '@/engines/seo/link-analyzer';
import { analyzeImages } from '@/engines/seo/image-analyzer';
import { analyzeStructuredData } from '@/engines/seo/structured-data-analyzer';
import { analyzeCrawlability } from '@/engines/seo/crawlability-analyzer';
import { analyzePerformance } from '@/engines/seo/performance-analyzer';
import { runContentChecks } from '@/engines/content/engine';
import { analyzeContent } from '@/engines/content/intelligence';
import { runGeoChecks } from '@/engines/geo/engine';
import { analyzeGeoIntelligence } from '@/engines/geo/intelligence';
import { buildSearchSignals } from '@/engines/search-signals/engine';
import { computeScores } from '@/engines/scoring/engine';
import { buildRecommendations, summarizeChecks } from '@/engines/recommendations/engine';
import { buildIssues, buildActionPlan, computeCoverage } from '@/engines/issues/engine';
import { generateId } from '@/utils/id';
import { analyzeEvidence } from '@/engines/v2/report';

export const ENGINE_VERSION = '2.0.0';

/** حذف بررسی‌های تکراری با ادغام شواهد و حفظ مهم‌ترین مورد. */
function dedupeChecks(checks: CheckResult[]): CheckResult[] {
  const map = new Map<string, CheckResult>();
  for (const check of checks) {
    const existing = map.get(check.id);
    if (!existing) {
      map.set(check.id, check);
      continue;
    }
    const statusRank = { fail: 3, warning: 2, pass: 1, 'not-applicable': 0 } as const;
    const winner = statusRank[check.status] > statusRank[existing.status] ? check : existing;
    map.set(check.id, {
      ...winner,
      evidence: [...new Set([...existing.evidence, ...check.evidence])],
    });
  }
  return [...map.values()];
}

export function analyzePage(page: PageData, robotsText?: string, sitemapText?: string): AnalysisResult {
  // ۱) بررسی‌های پایه
  const seoChecks = runTechnicalSeoChecks(page);
  const metadataChecks = extractMetadataChecks(seoChecks);
  const technicalChecks = excludeMetadataChecks(seoChecks);

  // ۲) آنالایزرهای تخصصی
  const metadata = analyzeMetadata(page);
  const headings = analyzeHeadings(page);
  const links = analyzeLinks(page);
  const images = analyzeImages(page);
  const structuredData = analyzeStructuredData(page);
  const crawlability = analyzeCrawlability(page);
  const performance = analyzePerformance(page);
  const content = analyzeContent(page);
  const geo = analyzeGeoIntelligence(page, content.insight);

  const checks = dedupeChecks([
    ...technicalChecks,
    ...metadataChecks,
    ...runContentChecks(page),
    ...runGeoChecks(page),
    ...metadata.checks,
    ...headings.checks,
    ...links.checks,
    ...images.checks,
    ...structuredData.checks,
    ...crawlability.checks,
    ...performance.checks,
    ...content.checks,
    ...geo.checks,
  ]);

  const issues = buildIssues(checks);
  const searchSignals = buildSearchSignals({
    page,
    metadata: metadata.insight,
    content: content.insight,
    geo: geo.insight,
    structuredData: structuredData.insight,
    performance: performance.insight,
    issueCount: issues.length,
  });

  const insight: PageInsight = {
    metadata: metadata.insight,
    headings: headings.insight,
    links: links.insight,
    images: images.insight,
    structuredData: structuredData.insight,
    performance: performance.insight,
    crawlability: crawlability.insight,
    content: content.insight,
    geo: geo.insight,
    searchSignals,
  };

  const limitations = [...new Set([
    'HTTP status، Redirectها و robots.txt از داخل افزونه بررسی نمی‌شوند.',
    'Core Web Vitals (LCP، CLS، INP) اندازه‌گیری نمی‌شوند و هیچ عددی برای آن‌ها گزارش نمی‌شود.',
    'نمایش Rich Results و رتبه در نتایج جست‌وجو از داخل افزونه قابل تأیید نیست.',
    'بازیابی یا استناد صفحه توسط ChatGPT، Gemini، Claude یا Perplexity قابل مشاهده نیست.',
    'فقط DOM رندرشدهٔ صفحهٔ فعلی بررسی می‌شود؛ محتوای پشت ورود یا تعامل کاربر دیده نمی‌شود.',
    'وضعیت HTTP لینک‌ها بررسی نمی‌شود؛ هیچ لینک شکسته‌ای بدون تأیید واقعی گزارش نمی‌شود.',
    ...(page.truncated ? ['صفحه بسیار بزرگ بود و متن استخراج‌شده قطع شد.'] : []),
    ...geo.insight.limitations,
    ...content.insight.limitations,
    ...performance.insight.notes,
  ])];

  return {
    algorithmVersion: 'V1',
    evidenceReport: analyzeEvidence(page, robotsText, sitemapText),
    id: generateId('analysis'),
    url: page.url,
    title: page.title || page.url,
    analyzedAt: new Date().toISOString(),
    page,
    checks,
    scores: computeScores(checks),
    recommendations: buildRecommendations(checks),
    summary: summarizeChecks(checks),
    issues,
    actionPlan: buildActionPlan(issues),
    insight,
    coverage: computeCoverage(checks),
    limitations,
    engineVersion: ENGINE_VERSION,
  };
}

export { dedupeChecks };
