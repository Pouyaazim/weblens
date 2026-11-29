/**
 * Structured Data Analyzer — استخراج و تحلیل JSON-LD، Microdata و RDFa.
 *
 * تفکیک شفاف:
 * - Syntax: اعتبار JSON قابل بررسی است.
 * - Schema.org consistency: وجود فیلدهای ضروری رایج بررسی می‌شود.
 * - Rich Result eligibility و نمایش واقعی: از داخل افزونه تضمین‌شدنی نیست.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { StructuredDataInsight } from '@/types/insights';
import { makeCheck, termOverlap } from '../shared/check';

interface RequiredSpec { type: string; required: string[]; recommended: string[] }

const COMMON_TYPES: RequiredSpec[] = [
  { type: 'Article', required: ['headline', 'datePublished', 'author', 'image'], recommended: ['dateModified', 'publisher', 'mainEntityOfPage'] },
  { type: 'NewsArticle', required: ['headline', 'datePublished', 'author', 'image'], recommended: ['dateModified', 'publisher'] },
  { type: 'BlogPosting', required: ['headline', 'datePublished', 'author', 'image'], recommended: ['dateModified', 'publisher'] },
  { type: 'Product', required: ['name', 'image'], recommended: ['offers', 'brand', 'aggregateRating', 'description'] },
  { type: 'Organization', required: ['name', 'url'], recommended: ['logo', 'sameAs', 'contactPoint'] },
  { type: 'WebSite', required: ['name', 'url'], recommended: ['potentialAction'] },
  { type: 'BreadcrumbList', required: ['itemListElement'], recommended: [] },
  { type: 'FAQPage', required: ['mainEntity'], recommended: [] },
  { type: 'Person', required: ['name'], recommended: ['url', 'jobTitle', 'sameAs'] },
  { type: 'LocalBusiness', required: ['name', 'address'], recommended: ['telephone', 'openingHours', 'geo', 'url'] },
  { type: 'Event', required: ['name', 'startDate', 'location'], recommended: ['endDate', 'offers', 'performer'] },
  { type: 'Recipe', required: ['name', 'image', 'recipeIngredient', 'recipeInstructions'], recommended: ['author', 'datePublished', 'nutrition'] },
  { type: 'HowTo', required: ['name', 'step'], recommended: ['image', 'totalTime', 'tool'] },
  { type: 'VideoObject', required: ['name', 'description', 'thumbnailUrl', 'uploadDate'], recommended: ['contentUrl', 'duration'] },
  { type: 'SoftwareApplication', required: ['name'], recommended: ['applicationCategory', 'operatingSystem', 'offers'] },
  { type: 'ItemList', required: ['itemListElement'], recommended: [] },
];

type Entity = Record<string, unknown>;

function asEntities(parsed: unknown): Entity[] {
  const out: Entity[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    const obj = value as Entity;
    const graph = obj['@graph'];
    if (graph) walk(graph);
    if (obj['@type']) out.push(obj);
    const main = obj['mainEntity'];
    if (main) walk(main);
  };
  walk(parsed);
  return out;
}

function typeList(entity: Entity): string[] {
  const t = entity['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === 'string');
  return [];
}

function hasValue(entity: Entity, key: string): boolean {
  const value = entity[key];
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

export function analyzeStructuredData(page: PageData): { insight: StructuredDataInsight; checks: CheckResult[] } {
  const blocks = page.jsonLd.length;
  const valid = page.jsonLd.filter((b) => !b.parseError).length;
  const invalid = blocks - valid;
  const allEntities: Entity[] = [];
  for (const block of page.jsonLd) {
    if (block.parseError) continue;
    allEntities.push(...asEntities(block.parsed));
  }

  const typeCounts = new Map<string, number>();
  for (const entity of allEntities) for (const t of typeList(entity)) typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);

  const missingProperties: StructuredDataInsight['missingProperties'] = [];
  for (const spec of COMMON_TYPES) {
    const matching = allEntities.filter((e) => typeList(e).includes(spec.type));
    if (matching.length === 0) continue;
    const missing = spec.required.filter((key) => !matching.some((e) => hasValue(e, key)));
    const missingRecommended = spec.recommended.filter((key) => !matching.some((e) => hasValue(e, key)));
    if (missing.length > 0 || missingRecommended.length > 0) {
      missingProperties.push({
        type: spec.type,
        missing: [
          ...missing.map((m) => `${m} (ضروری)`),
          ...missingRecommended.map((m) => `${m} (پیشنهادی)`),
        ],
      });
    }
  }

  const inconsistencies: string[] = [];
  const article = allEntities.find((e) => typeList(e).some((t) => ['Article', 'NewsArticle', 'BlogPosting'].includes(t)));
  if (article) {
    const headline = typeof article['headline'] === 'string' ? article['headline'] : '';
    if (headline && page.title) {
      const { ratio } = termOverlap(headline, page.title, 3);
      if (ratio < 0.25) inconsistencies.push(`headline در Schema («${headline.slice(0, 80)}») با عنوان صفحه هم‌خوان نیست.`);
    }
    const schemaDate = typeof article['datePublished'] === 'string' ? article['datePublished'].slice(0, 10) : '';
    if (schemaDate && page.publishedTime && !page.publishedTime.startsWith(schemaDate)) {
      inconsistencies.push(`datePublished در Schema (${schemaDate}) با تاریخ Open Graph (${page.publishedTime.slice(0, 10)}) متفاوت است.`);
    }
  }
  const product = allEntities.find((e) => typeList(e).includes('Product'));
  if (product) {
    const name = typeof product['name'] === 'string' ? product['name'] : '';
    if (name && page.title) {
      const { ratio } = termOverlap(name, page.title, 3);
      if (ratio < 0.2) inconsistencies.push(`نام محصول در Schema («${name}») با عنوان صفحه هم‌خوان نیست.`);
    }
  }

  const types = [...typeCounts.keys()];

  const insight: StructuredDataInsight = {
    blocks,
    valid,
    invalid,
    types,
    entities: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
    missingProperties,
    inconsistencies,
    microdata: {
      items: page.itemData?.microdataItems ?? 0,
      types: page.itemData?.microdataTypes ?? [],
    },
    rdfa: page.itemData?.rdfaTypes ?? [],
  };

  const checks: CheckResult[] = [];

  if (invalid > 0) {
    checks.push(makeCheck({
      id: 'schema.syntax.invalid',
      category: 'technical-seo',
      title: 'JSON-LD نامعتبر',
      status: 'fail',
      severity: 'high',
      description: `${invalid} بلوک JSON-LD خطای نحوی دارد و توسط ابزارهای مصرف‌کننده خوانده نمی‌شود.`,
      evidence: page.jsonLd.filter((b) => b.parseError).slice(0, 3).map((b) => b.parseError ?? 'خطای ناشناخته'),
      recommendation: 'خطای JSON را اصلاح کنید و ساختار را با ابزار Rich Results Test بررسی کنید.',
      findingType: 'verified',
      location: 'script[type="application/ld+json"]',
      docs: ['https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data'],
      weight: 2,
    }));
  }

  const requiredMissing = missingProperties.filter((m) => m.missing.some((x) => x.includes('ضروری')));
  if (requiredMissing.length > 0) {
    checks.push(makeCheck({
      id: 'schema.required-properties',
      category: 'technical-seo',
      title: 'فیلدهای ضروری Schema ناقص است',
      status: 'warning',
      severity: 'medium',
      description: 'برای نوع‌های شناسایی‌شده، برخی فیلدهای ضروری رایج خالی هستند؛ ممکن است داده ساختاریافته کامل توصیف نشود.',
      evidence: requiredMissing.map((m) => `${m.type}: ${m.missing.filter((x) => x.includes('ضروری')).join('، ')}`),
      recommendation: 'فیلدهای ضروری هر نوع را تکمیل کنید و صحت آن را با Schema Markup Validator بررسی کنید.',
      findingType: 'risk',
      location: 'script[type="application/ld+json"]',
      docs: ['https://schema.org/'],
      weight: 2,
    }));
  }

  const recommendedMissing = missingProperties.filter((m) => m.missing.some((x) => x.includes('پیشنهادی')));
  if (recommendedMissing.length > 0 && requiredMissing.length === 0) {
    checks.push(makeCheck({
      id: 'schema.recommended-properties',
      category: 'technical-seo',
      title: 'فیلدهای پیشنهادی Schema خالی است',
      status: 'warning',
      severity: 'low',
      description: 'داده ساختاریافته معتبر است اما برخی فیلدهای پیشنهادی خالی‌اند؛ تکمیل آن‌ها توصیف صفحه را دقیق‌تر می‌کند.',
      evidence: recommendedMissing.map((m) => `${m.type}: ${m.missing.filter((x) => x.includes('پیشنهادی')).join('، ')}`),
      recommendation: 'فیلدهای پیشنهادی متناسب با نوع صفحه را در صورت وجود داده واقعی اضافه کنید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (inconsistencies.length > 0) {
    checks.push(makeCheck({
      id: 'schema.content.inconsistency',
      category: 'technical-seo',
      title: 'ناسازگاری Schema با محتوای صفحه',
      status: 'warning',
      severity: 'medium',
      description: 'برخی مقادیر Schema با محتوای قابل مشاهده یا متادیتای صفحه هم‌خوان نیستند؛ داده ساختاریافته باید بازتاب محتوای واقعی باشد.',
      evidence: inconsistencies,
      recommendation: 'مقادیر Schema را با محتوای واقعی صفحه هم‌راستا کنید و از داده تکراری یا قدیمی پرهیز کنید.',
      findingType: 'risk',
      weight: 2,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'schema.summary',
      category: 'technical-seo',
      title: 'داده ساختاریافته معتبر است',
      status: 'pass',
      severity: 'info',
      description: types.length > 0
        ? 'JSON-LD موجود از نظر نحوی معتبر است و فیلدهای ضروری شناسایی‌شده را دارد. این به معنی تضمین نمایش Rich Result نیست.'
        : 'خطای ساختاری در داده‌های موجود دیده نشد.',
      evidence: [
        `بلوک‌ها: ${blocks} | معتبر: ${valid}`,
        `نوع‌ها: ${types.join('، ') || 'نامشخص'}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
