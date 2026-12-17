/**
 * Report Builder — ساخت ساختار گزارش از نتیجهٔ تحلیل واقعی.
 * هر بخش فقط از داده موجود ساخته می‌شود و محدودیت‌ها صریح اعلام می‌شوند.
 */
import type { AnalysisResult } from '@/types/analysis';
import { INTENT_FA } from '@/engines/content/intelligence';

export interface ReportSection {
  id: string;
  title: string;
  status: 'pass' | 'attention' | 'unknown';
  summary: string;
  items: string[];
}

export interface BuiltReport {
  generatedAt: string;
  url: string;
  title: string;
  overall: number;
  sections: ReportSection[];
  limitations: string[];
}

export function buildReport(result: AnalysisResult): BuiltReport {
  const { insight, scores, issues, summary, coverage } = result;
  const sections: ReportSection[] = [];

  sections.push({
    id: 'executive',
    title: 'خلاصهٔ مدیریتی',
    status: issues.length > 0 ? 'attention' : 'pass',
    summary: `امتیاز کلی ${scores.overall} از ۱۰۰ · ${issues.length} یافتهٔ قابل اقدام · ${summary.passed} بررسی موفق.`,
    items: [
      `سئوی فنی: ${scores.technicalSeo} | محتوا: ${scores.contentQuality} | GEO: ${scores.geoReadiness} | متادیتا: ${scores.metadata}`,
      `Intent تشخیص‌داده‌شده: ${INTENT_FA[insight.content.intent.primary]} (اطمینان ${insight.content.intent.confidence})`,
      `پوشش تحلیل: ${coverage.total} بررسی، ${coverage.measured} اندازه‌گیری قطعی، ${coverage.inferential} استنباطی`,
    ],
  });

  sections.push({
    id: 'technical',
    title: 'وضعیت سئوی فنی',
    status: scores.technicalSeo >= 70 ? 'pass' : 'attention',
    summary: `امتیاز فنی ${scores.technicalSeo} از ۱۰۰.`,
    items: [
      `H1: ${insight.headings.h1Count} | H2: ${insight.headings.levelCounts[2]} | خطای ساختار: ${insight.headings.jump ? `پرش از H${insight.headings.jump.from} به H${insight.headings.jump.to}` : 'ندارد'}`,
      `لینک داخلی: ${insight.links.internal} | خارجی: ${insight.links.external} | لینک بدون متن: ${insight.links.emptyAnchor}`,
      `تصاویر: ${insight.images.total} | بدون Alt: ${insight.images.missingAlt} | Alt عمومی: ${insight.images.genericAlt}`,
      `Canonical خودارجاع: ${insight.metadata.canonical.selfReferencing === null ? 'نامشخص' : insight.metadata.canonical.selfReferencing ? 'بله' : 'خیر'}`,
    ],
  });

  sections.push({
    id: 'content',
    title: 'تحلیل محتوا و معناشناسی',
    status: scores.contentQuality >= 70 ? 'pass' : 'attention',
    summary: `امتیاز محتوا ${scores.contentQuality} از ۱۰۰ · ${insight.content.metrics.wordCount} کلمه.`,
    items: [
      `تنوع واژگان: ${Math.round(insight.content.metrics.uniqueWordRatio * 100)}٪ | جمله‌های مشخص: ${Math.round(insight.content.metrics.specificSentenceRatio * 100)}٪ | تکرار: ${Math.round(insight.content.metrics.redundancyRatio * 100)}٪`,
      `موجودیت‌ها: ${insight.content.entities.slice(0, 5).map((e) => e.name).join('، ') || 'نامشخص'}`,
      ...insight.content.gaps.slice(0, 5).map((g) => `شکاف: ${g}`),
    ],
  });

  sections.push({
    id: 'signals',
    title: 'سیگنال‌های جست‌وجو',
    status: 'unknown',
    summary: insight.searchSignals.disclaimer,
    items: insight.searchSignals.signals.map((s) => `${s.label}: ${SIGNAL_FA[s.status]}${s.measured ? '' : ' (داده کافی نیست)'}`),
  });

  sections.push({
    id: 'geo',
    title: 'آمادگی GEO',
    status: insight.geo.readiness >= 70 ? 'pass' : 'attention',
    summary: `امتیاز آمادگی GEO ${insight.geo.readiness} از ۱۰۰ (میانگین ${insight.geo.dimensions.length} بُعد).`,
    items: [
      ...insight.geo.dimensions.map((d) => `${d.label}: ${d.score}`),
      'توجه: این امتیاز معیار رسمی هیچ موتور جست‌وجو یا مدل AI نیست و تضمین Citation نمی‌دهد.',
    ],
  });

  sections.push({
    id: 'structured-data',
    title: 'داده ساختاریافته',
    status: insight.structuredData.invalid > 0 ? 'attention' : insight.structuredData.valid > 0 ? 'pass' : 'unknown',
    summary: `${insight.structuredData.blocks} بلوک JSON-LD، ${insight.structuredData.valid} معتبر، ${insight.structuredData.invalid} نامعتبر.`,
    items: [
      `نوع‌ها: ${insight.structuredData.types.join('، ') || 'ندارد'}`,
      `Microdata: ${insight.structuredData.microdata.items} آیتم | RDFa: ${insight.structuredData.rdfa.length} نوع`,
      ...insight.structuredData.inconsistencies,
    ],
  });

  sections.push({
    id: 'performance',
    title: 'عملکرد اندازه‌گیری‌شده',
    status: insight.performance.available ? 'pass' : 'unknown',
    summary: insight.performance.available
      ? `DOM ${insight.performance.domNodeCount} گره · ${insight.performance.resourceCount} منبع · TTFB ${insight.performance.ttfbMs ?? '—'}ms.`
      : 'Performance API در دسترس نبود؛ هیچ عدد عملکردی گزارش نمی‌شود.',
    items: insight.performance.available
      ? [
        `منابع blocking: ${insight.performance.blockingResources}`,
        `منابع کند (> ۵۰۰ms): ${insight.performance.slowResources}`,
        'Core Web Vitals در این افزونه اندازه‌گیری نمی‌شود.',
      ]
      : ['برای اندازه‌گیری، صفحه را رفرش و دوباره تحلیل کنید.'],
  });

  const bySeverity = (['critical', 'high', 'medium', 'low', 'info'] as const)
    .map((sev) => {
      const items = issues.filter((i) => i.severity === sev);
      return items.length > 0 ? `${SEVERITY_FA[sev]}: ${items.length} مورد` : null;
    })
    .filter((x): x is string => Boolean(x));
  sections.push({
    id: 'issues',
    title: 'مشکلات دسته‌بندی‌شده بر اساس Severity',
    status: issues.length > 0 ? 'attention' : 'pass',
    summary: issues.length > 0 ? bySeverity.join(' · ') : 'یافتهٔ قابل اقدامی ثبت نشده است.',
    items: issues.slice(0, 12).map((i) => `[${SEVERITY_FA[i.severity]}/${CONFIDENCE_FA[i.confidence]}] ${i.title}: ${i.recommendation}`),
  });

  sections.push({
    id: 'strengths',
    title: 'نقاط قوت و فرصت‌ها',
    status: 'pass',
    summary: `${insight.content.strengths.length} نقطهٔ قوت و ${insight.content.gaps.length} فرصت شناسایی شد.`,
    items: [
      ...insight.content.strengths.map((s) => `قوت: ${s}`),
      ...insight.content.gaps.slice(0, 5).map((g) => `فرصت: ${g}`),
    ],
  });

  sections.push({
    id: 'action-plan',
    title: 'برنامهٔ اقدام',
    status: result.actionPlan.length > 0 ? 'attention' : 'pass',
    summary: result.actionPlan.map((g) => `${g.title}: ${g.items.length}`).join(' · ') || 'اقدامی لازم نیست.',
    items: result.actionPlan.flatMap((g) => [
      `— ${g.title} —`,
      ...g.items.slice(0, 5).map((i) => `${i.title} → ${i.action}`),
    ]),
  });

  sections.push({
    id: 'limitations',
    title: 'محدودیت‌ها و اطمینان',
    status: 'unknown',
    summary: 'تحلیل فقط بر داده‌های قابل مشاهدهٔ صفحه استوار است.',
    items: [
      `confidence: ${Object.entries(coverage.byConfidence).map(([k, v]) => `${CONFIDENCE_FA[k as keyof typeof CONFIDENCE_FA]}: ${v}`).join(' | ')}`,
      ...result.limitations,
    ],
  });

  return {
    generatedAt: new Date().toISOString(),
    url: result.url,
    title: result.title,
    overall: scores.overall,
    sections,
    limitations: result.limitations,
  };
}

const SEVERITY_FA = { critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'پایین', info: 'اطلاع‌رسانی' } as const;
const CONFIDENCE_FA = { high: 'اطمینان بالا', medium: 'اطمینان متوسط', low: 'اطمینان کم' } as const;
const SIGNAL_FA = { strong: 'قوی', fair: 'متوسط', weak: 'ضعیف', unknown: 'نامشخص' } as const;
