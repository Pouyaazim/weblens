/**
 * Performance Analyzer — فقط بر پایهٔ اندازه‌گیری واقعی Performance API.
 * اگر داده‌ای موجود نباشد، «غیرقابل اندازه‌گیری» گزارش می‌شود؛ هیچ LCP/CLS/INP ساختگی تولید نمی‌شود.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { PerformanceInsight } from '@/types/insights';
import { makeCheck } from '../shared/check';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function analyzePerformance(page: PageData): { insight: PerformanceInsight; checks: CheckResult[] } {
  const perf = page.performance ?? null;
  const insight: PerformanceInsight = {
    available: Boolean(perf),
    source: perf ? 'performance-api' : 'unavailable',
    domNodeCount: perf?.domNodeCount ?? null,
    resourceCount: perf?.resourceCount ?? null,
    transferBytes: perf?.transferBytes ?? null,
    blockingResources: perf?.blockingResources ?? null,
    slowResources: perf?.slowResources ?? null,
    scripts: perf?.scripts ?? null,
    stylesheets: perf?.stylesheets ?? null,
    images: perf?.images ?? null,
    ttfbMs: perf?.ttfbMs ?? null,
    domContentLoadedMs: perf?.domContentLoadedMs ?? null,
    loadMs: perf?.loadMs ?? null,
    notes: [
      'Core Web Vitals (LCP، CLS، INP) از داخل این افزونه اندازه‌گیری نمی‌شوند و در گزارش جعل نمی‌شوند.',
      'transferSize برای منابع کش‌شده ممکن است صفر گزارش شود؛ بنابراین مجموع حجم، حداقل حجم شبکه است.',
      'render-blocking بودن بر اساس renderBlockingStatus مرورگر یا نوع منبع (script/link) تخمین زده می‌شود.',
    ],
  };

  const checks: CheckResult[] = [];

  if (!perf) {
    checks.push(makeCheck({
      id: 'performance.measurement.unavailable',
      category: 'technical-seo',
      title: 'داده عملکرد در دسترس نیست',
      status: 'not-applicable',
      severity: 'info',
      description: 'Performance API در این زمینه پاسخ نداد؛ بنابراین هیچ عدد عملکردی گزارش نمی‌شود.',
      evidence: ['performance.getEntriesByType("resource") در دسترس نبود.'],
      recommendation: 'صفحه را رفرش کنید و دوباره تحلیل بگیرید.',
      findingType: 'informational',
      confidence: 'high',
      weight: 1,
    }));
    return { insight, checks };
  }

  if (perf.domNodeCount > 1400) {
    checks.push(makeCheck({
      id: 'performance.dom-size',
      category: 'technical-seo',
      title: 'حجم DOM بسیار زیاد است',
      status: 'warning',
      severity: 'medium',
      description: `صفحه ${perf.domNodeCount} گره DOM دارد؛ DOM بسیار بزرگ می‌تواند هزینهٔ رندر و حافظه را افزایش دهد.`,
      evidence: [`گره‌های DOM: ${perf.domNodeCount}`],
      recommendation: 'ساختار HTML را ساده کنید و عناصر غیرضروری یا تکراری را حذف کنید.',
      findingType: 'verified',
      confidence: 'high',
      location: 'document',
      docs: ['https://developer.chrome.com/docs/lighthouse/performance/dom-size'],
      weight: 2,
    }));
  }

  if (perf.blockingResources > 0) {
    checks.push(makeCheck({
      id: 'performance.render-blocking',
      category: 'technical-seo',
      title: 'منابع Render-Blocking وجود دارد',
      status: 'warning',
      severity: 'medium',
      description: `${perf.blockingResources} منبع (اسکریپت/استایل) به‌عنوان render-blocking شناسایی شد؛ این منابع می‌توانند نمایش اولیه را به تأخیر بیندازند.`,
      evidence: [
        `منابع blocking: ${perf.blockingResources}`,
        `اسکریپت‌ها: ${perf.scripts} | استایل‌ها: ${perf.stylesheets}`,
      ],
      recommendation: 'اسکریپت‌های غیرحیاتی را defer/async کنید و CSS حیاتی را درون‌خطی قرار دهید.',
      findingType: 'verified',
      confidence: 'medium',
      location: 'head',
      docs: ['https://web.dev/articles/render-blocking-resources'],
      weight: 2,
    }));
  }

  if (perf.transferBytes > 3 * 1024 * 1024) {
    checks.push(makeCheck({
      id: 'performance.payload',
      category: 'technical-seo',
      title: 'حجم منابع بارگذاری‌شده زیاد است',
      status: 'warning',
      severity: 'medium',
      description: `مجموع انتقال اندازه‌گیری‌شده ${formatBytes(perf.transferBytes)} است؛ حجم زیاد می‌تواند زمان بارگذاری را افزایش دهد.`,
      evidence: [
        `حجم انتقال: ${formatBytes(perf.transferBytes)}`,
        `تعداد منابع: ${perf.resourceCount}`,
      ],
      recommendation: 'تصاویر و فایل‌های JS/CSS را فشرده و بهینه کنید.',
      findingType: 'verified',
      confidence: 'medium',
      weight: 1,
    }));
  }

  if (perf.slowResources > 5) {
    checks.push(makeCheck({
      id: 'performance.slow-resources',
      category: 'technical-seo',
      title: 'منابع کند در صفحه',
      status: 'warning',
      severity: 'low',
      description: `${perf.slowResources} منبع بیش از ۵۰۰ میلی‌ثانیه زمان بارگذاری داشته‌اند.`,
      evidence: [`منابع کند (> ۵۰۰ms): ${perf.slowResources}`, `کل منابع: ${perf.resourceCount}`],
      recommendation: 'منابع کند را شناسایی و کش یا CDN را برای آن‌ها فعال کنید.',
      findingType: 'verified',
      weight: 1,
    }));
  }

  if (perf.ttfbMs !== null && perf.ttfbMs > 800) {
    checks.push(makeCheck({
      id: 'performance.ttfb',
      category: 'technical-seo',
      title: 'TTFB بالا',
      status: 'warning',
      severity: 'medium',
      description: `زمان تا اولین بایت ${perf.ttfbMs} میلی‌ثانیه اندازه‌گیری شد؛ TTFB بالا می‌تواند شروع نمایش را به تأخیر بیندازد.`,
      evidence: [`TTFB: ${perf.ttfbMs}ms`],
      recommendation: 'کش سمت سرور، CDN و زمان پاسخ پایگاه‌داده را بررسی کنید.',
      findingType: 'verified',
      confidence: 'medium',
      location: 'navigation',
      docs: ['https://web.dev/articles/ttfb'],
      weight: 1,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'performance.summary',
      category: 'technical-seo',
      title: 'سیگنال‌های عملکرد اندازه‌گیری‌شده مناسب‌اند',
      status: 'pass',
      severity: 'info',
      description: 'داده‌های واقعی Performance API مشکل مشخصی در حجم DOM، منابع blocking، حجم انتقال و TTFB نشان نمی‌دهند.',
      evidence: [
        `DOM: ${perf.domNodeCount} | منابع: ${perf.resourceCount}`,
        `حجم انتقال: ${formatBytes(perf.transferBytes)}`,
        `TTFB: ${perf.ttfbMs ?? '—'}ms | blocking: ${perf.blockingResources}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
