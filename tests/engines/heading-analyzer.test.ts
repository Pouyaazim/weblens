import { describe, it, expect } from 'vitest';
import { analyzeHeadings } from '@/engines/seo/heading-analyzer';
import { makePage } from '../helpers';
import { articlePage, malformedPage } from '../fixtures/pages';

describe('Heading Analyzer', () => {
  it('ساختار هدینگ صفحهٔ مقاله را درست توصیف می‌کند', () => {
    const { insight, checks } = analyzeHeadings(articlePage);
    expect(insight.h1Count).toBe(1);
    expect(insight.levelCounts[2]).toBe(3);
    expect(insight.levelCounts[3]).toBe(2);
    expect(insight.jump).toBeNull();
    expect(checks.find((c) => c.id === 'headings.summary')?.status).toBe('pass');
  });

  it('پرش سطح، هدینگ تکراری و H1 ناهمخوان را شناسایی می‌کند', () => {
    const { insight, checks } = analyzeHeadings(malformedPage);
    expect(insight.jump).toEqual({ from: 1, to: 3, index: 1 });
    expect(insight.duplicateTexts[0]?.text).toBe('آموزش آشپزی سنتی');
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('headings.h1.title-consistency');
    expect(ids).toContain('headings.h1.content-alignment');
  });

  it('نبود H2 در صفحهٔ طولانی را گزارش می‌کند', () => {
    const { checks } = analyzeHeadings(makePage({ wordCount: 600, headings: [{ level: 1, text: 'راهنمای کامل سئو' }] }));
    expect(checks.find((c) => c.id === 'headings.h2.missing')?.status).toBe('warning');
  });

  it('ساختار کم‌عمق را برای محتوای بلند هشدار می‌دهد', () => {
    const page = makePage({
      wordCount: 900,
      headings: [
        { level: 1, text: 'راهنمای کامل سئو' },
        { level: 2, text: 'بخش اول' },
        { level: 2, text: 'بخش دوم' },
      ],
    });
    expect(analyzeHeadings(page).checks.some((c) => c.id === 'headings.structure.depth')).toBe(true);
  });

  it('صفحهٔ بدون هدینگ را بدون خطا پردازش می‌کند', () => {
    const { insight } = analyzeHeadings(makePage({ headings: [] }));
    expect(insight.h1Count).toBe(0);
    expect(insight.deepestLevel).toBe(0);
  });
});
