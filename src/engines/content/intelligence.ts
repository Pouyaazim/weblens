/**
 * Content Intelligence — تحلیل معنایی قاعده‌محور محتوا.
 *
 * تفکیک شفاف:
 * - متریک‌های متنی (طول جمله، تنوع واژگان، ارجاعات) اندازه‌گیری قطعی‌اند.
 * - Intent و کیفیت، استنباط قاعده‌محور است و با confidence گزارش می‌شود.
 * - هیچ فرمول Keyword Density به‌عنوان عامل رتبه استفاده نمی‌شود.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { ContentInsight, ContentMetrics, EntityInsight, IntentInsight, IntentType } from '@/types/insights';
import { makeCheck, termOverlap } from '../shared/check';
import { normalizePersian, countWords, extractQuestions } from '@/utils/text';

const INTENT_TERMS = {
  transactional: ['خرید', 'سفارش', 'پرداخت', 'رزرو', 'ثبت نام', 'ثبت‌نام', 'دانلود', 'افزودن به سبد', 'تسویه', 'buy', 'order', 'checkout', 'download', 'subscribe', 'sign up'],
  commercial: ['بهترین', 'مقایسه', 'بررسی', 'نقد', 'راهنمای خرید', 'جایگزین', 'ارزان‌ترین', 'قیمت', 'vs', 'comparison', 'review', 'best', 'top', 'alternatives', 'pricing'],
  navigational: ['ورود', 'حساب کاربری', 'تماس با ما', 'درباره ما', 'صفحه اصلی', 'داشبورد', 'login', 'sign in', 'contact', 'about us', 'dashboard', 'homepage'],
  local: ['نزدیک من', 'آدرس', 'شعبه', 'ساعات کاری', 'نقشه', 'مسیریابی', 'near me', 'address', 'location', 'directions', 'opening hours'],
};

const CTA_TERMS = ['همین حالا', 'شروع کنید', 'همین امروز', 'اقدام کنید', 'ثبت کنید', 'خرید کنید', 'تماس بگیرید', 'get started', 'try now', 'contact us'];
const PRICE_PATTERN = /(\d[\d,.\s]*\s*(تومان|ریال|دلار|یورو|دینار))|[$€£]\s*\d|\b\d+\s*(usd|eur|gbp)\b/gi;
const PERSIAN_STOPWORDS = new Set(['برای', 'این', 'آن', 'است', 'که', 'با', 'از', 'به', 'در', 'را', 'و', 'یا', 'هم', 'یک', 'می', 'شود', 'کرد', 'های', 'ها', 'بود', 'نیز', 'اما', 'اگر', 'تا', 'بر', 'خود', 'شما', 'ما', 'او', 'آنها', 'کلید', 'صفحه', 'محتوا']);

function countTermHits(text: string, terms: string[]): { count: number; matched: string[] } {
  const lower = text.toLowerCase();
  const matched = terms.filter((t) => lower.includes(t.toLowerCase()));
  return { count: matched.length, matched };
}

function splitSentences(text: string): string[] {
  return text
    .split(/[.!؟?؟\n]+/)
    .map((s) => normalizePersian(s))
    .filter((s) => countWords(s) >= 3);
}

function tokenize(text: string): string[] {
  return normalizePersian(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function classifyIntent(page: PageData): IntentInsight {
  const text = `${page.title} ${page.visibleText}`;
  const transactional = countTermHits(text, INTENT_TERMS.transactional);
  const commercial = countTermHits(text, INTENT_TERMS.commercial);
  const navigational = countTermHits(text, INTENT_TERMS.navigational);
  const local = countTermHits(text, INTENT_TERMS.local);
  const questions = extractQuestions(page.visibleText).length;
  const priceMatches = text.match(PRICE_PATTERN) ?? [];
  const cta = countTermHits(text, CTA_TERMS);

  const scores: Record<Exclude<IntentType, 'mixed'>, number> = {
    informational: Math.min(4, (questions >= 2 ? 2 : questions) + (page.wordCount > 400 ? 1 : 0) + (page.headings.filter((h) => h.text.includes('؟') || /چگونه|چیست|راهنما|آموزش/.test(h.text)).length > 0 ? 1 : 0)),
    transactional: transactional.count + (priceMatches.length > 0 ? 2 : 0) + cta.count * 0.5,
    commercial: commercial.count * 1.5 + (priceMatches.length > 0 ? 1 : 0),
    navigational: navigational.count * 1.5 + (page.wordCount < 400 ? 1 : 0),
    local: local.count * 1.5,
  };

  const ranked = (Object.entries(scores) as Array<[Exclude<IntentType, 'mixed'>, number]>)
    .sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  const topScore = top?.[1] ?? 0;
  const secondScore = second?.[1] ?? 0;
  const isMixed = topScore > 0 && secondScore > 0 && topScore - secondScore <= 1;
  const primary: IntentType = topScore === 0 ? 'informational' : isMixed ? 'mixed' : (top?.[0] ?? 'informational');
  const secondary: IntentType[] = ranked
    .slice(1)
    .filter(([, s]) => s >= 2)
    .map(([t]) => t);
  const margin = topScore - secondScore;
  const confidence = topScore === 0 ? 'low' : margin >= 2 ? 'high' : margin >= 1 ? 'medium' : 'low';

  const evidence: string[] = [];
  if (questions > 0) evidence.push(`${questions} جملهٔ پرسشی در محتوا`);
  if (transactional.matched.length) evidence.push(`نشانه‌های تراکنشی: ${transactional.matched.slice(0, 4).join('، ')}`);
  if (commercial.matched.length) evidence.push(`نشانه‌های بررسی/مقایسه: ${commercial.matched.slice(0, 4).join('، ')}`);
  if (navigational.matched.length) evidence.push(`نشانه‌های ناوبری: ${navigational.matched.slice(0, 4).join('، ')}`);
  if (local.matched.length) evidence.push(`نشانه‌های محلی: ${local.matched.slice(0, 4).join('، ')}`);
  if (priceMatches.length) evidence.push(`الگوی قیمت: ${priceMatches.slice(0, 2).join('، ')}`);
  if (cta.matched.length) evidence.push(`فراخوان به اقدام: ${cta.matched.slice(0, 3).join('، ')}`);
  if (page.wordCount > 400) evidence.push(`حجم محتوا: ${page.wordCount} کلمه`);

  return {
    primary,
    secondary,
    confidence,
    evidence,
    limitations: [
      'Intent از الگوهای متنی و ساختار صفحه استنباط می‌شود، نه از داده جست‌وجوی واقعی کاربران.',
      'برای صفحاتی که محتوای اصلی آنها پس از اجرای JS ساخته می‌شود، ممکن است Intent ناقص تشخیص داده شود.',
    ],
    method: 'deterministic',
    signals: {
      questionCount: questions,
      commercialTerms: commercial.count,
      transactionalTerms: transactional.count,
      navigationalTerms: navigational.count,
      localTerms: local.count,
      priceSignals: priceMatches.length,
      ctaSignals: cta.count,
    },
  };
}

function extractEntities(page: PageData): EntityInsight[] {
  const entities = new Map<string, EntityInsight>();
  const add = (entity: EntityInsight) => {
    const key = entity.name.trim().toLowerCase();
    if (!key) return;
    const existing = entities.get(key);
    if (existing) {
      existing.mentions += entity.mentions;
      return;
    }
    entities.set(key, entity);
  };

  for (const block of page.jsonLd) {
    if (block.parseError) continue;
    const visit = (value: unknown) => {
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (!value || typeof value !== 'object') return;
      const obj = value as Record<string, unknown>;
      const type = typeof obj['@type'] === 'string' ? obj['@type'] : '';
      const name = typeof obj['name'] === 'string' ? obj['name'] : typeof obj['headline'] === 'string' ? obj['headline'] : '';
      if (name && type) {
        const kind = /Person/i.test(type) ? 'person'
          : /Organization|LocalBusiness|Corporation/i.test(type) ? 'organization'
            : /Product|SoftwareApplication/i.test(type) ? 'product'
              : /Place|Event/i.test(type) ? 'place'
                : 'topic';
        add({ name, kind, mentions: 1, source: 'schema' });
      }
      if (obj['@graph']) visit(obj['@graph']);
      // موجودیت‌های تودرتو مثل author، publisher و brand نیز بخشی از گراف صفحه‌اند.
      for (const [key, value] of Object.entries(obj)) {
        if (key === '@graph') continue;
        if (value && typeof value === 'object') visit(value);
      }
    };
    visit(block.parsed);
  }

  const visible = page.visibleText;
  const latinProper = visible.match(/\b[A-Z][A-Za-z0-9]*(?:\s+[A-Z][A-Za-z0-9]*){1,3}\b/g) ?? [];
  for (const raw of latinProper) {
    const name = raw.trim();
    if (name.length < 5) continue;
    const mentions = visible.split(name).length - 1;
    if (mentions >= 2) add({ name, kind: 'technology', mentions, source: 'text' });
  }

  const tokens = tokenize(visible);
  const bigrams = new Map<string, number>();
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (!a || !b) continue;
    if (a.length < 3 || b.length < 3) continue;
    if (PERSIAN_STOPWORDS.has(a) || PERSIAN_STOPWORDS.has(b)) continue;
    const phrase = `${a} ${b}`;
    bigrams.set(phrase, (bigrams.get(phrase) ?? 0) + 1);
  }
  const repeated = [...bigrams.entries()].filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1]).slice(0, 5);
  for (const [name, mentions] of repeated) {
    if (!entities.has(name)) add({ name, kind: 'topic', mentions, source: 'text' });
  }

  const h1 = page.headings.find((h) => h.level === 1)?.text;
  if (h1 && !entities.has(h1.toLowerCase())) {
    const mentions = Math.max(1, visible.split(h1).length - 1);
    add({ name: h1, kind: 'topic', mentions, source: 'heading' });
  }

  return [...entities.values()].sort((a, b) => b.mentions - a.mentions).slice(0, 12);
}

function computeMetrics(page: PageData): ContentMetrics {
  const words = tokenize(page.visibleText);
  const unique = new Set(words);
  const sentences = splitSentences(page.visibleText);
  const sentenceWordCounts = sentences.map((s) => countWords(s));
  const avgSentence = sentenceWordCounts.length > 0
    ? Math.round(sentenceWordCounts.reduce((a, b) => a + b, 0) / sentenceWordCounts.length)
    : 0;
  const uniqueRatio = words.length > 0 ? Math.round((unique.size / words.length) * 100) / 100 : 0;
  const sentenceSeen = new Map<string, number>();
  for (const s of sentences) sentenceSeen.set(s, (sentenceSeen.get(s) ?? 0) + 1);
  const duplicateSentences = [...sentenceSeen.values()].filter((c) => c > 1).length;
  const redundancyRatio = sentences.length > 0 ? Math.round((duplicateSentences / sentences.length) * 100) / 100 : 0;
  const specific = sentences.filter((s) => /\d/.test(s) || /[:؛]/.test(s) || /مثلاً|برای مثال|به عنوان مثال|برای نمونه/.test(s));
  const externalRefs = page.links.filter((l) => !l.isInternal && l.text.trim()).length;
  const internalRefs = page.links.filter((l) => l.isInternal).length;
  const alignment = page.title ? termOverlap(page.title, page.visibleText, 4).ratio : null;

  return {
    wordCount: page.wordCount,
    paragraphCount: page.paragraphs.length,
    averageParagraphWords: page.paragraphs.length > 0
      ? Math.round(page.paragraphs.reduce((s, p) => s + p.wordCount, 0) / page.paragraphs.length)
      : 0,
    headingCount: page.headings.length,
    h2Count: page.headings.filter((h) => h.level === 2).length,
    questionCount: extractQuestions(page.visibleText).length,
    uniqueWordRatio: uniqueRatio,
    specificSentenceRatio: sentences.length > 0 ? Math.round((specific.length / sentences.length) * 100) / 100 : 0,
    redundancyRatio,
    averageSentenceWords: avgSentence,
    externalReferenceCount: externalRefs,
    internalReferenceCount: internalRefs,
    hasAuthor: Boolean(page.author),
    hasDates: Boolean(page.publishedTime || page.modifiedTime),
    hasTables: (page.semantics?.tables ?? 0) > 0 || page.visibleText.includes('|'),
    hasLists: (page.semantics?.lists ?? 0) > 0,
    titleAlignmentRatio: alignment === null ? null : Math.round(alignment * 100) / 100,
  };
}

export function analyzeContent(page: PageData): { insight: ContentInsight; checks: CheckResult[] } {
  const intent = classifyIntent(page);
  const metrics = computeMetrics(page);
  const entities = extractEntities(page);
  const hasFaqSchema = page.jsonLd.some((j) => j.types.includes('FAQPage'));
  const hasAnswerHeadings = page.headings.some((h) => h.text.trim().endsWith('?') || h.text.trim().endsWith('؟'));

  const gaps: string[] = [];
  if (metrics.wordCount < 150) gaps.push('محتوا برای پاسخ کامل به یک موضوع کلیدی کم است.');
  if (metrics.externalReferenceCount === 0 && metrics.wordCount > 300) gaps.push('به منبع یا مرجع خارجی ارجاع داده نشده است.');
  if (!metrics.hasAuthor) gaps.push('نویسنده یا ناشر صفحه مشخص نیست.');
  if (!metrics.hasDates) gaps.push('تاریخ انتشار یا به‌روزرسانی مشخص نیست.');
  if (metrics.specificSentenceRatio < 0.15 && metrics.wordCount > 300) gaps.push('نسبت جمله‌های دارای داده/مثال/تعریف مشخص پایین است.');
  if (metrics.questionCount > 0 && !hasFaqSchema && !hasAnswerHeadings) gaps.push('پرسش‌ها بدون بخش پاسخ مشخص یا Schema FAQ هستند.');
  if (metrics.h2Count === 0 && metrics.wordCount > 300) gaps.push('محتوا بخش‌بندی موضوعی (H2) ندارد.');
  if (metrics.redundancyRatio > 0.15) gaps.push('نسبت قابل توجهی از جمله‌ها تکراری است.');

  const strengths: string[] = [];
  if (metrics.wordCount >= 300) strengths.push('حجم محتوا برای پوشش موضوع کافی است.');
  if (metrics.specificSentenceRatio >= 0.25) strengths.push('بخش زیادی از جمله‌ها شامل داده، مثال یا تعریف مشخص است.');
  if (metrics.externalReferenceCount >= 2) strengths.push('به منابع خارجی ارجاع داده شده است.');
  if (metrics.hasAuthor && metrics.hasDates) strengths.push('نویسنده و تاریخ‌ها مشخص‌اند.');
  if (metrics.hasLists || metrics.hasTables) strengths.push('محتوا از لیست یا جدول ساختاریافته استفاده می‌کند.');
  if (intent.confidence === 'high') strengths.push('سیگنال‌های Intent صفحه منسجم‌اند.');
  if (entities.length >= 3) strengths.push(`${entities.length} موجودیت کلیدی در محتوا شناسایی شد.`);

  const checks: CheckResult[] = [];

  if (intent.confidence === 'low' && metrics.wordCount > 200) {
    checks.push(makeCheck({
      id: 'content.intent.clarity',
      category: 'content',
      title: 'Intent صفحه مشخص نیست',
      status: 'warning',
      severity: 'low',
      description: 'سیگنال‌های متنی، Intent روشنی (آموزشی، خرید، مقایسه یا ناوبری) نشان نمی‌دهند؛ ممکن است صفحه برای هیچ نیاز مشخصی بهینه نشده باشد.',
      evidence: intent.evidence.length > 0 ? intent.evidence : ['نشانهٔ متنی قابل توجهی یافت نشد.'],
      recommendation: 'هدف اصلی صفحه را مشخص کنید و ساختار، عنوان‌ها و CTA را با همان Intent هم‌راستا کنید.',
      findingType: 'heuristic',
      confidence: 'low',
      analysisKind: 'inferential',
      weight: 1,
    }));
  } else {
    checks.push(makeCheck({
      id: 'content.intent.clarity',
      category: 'content',
      title: 'Intent صفحه قابل تشخیص است',
      status: 'pass',
      severity: 'info',
      description: `Intent اصلی «${INTENT_FA[intent.primary]}» با اطمینان ${intent.confidence} تشخیص داده شد.`,
      evidence: intent.evidence.slice(0, 5),
      recommendation: 'اقدامی لازم نیست.',
      findingType: 'informational',
      confidence: intent.confidence,
      analysisKind: 'inferential',
      weight: 1,
    }));
  }

  if (entities.length < 2 && metrics.wordCount > 300) {
    checks.push(makeCheck({
      id: 'content.entity.coverage',
      category: 'content',
      title: 'پوشش موجودیت‌های کلیدی کم است',
      status: 'warning',
      severity: 'medium',
      description: 'موجودیت‌های مشخص (نام محصول، سازمان، شخص، مفهوم اصلی) در محتوا کم است؛ این موضوع پوشش معنایی را ضعیف می‌کند.',
      evidence: [`موجودیت‌های شناسایی‌شده: ${entities.length}`, `کلمات: ${metrics.wordCount}`],
      recommendation: 'موضوع اصلی و موجودیت‌های مرتبط را با نام مشخص در متن، عنوان‌ها و Schema ذکر کنید.',
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      weight: 2,
    }));
  }

  if (metrics.specificSentenceRatio < 0.15 && metrics.wordCount > 300) {
    checks.push(makeCheck({
      id: 'content.specificity',
      category: 'content',
      title: 'محتوا بیش از حد کلی است',
      status: 'warning',
      severity: 'medium',
      description: `فقط ${Math.round(metrics.specificSentenceRatio * 100)}٪ جمله‌ها شامل عدد، مثال یا تعریف مشخص هستند؛ محتوای کلی ارزش اطلاعاتی کمتری دارد.`,
      evidence: [
        `نسبت جمله‌های مشخص: ${Math.round(metrics.specificSentenceRatio * 100)}٪`,
        `کل جمله‌ها: ${Math.round(metrics.wordCount / Math.max(1, metrics.averageSentenceWords))}`,
      ],
      recommendation: 'با آمار، مثال واقعی، تعریف دقیق و مراحل عملی، محتوا را مشخص‌تر کنید.',
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      weight: 2,
    }));
  }

  if (metrics.externalReferenceCount === 0 && metrics.wordCount > 300) {
    checks.push(makeCheck({
      id: 'content.references',
      category: 'content',
      title: 'ارجاع به منابع خارجی ندارد',
      status: 'warning',
      severity: 'low',
      description: 'صفحه به منبع یا مرجع خارجی لینک نمی‌دهد؛ شفافیت منابع به اعتماد و قابلیت راستی‌آزمایی کمک می‌کند.',
      evidence: [`لینک خارجی با متن: ${metrics.externalReferenceCount}`, `کلمات: ${metrics.wordCount}`],
      recommendation: 'ادعاهای مهم را به منابع معتبر و مرتبط لینک دهید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (!metrics.hasAuthor && !metrics.hasDates) {
    checks.push(makeCheck({
      id: 'content.author.trust',
      category: 'content',
      title: 'سیگنال نویسنده و تاریخ وجود ندارد',
      status: 'warning',
      severity: 'low',
      description: 'نویسنده و تاریخ انتشار/به‌روزرسانی صفحه مشخص نیست؛ این دو سیگنال به ارزیابی تازگی و اعتبار کمک می‌کنند.',
      evidence: ['meta author یافت نشد.', 'article:published_time و article:modified_time یافت نشد.'],
      recommendation: 'نام نویسنده و تاریخ‌های انتشار/به‌روزرسانی را در صفحه و Schema مشخص کنید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (page.publishedTime) {
    const published = new Date(page.publishedTime);
    const reference = page.modifiedTime ? new Date(page.modifiedTime) : published;
    if (!Number.isNaN(reference.getTime())) {
      const months = (Date.now() - reference.getTime()) / (1000 * 60 * 60 * 24 * 30);
      if (months > 24) {
        checks.push(makeCheck({
          id: 'content.freshness',
          category: 'content',
          title: 'تاریخ محتوا قدیمی است',
          status: 'warning',
          severity: 'low',
          description: `آخرین تاریخ ثبت‌شدهٔ محتوا حدود ${Math.round(months)} ماه پیش است؛ در موضوعات متغیر، به‌روزرسانی محتوا اهمیت دارد.`,
          evidence: [
            `انتشار: ${page.publishedTime}`,
            `آخرین به‌روزرسانی: ${page.modifiedTime ?? 'ثبت نشده'}`,
          ],
          recommendation: 'اگر محتوا هنوز جاری است، آن را بازبینی و تاریخ به‌روزرسانی را ثبت کنید.',
          findingType: 'heuristic',
          confidence: 'medium',
          weight: 1,
        }));
      }
    }
  }

  if (metrics.redundancyRatio > 0.15) {
    checks.push(makeCheck({
      id: 'content.redundancy',
      category: 'content',
      title: 'تکرار جمله‌ها زیاد است',
      status: 'warning',
      severity: 'low',
      description: `${Math.round(metrics.redundancyRatio * 100)}٪ جمله‌ها تکراری‌اند؛ این موضوع تراکم اطلاعات را کاهش می‌دهد.`,
      evidence: [`نسبت تکرار: ${Math.round(metrics.redundancyRatio * 100)}٪`],
      recommendation: 'جمله‌های تکراری را حذف یا با اطلاعات مکمل جایگزین کنید.',
      findingType: 'heuristic',
      confidence: 'high',
      weight: 1,
    }));
  }

  return {
    insight: {
      intent,
      metrics,
      entities,
      gaps,
      strengths,
      limitations: [
        ...intent.limitations,
        'تحلیل معنایی بدون مدل AI فقط بر الگوهای متنی استوار است؛ برای تفسیر عمیق‌تر می‌توانید از تب «هوشمند» استفاده کنید.',
        'کیفیت واقعی محتوا و تجربهٔ نویسنده با قواعد متنی قابل اثبات کامل نیست.',
      ],
    },
    checks,
  };
}

export const INTENT_FA: Record<IntentType, string> = {
  informational: 'اطلاعاتی/آموزشی',
  navigational: 'ناوبری',
  commercial: 'بررسی و مقایسه',
  transactional: 'تراکنشی/خرید',
  local: 'محلی',
  mixed: 'ترکیبی',
};
