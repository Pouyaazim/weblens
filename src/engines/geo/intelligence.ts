/**
 * GEO Intelligence — ارزیابی آمادگی محتوا برای بازیابی، Grounding و استناد توسط سیستم‌های AI.
 *
 * روش امتیاز: هر بُعد از چند سیگنال قطعی ساخته می‌شود؛ امتیاز = درصد سیگنال‌های برقرار.
 * امتیاز نهایی = میانگین سادهٔ همان ابعاد. این معیار داخلی WebLens است،
 * معیار رسمی هیچ موتور جست‌وجو یا مدل زبانی نیست و هیچ تضمینی برای Citation ارائه نمی‌دهد.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { ContentInsight, GeoDimension, GeoInsight } from '@/types/insights';
import { makeCheck } from '../shared/check';
import { normalizePersian, extractQuestions } from '@/utils/text';

const GEO_METHOD = 'هر بُعد از سیگنال‌های قابل اندازه‌گیری صفحه ساخته می‌شود: امتیاز بُعد = (تعداد سیگنال‌های برقرار ÷ تعداد سیگنال‌ها) × ۱۰۰. امتیاز آمادگی = میانگین سادهٔ ابعاد. این معیار داخلی است و اعتبار تجربی برای Citation ندارد.';

function dimension(
  key: GeoDimension['key'],
  label: string,
  signals: Array<{ label: string; ok: boolean; detail: string }>,
): GeoDimension {
  const passed = signals.filter((s) => s.ok);
  return {
    key,
    label,
    score: Math.round((passed.length / Math.max(1, signals.length)) * 100),
    evidence: signals.map((s) => `${s.ok ? '✓' : '✗'} ${s.label}: ${s.detail}`),
    limitations: [],
    measured: true,
  };
}

export function analyzeGeoIntelligence(page: PageData, content: ContentInsight): { insight: GeoInsight; checks: CheckResult[] } {
  const metrics = content.metrics;
  const hasFaqSchema = page.jsonLd.some((j) => j.types.includes('FAQPage'));
  const hasEntitySchema = page.jsonLd.some((j) => j.types.some((t) => ['Organization', 'Person', 'Product', 'LocalBusiness'].includes(t)));
  const hasAnswerHeadings = page.headings.some((h) => /[?؟]\s*$/.test(h.text));
  const questions = extractQuestions(page.visibleText);
  const h1 = page.headings.find((h) => h.level === 1)?.text ?? page.title;
  const h1Mentions = h1 ? (normalizePersian(page.visibleText).split(normalizePersian(h1)).length - 1) : 0;
  const directIntro = page.paragraphs.slice(0, 3).some((p) => p.wordCount >= 20 && p.wordCount <= 90);
  const semantics = page.semantics;
  const hasSourceWords = /(منبع|مرجع|مطالعه|گزارش|آمار|source|reference|study|report)/i.test(page.visibleText);
  const wordCount = metrics.wordCount;
  const structured = metrics.hasLists || metrics.hasTables;
  const schemaTypes = page.jsonLd.flatMap((j) => j.types);
  const specific = metrics.specificSentenceRatio;

  const dimensions: GeoDimension[] = [
    dimension('extractability', 'قابلیت استخراج (Extractability)', [
      { label: 'پاراگراف‌های خوانا', ok: metrics.paragraphCount >= 2, detail: `${metrics.paragraphCount} پاراگراف` },
      { label: 'جمله‌های دارای داده/تعریف', ok: specific >= 0.2, detail: `${Math.round(specific * 100)}٪` },
      { label: 'ساختار لیست/جدول', ok: structured, detail: structured ? 'موجود' : 'یافت نشد' },
      { label: 'داده ساختاریافته', ok: schemaTypes.length > 0, detail: schemaTypes.join('، ') || 'ندارد' },
    ]),
    dimension('answerability', 'پاسخ‌دهی (Answerability)', [
      { label: 'پاراگراف پاسخ مستقیم', ok: directIntro, detail: directIntro ? 'در ابتدای صفحه' : 'یافت نشد' },
      { label: 'پرسش‌های مشخص', ok: questions.length >= 2, detail: `${questions.length} پرسش` },
      { label: 'Schema پرسش‌وپاسخ', ok: hasFaqSchema, detail: hasFaqSchema ? 'FAQPage' : 'ندارد' },
      { label: 'عنوان‌های پرسشی', ok: hasAnswerHeadings, detail: hasAnswerHeadings ? 'موجود' : 'ندارد' },
    ]),
    dimension('entity-clarity', 'وضوح موجودیت (Entity Clarity)', [
      { label: 'موجودیت اصلی مشخص', ok: Boolean(h1), detail: h1 || 'ندارد' },
      { label: 'تکرار موجودیت در متن', ok: h1Mentions >= 2, detail: `${h1Mentions} اشاره` },
      { label: 'موجودیت‌های کلیدی', ok: content.entities.length >= 2, detail: `${content.entities.length} موجودیت` },
      { label: 'Schema موجودیت', ok: hasEntitySchema, detail: hasEntitySchema ? 'موجود' : 'ندارد' },
    ]),
    dimension('citation-readiness', 'آمادگی استناد (Citation Readiness)', [
      { label: 'ارجاع خارجی', ok: metrics.externalReferenceCount >= 2, detail: `${metrics.externalReferenceCount} لینک` },
      { label: 'اشاره به منابع', ok: hasSourceWords, detail: hasSourceWords ? 'موجود' : 'ندارد' },
      { label: 'نویسنده', ok: metrics.hasAuthor, detail: metrics.hasAuthor ? 'مشخص' : 'ندارد' },
      { label: 'تاریخ انتشار/به‌روزرسانی', ok: metrics.hasDates, detail: metrics.hasDates ? 'مشخص' : 'ندارد' },
    ]),
    dimension('content-quality', 'کیفیت محتوا برای بازیابی AI', [
      { label: 'حجم کافی', ok: wordCount >= 300, detail: `${wordCount} کلمه` },
      { label: 'تنوع واژگان', ok: metrics.uniqueWordRatio >= 0.3, detail: `${Math.round(metrics.uniqueWordRatio * 100)}٪` },
      { label: 'ویژگی و جزئیات', ok: specific >= 0.2, detail: `${Math.round(specific * 100)}٪` },
      { label: 'تکرار کم', ok: metrics.redundancyRatio <= 0.1, detail: `${Math.round(metrics.redundancyRatio * 100)}٪` },
    ]),
    dimension('machine-readability', 'خوانایی برای ماشین (Machine Readability)', [
      { label: 'زمینهٔ معنایی HTML', ok: Boolean(semantics?.main || semantics?.article), detail: semantics ? `main: ${semantics.main} | article: ${semantics.article}` : 'داده ندارد' },
      { label: 'ساختار هدینگ', ok: metrics.h2Count > 0, detail: `${metrics.h2Count} H2` },
      { label: 'لیست/جدول', ok: structured, detail: structured ? 'موجود' : 'ندارد' },
      { label: 'زبان و charset', ok: Boolean(page.lang && page.charset), detail: `${page.lang || '—'} / ${page.charset || '—'}` },
    ]),
  ];

  const limitations = [
    'هیچ تضمینی برای Citation یا نمایش این صفحه در پاسخ‌های سیستم‌های AI وجود ندارد.',
    'هیچ سیستمی از داخل افزونه قابل مشاهده نیست که این صفحه واقعاً توسط ChatGPT، Gemini، Claude یا Perplexity بازیابی یا استناد شود.',
    'GEO یک حوزهٔ در حال تحول است؛ این امتیاز معیار رسمی هیچ ارائه‌دهندهٔ AI نیست.',
    'دسترسی به پاسخ‌های مدل‌ها و سیاست‌های بازیابی آنها از داخل مرورگر ممکن نیست.',
    'محتوای پشت جاوااسکریپت و محتوای نیازمند ورود، در این تحلیل دیده نمی‌شوند.',
  ];

  const readiness = Math.round(dimensions.reduce((s, d) => s + d.score, 0) / dimensions.length);
  const strengths = dimensions.filter((d) => d.score >= 70).map((d) => d.label);
  const weaknesses = dimensions.filter((d) => d.score < 50).map((d) => d.label);

  const checks: CheckResult[] = [];
  for (const dim of dimensions) {
    if (dim.score >= 70) continue;
    const severity = dim.score < 50 ? 'medium' : 'low';
    checks.push(makeCheck({
      id: `geo.dimension.${dim.key}`,
      category: 'geo',
      title: `ضعف در ${dim.label}`,
      status: 'warning',
      severity,
      description: `امتیاز این بُعد ${dim.score} از ۱۰۰ است؛ ${dim.score < 50 ? 'بخش مهمی از' : 'بخشی از'} سیگنال‌های بازیابی محتوا برقرار نیست.`,
      evidence: dim.evidence.filter((e) => e.startsWith('✗')),
      recommendation: GEO_RECOMMENDATIONS[dim.key],
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      whyItMatters: 'ساختار و شفافیت محتوا بر قابلیت استخراج و پاسخ‌دهی سیستم‌های بازیابی اثر دارد.',
      weight: severity === 'medium' ? 2 : 1,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'geo.readiness.summary',
      category: 'geo',
      title: 'آمادگی GEO در وضعیت مناسب است',
      status: 'pass',
      severity: 'info',
      description: `میانگین ابعاد GEO ${readiness} از ۱۰۰ است و هیچ بُعدی زیر آستانهٔ ۷۰ نیست. این به معنی تضمین Citation نیست.`,
      evidence: dimensions.map((d) => `${d.label}: ${d.score}`),
      recommendation: 'اقدامی لازم نیست.',
      findingType: 'informational',
      confidence: 'medium',
      analysisKind: 'inferential',
      weight: 1,
    }));
  }

  return {
    insight: {
      dimensions,
      readiness,
      method: GEO_METHOD,
      limitations,
      strengths,
      weaknesses,
    },
    checks,
  };
}

const GEO_RECOMMENDATIONS: Record<GeoDimension['key'], string> = {
  extractability: 'محتوا را به پاراگراف‌های روشن تقسیم کنید، تعریف‌ها و داده‌های مشخص اضافه کنید و از لیست/جدول برای اطلاعات ساختاریافته استفاده کنید.',
  answerability: 'در ابتدای صفحه پاسخ مستقیم و کوتاه بنویسید، پرسش‌های واقعی مخاطب را به‌صورت H2/H3 بپرسید و پاسخ را زیر همان عنوان ارائه کنید.',
  'entity-clarity': 'نام موجودیت اصلی را به‌صورت کامل و یکدست در متن، عنوان‌ها و Schema ذکر کنید و موجودیت‌های مرتبط را مشخص کنید.',
  'citation-readiness': 'به منابع معتبر لینک دهید، نویسنده و تاریخ‌ها را مشخص کنید و ادعاهای مهم را به منبع قابل بررسی متصل کنید.',
  'content-quality': 'اطلاعات تکراری را حذف کنید، با داده و مثال واقعی محتوا را مشخص‌تر کنید و از عبارت‌های کلی پرهیز کنید.',
  'machine-readability': 'از عناصر معنایی (main، article، section)، هدینگ منظم، لیست/جدول و Schema معتبر استفاده کنید و زبان و charset را مشخص کنید.',
};
