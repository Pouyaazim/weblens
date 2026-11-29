/**
 * Search Signals — خلاصهٔ شفاف سیگنال‌های قابل مشاهده.
 *
 * قواعد:
 * - هیچ وزن یا فرمول رتبه‌بندی ساخته نمی‌شود.
 * - هر سیگنال فقط از داده واقعی صفحه ساخته می‌شود و محدودیت آن ذکر می‌شود.
 * - سیگنال «unknown» یعنی داده کافی برای قضاوت وجود ندارد.
 */
import type { PageData } from '@/types/page';
import type { ContentInsight, GeoInsight, MetadataInsight, PerformanceInsight, SearchSignal, SearchSignalsInsight, StructuredDataInsight } from '@/types/insights';

interface Input {
  page: PageData;
  metadata: MetadataInsight;
  content: ContentInsight;
  geo: GeoInsight;
  structuredData: StructuredDataInsight;
  performance: PerformanceInsight;
  issueCount: number;
}

function status(ok: boolean | null, partial = false): SearchSignal['status'] {
  if (ok === null) return 'unknown';
  if (ok) return 'strong';
  return partial ? 'fair' : 'weak';
}

export function buildSearchSignals(input: Input): SearchSignalsInsight {
  const { page, metadata, content, geo, structuredData, performance } = input;
  const metrics = content.metrics;
  const signals: SearchSignal[] = [
    {
      id: 'relevance',
      label: 'ارتباط موضوعی (Relevance)',
      status: status(metrics.titleAlignmentRatio === null ? null : metrics.titleAlignmentRatio >= 0.5, (metrics.titleAlignmentRatio ?? 0) >= 0.3),
      evidence: [
        `هم‌خوانی عنوان و متن: ${metrics.titleAlignmentRatio === null ? 'نامشخص' : `${Math.round(metrics.titleAlignmentRatio * 100)}٪`}`,
        `Intent تشخیص‌داده‌شده: ${content.intent.primary}`,
      ],
      measured: true,
      limitation: 'ارتباط با عبارت جست‌وجوی واقعی کاربر اندازه‌گیری نمی‌شود؛ فقط هم‌خوانی داخلی صفحه بررسی شده است.',
    },
    {
      id: 'content-quality',
      label: 'کیفیت و سودمندی محتوا',
      status: status(metrics.specificSentenceRatio >= 0.2 && metrics.wordCount >= 300, metrics.specificSentenceRatio >= 0.12),
      evidence: [
        `جمله‌های دارای داده/مثال: ${Math.round(metrics.specificSentenceRatio * 100)}٪`,
        `ارجاع خارجی: ${metrics.externalReferenceCount}`,
        `نویسنده: ${metrics.hasAuthor ? 'مشخص' : 'نامشخص'}`,
      ],
      measured: true,
      limitation: 'کیفیت و اصالت محتوا به‌طور کامل با قواعد متنی قابل اثبات نیست.',
    },
    {
      id: 'technical-accessibility',
      label: 'دسترسی فنی و ایندکس‌پذیری',
      status: status(!metadata.robots.noindex && page.protocol === 'https:' && Boolean(page.viewport), false),
      evidence: [
        `noindex: ${metadata.robots.noindex ? 'دارد' : 'ندارد'}`,
        `HTTPS: ${page.protocol === 'https:' ? 'بله' : 'خیر'}`,
        `viewport: ${page.viewport ? 'دارد' : 'ندارد'}`,
        `canonical: ${metadata.canonical.value ?? 'ندارد'}`,
      ],
      measured: true,
      limitation: 'HTTP Status، Redirect و robots.txt از داخل افزونه بررسی نمی‌شوند.',
    },
    {
      id: 'structured-data',
      label: 'داده ساختاریافته',
      status: status(structuredData.valid > 0 && structuredData.invalid === 0, structuredData.valid > 0),
      evidence: [
        `بلوک معتبر: ${structuredData.valid} | نامعتبر: ${structuredData.invalid}`,
        `نوع‌ها: ${structuredData.types.join('، ') || 'ندارد'}`,
      ],
      measured: true,
      limitation: 'نمایش Rich Result در نتایج جست‌وجو از داخل افزونه قابل تأیید نیست.',
    },
    {
      id: 'entity-context',
      label: 'زمینهٔ موجودیت (Entity Context)',
      status: status(content.entities.length >= 3, content.entities.length >= 1),
      evidence: [
        `موجودیت‌های شناسایی‌شده: ${content.entities.length}`,
        ...content.entities.slice(0, 3).map((e) => `${e.name} (${e.kind})`),
      ],
      measured: true,
      limitation: 'شناسایی موجودیت بدون گراف دانش بیرونی انجام می‌شود و ممکن است ناقص باشد.',
    },
    {
      id: 'freshness',
      label: 'تازگی محتوا',
      status: metrics.hasDates ? status(true) : 'unknown',
      evidence: [
        `انتشار: ${page.publishedTime ?? 'نامشخص'}`,
        `به‌روزرسانی: ${page.modifiedTime ?? 'نامشخص'}`,
      ],
      measured: true,
      limitation: 'تازگی فقط از تاریخ‌های اعلام‌شده خوانده می‌شود؛ تاریخ واقعی تغییر محتوا در دسترس نیست.',
    },
    {
      id: 'intent-satisfaction',
      label: 'پاسخ به Intent',
      status: status(content.metrics.questionCount > 0 && (geo.dimensions.find((d) => d.key === 'answerability')?.score ?? 0) >= 50, (geo.dimensions.find((d) => d.key === 'answerability')?.score ?? 0) >= 35),
      evidence: [
        `پرسش‌های شناسایی‌شده: ${metrics.questionCount}`,
        `امتیاز پاسخ‌دهی: ${geo.dimensions.find((d) => d.key === 'answerability')?.score ?? '—'}`,
      ],
      measured: true,
      limitation: 'رضایت واقعی کاربر و نرخ کلیک اندازه‌گیری نمی‌شود.',
    },
    {
      id: 'page-experience',
      label: 'تجربهٔ صفحه (داده اندازه‌گیری‌شده)',
      status: performance.available
        ? status((performance.blockingResources ?? 0) === 0 && (performance.domNodeCount ?? 0) <= 1400, (performance.blockingResources ?? 0) <= 2)
        : 'unknown',
      evidence: performance.available
        ? [
          `DOM: ${performance.domNodeCount}`,
          `منابع blocking: ${performance.blockingResources}`,
          `TTFB: ${performance.ttfbMs ?? '—'}ms`,
        ]
        : ['Performance API در دسترس نبود.'],
      measured: performance.available,
      limitation: 'Core Web Vitals (LCP/CLS/INP) در این افزونه اندازه‌گیری نمی‌شوند.',
    },
    {
      id: 'trust',
      label: 'اعتماد و شفافیت منبع',
      status: status(metrics.hasAuthor && metrics.hasDates, metrics.hasAuthor || metrics.hasDates),
      evidence: [
        `نویسنده: ${metrics.hasAuthor ? 'مشخص' : 'نامشخص'}`,
        `تاریخ: ${metrics.hasDates ? 'مشخص' : 'نامشخص'}`,
        `ارجاع: ${metrics.externalReferenceCount}`,
      ],
      measured: true,
      limitation: 'اعتبار واقعی نویسنده و ناشر از داخل صفحه قابل اثبات نیست.',
    },
  ];

  return {
    signals,
    disclaimer: 'این سیگنال‌ها از داده قابل مشاهدهٔ صفحه ساخته شده‌اند. هیچ فرمول یا وزن رتبه‌بندی گوگل یا Bing در این تحلیل استفاده نشده و هیچ تضمینی برای رتبه ارائه نمی‌شود.',
  };
}
