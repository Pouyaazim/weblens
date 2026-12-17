/**
 * Heading Analyzer — ساختار کامل هدینگ‌ها با شواهد واقعی و تفکیک موارد استنباطی.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { HeadingInsight } from '@/types/insights';
import { makeCheck, termOverlap } from '../shared/check';
import { normalizePersian } from '@/utils/text';

export function analyzeHeadings(page: PageData): { insight: HeadingInsight; checks: CheckResult[] } {
  const levelCounts: HeadingInsight['levelCounts'] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const seen = new Map<string, number>();
  let jump: HeadingInsight['jump'] = null;

  page.headings.forEach((h, index) => {
    levelCounts[h.level] += 1;
    const text = normalizePersian(h.text);
    if (text) seen.set(text, (seen.get(text) ?? 0) + 1);
    if (!jump && index > 0) {
      const prev = page.headings[index - 1];
      if (prev && h.level > prev.level + 1) jump = { from: prev.level, to: h.level, index };
    }
  });

  const duplicateTexts = [...seen.entries()]
    .filter(([text, count]) => count > 1 && text.length > 3)
    .map(([text, count]) => ({ text, count }));
  const h1s = page.headings.filter((h) => h.level === 1);
  const h2Count = levelCounts[2];
  const h3Count = levelCounts[3];

  const insight: HeadingInsight = {
    h1Count: h1s.length,
    outline: page.headings.map((h, index) => ({ level: h.level, text: h.text, index })),
    emptyCount: page.headings.filter((h) => !normalizePersian(h.text)).length,
    duplicateCount: duplicateTexts.reduce((s, d) => s + d.count, 0),
    duplicateTexts,
    firstHeadingLevel: page.headings[0]?.level ?? null,
    levelCounts,
    jump,
    introWords: 0,
    sectionsWithoutSubheading: page.wordCount > 500 ? Math.max(0, levelCounts[2] - h3Count) : 0,
    deepestLevel: page.headings.reduce((max, h) => Math.max(max, h.level), 0),
  };

  const checks: CheckResult[] = [];
  const h1 = h1s[0]?.text ?? '';

  if (h1 && page.title) {
    const { ratio } = termOverlap(h1, page.title, 3);
    if (ratio < 0.3) {
      checks.push(makeCheck({
        id: 'headings.h1.title-consistency',
        category: 'technical-seo',
        title: 'H1 با عنوان صفحه هم‌خوان نیست',
        status: 'warning',
        severity: 'low',
        description: 'H1 و عنوان مرورگر موضوع یکسانی را بیان نمی‌کنند؛ مخاطب و موتور جست‌وجو ممکن است دو پیام متفاوت بگیرند.',
        evidence: [`H1: «${h1}»`, `Title: «${page.title}»`],
        recommendation: 'H1 و Title را با یک موضوع واحد هم‌راستا کنید (لزوماً یکسان نیستند، اما باید هم‌معنا باشند).',
        findingType: 'heuristic',
        confidence: 'medium',
        analysisKind: 'inferential',
        location: 'h1',
        weight: 1,
      }));
    }
  }

  if (h1 && page.visibleText) {
    const { ratio, missing } = termOverlap(h1, page.visibleText, 4);
    if (ratio < 0.5) {
      checks.push(makeCheck({
        id: 'headings.h1.content-alignment',
        category: 'technical-seo',
        title: 'H1 با محتوای صفحه ارتباط کمی دارد',
        status: 'warning',
        severity: 'medium',
        description: 'واژه‌های اصلی H1 در متن صفحه تکرار نشده‌اند؛ ممکن است محتوا موضوع اصلی عنوان را پوشش ندهد.',
        evidence: [
          `نسبت واژه‌های مشترک H1 و متن: ${Math.round(ratio * 100)}٪`,
          ...missing.slice(0, 5).map((w) => `واژهٔ غایب: ${w}`),
        ],
        recommendation: 'موضوع H1 را در پاراگراف‌های ابتدایی و بخش‌های اصلی صفحه به‌صورت طبیعی بپرورانید.',
        findingType: 'heuristic',
        confidence: 'medium',
        analysisKind: 'inferential',
        location: 'h1',
        weight: 1,
      }));
    }
  }

  if (page.wordCount > 800 && h3Count === 0 && h2Count > 0) {
    checks.push(makeCheck({
      id: 'headings.structure.depth',
      category: 'technical-seo',
      title: 'ساختار هدینگ‌ها کم‌عمق است',
      status: 'warning',
      severity: 'low',
      description: `صفحه حدود ${page.wordCount} کلمه و ${h2Count} H2 دارد اما هیچ H3 ندارد؛ بخش‌های بلند بدون زیربخش، پیمایش و استخراج را سخت می‌کنند.`,
      evidence: [`H2: ${h2Count}`, `H3: ${h3Count}`, `کلمات: ${page.wordCount}`],
      recommendation: 'بخش‌های بلند را با H3 به زیرموضوع‌های مشخص تقسیم کنید.',
      findingType: 'heuristic',
      confidence: 'medium',
      analysisKind: 'inferential',
      location: 'h2,h3',
      weight: 1,
    }));
  }

  if (h2Count === 0 && page.wordCount > 300) {
    checks.push(makeCheck({
      id: 'headings.h2.missing',
      category: 'technical-seo',
      title: 'هیچ H2 در صفحه وجود ندارد',
      status: 'warning',
      severity: 'medium',
      description: 'محتوای صفحه بخش‌بندی نشده است؛ ساختار بخش‌ها برای خواننده و بازیابی محتوا اهمیت دارد.',
      evidence: [`کلمات: ${page.wordCount}`, 'H2: 0'],
      recommendation: 'محتوا را به بخش‌های موضوعی با H2 تقسیم کنید.',
      findingType: 'verified',
      location: 'body',
      weight: 2,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'headings.summary',
      category: 'technical-seo',
      title: 'ساختار هدینگ‌ها منظم است',
      status: 'pass',
      severity: 'info',
      description: 'ترتیب سطوح، تعداد H1 و ارتباط عنوان‌ها با محتوا وضعیت قابل قبولی دارد.',
      evidence: [
        `H1: ${insight.h1Count} | H2: ${h2Count} | H3: ${h3Count}`,
        `عمیق‌ترین سطح: H${insight.deepestLevel || 0}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
