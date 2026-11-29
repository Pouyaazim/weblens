/**
 * ساخت Context ارسالی به مدل از یافته‌های واقعی موتور WebLens.
 * - به‌جای کل DOM، فقط بخش‌های مرتبط با تسک فرستاده می‌شود.
 * - بودجهٔ نویسه‌ای (Context Limit) به‌ترتیب اولویت خرج می‌شود و متن صفحه آخرین بخش است.
 * - اگر متن بریده شود، این محدودیت در خروجی گزارش می‌شود تا تحلیل ناقص به‌عنوان تحلیل کامل نمایش داده نشود.
 */
import type { AnalysisResult } from '@/types/analysis';

export const DEFAULT_CONTEXT_LIMIT = 6000;
/** برش تقریبی هر توکن. تخمین محافظه‌کارانه برای فارسی و انگلیسی. */
const CHARS_PER_TOKEN = 4;

export interface PageContextOptions {
  /** حداکثر نویسهٔ کل Context. */
  limit?: number;
  /** ارسال متن اصلی صفحه (برای تسک‌هایی که به متن نیاز دارند). */
  includePageText?: boolean;
  /** فیلدهای اضافی تسک که همیشه در ابتدا قرار می‌گیرند. */
  extra?: Record<string, string>;
}

export interface PageContext {
  fields: Record<string, string>;
  /** آیا بخشی از Context به‌دلیل محدودیت بریده یا حذف شد. */
  truncated: boolean;
  approxTokens: number;
  includedSections: string[];
  omittedSections: string[];
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function clip(value: string, max: number): string {
  if (max <= 0) return '';
  if (value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 1)) + '…';
}

export function buildPageContext(result: AnalysisResult, options: PageContextOptions = {}): PageContext {
  const limit = Math.max(400, options.limit ?? DEFAULT_CONTEXT_LIMIT);
  const page = result.page;
  const content = result.insight.content;
  const geo = result.insight.geo;

  const fields: Record<string, string> = {};
  const includedSections: string[] = [];
  const omittedSections: string[] = [];
  let spent = 0;
  let truncated = false;

  const remaining = () => Math.max(0, limit - spent);
  const add = (name: string, raw: string, priority: boolean) => {
    const value = raw.trim();
    if (!value) return;
    const room = remaining();
    if (room <= 20) {
      omittedSections.push(name);
      truncated = true;
      return;
    }
    const clipped = clip(value, room);
    if (clipped !== value) truncated = true;
    fields[name] = clipped;
    includedSections.push(name);
    spent += clipped.length + name.length + 4;
    if (priority && clipped !== value) omittedSections.push(name);
  };

  for (const [name, value] of Object.entries(options.extra ?? {})) add(name, value, true);

  add('عنوان صفحه', page.title, true);
  add('URL', page.url, true);
  add(
    'Intent صفحه (قاعده‌محور)',
    `${content.intent.primary}${content.intent.secondary.length ? ` + ${content.intent.secondary.join(', ')}` : ''} (اطمینان: ${content.intent.confidence})\nشواهد: ${content.intent.evidence.slice(0, 4).join(' | ')}`,
    true,
  );

  const topIssues = [...result.issues].sort((a, b) => b.priority - a.priority).slice(0, 12);
  if (topIssues.length > 0) {
    add(
      'یافته‌های کلیدی (اندازه‌گیری‌شده)',
      topIssues
        .map((i) => `- [${i.severity}/${i.findingType}] ${i.title}: ${i.description}${i.evidence[0] ? ` (شاهد: ${i.evidence[0]})` : ''}`)
        .join('\n'),
      true,
    );
  }

  const seenHeadings = new Set<string>();
  const headings = page.headings
    .filter((h) => h.text.trim())
    .filter((h) => {
      const key = `${h.level}|${h.text.trim()}`;
      if (seenHeadings.has(key)) return false;
      seenHeadings.add(key);
      return true;
    })
    .slice(0, 30)
    .map((h) => `H${h.level}: ${h.text}`)
    .join('\n');
  add('هدینگ‌ها', headings, false);

  const entities = content.entities
    .slice(0, 12)
    .map((e) => `${e.name} (${e.kind}, ${e.mentions}×, منبع: ${e.source})`)
    .join('\n');
  add('موجودیت‌ها', entities, false);

  const m = content.metrics;
  add(
    'متریک‌های محتوا',
    [
      `کلمات: ${m.wordCount}`,
      `پاراگراف‌ها: ${m.paragraphCount}`,
      `هدینگ‌ها: ${m.headingCount} (H2: ${m.h2Count})`,
      `پرسش‌ها: ${m.questionCount}`,
      `تنوع واژگانی: ${m.uniqueWordRatio}`,
      `تراکم اطلاعات: ${m.specificSentenceRatio}`,
      `تکرار: ${m.redundancyRatio}`,
      `میانگین کلمات جمله: ${m.averageSentenceWords}`,
    ].join(' | '),
    false,
  );

  if (geo.dimensions.length > 0) {
    add(
      'آمادگی GEO',
      geo.dimensions.map((d) => `${d.label}: ${d.score}/100${d.measured ? '' : ' (تخمینی)'}`).join(' | '),
      false,
    );
  }

  const schemaTypes = result.insight.structuredData.types;
  if (schemaTypes.length > 0) add('داده ساختاریافته', schemaTypes.join(', '), false);

  if (options.includePageText) {
    // متن صفحه آخرین بخش است تا یافته‌های اندازه‌گیری‌شده هرگز قربانی آن نشوند.
    const text = page.visibleText.replace(/\s+/g, ' ').trim();
    add('متن صفحه', text, false);
  }

  return {
    fields,
    truncated,
    approxTokens: estimateTokens(Object.values(fields).join(' ')),
    includedSections,
    omittedSections,
  };
}
