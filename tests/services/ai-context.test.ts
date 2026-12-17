import { describe, it, expect } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { buildPageContext, estimateTokens } from '@/services/ai/context';
import { articlePage } from '../fixtures/pages';

const analysis = analyzePage(articlePage);

describe('AI Context builder', () => {
  it('Context را از یافته‌های واقعی موتور می‌سازد', () => {
    const context = buildPageContext(analysis, { limit: 6000, includePageText: true });
    expect(context.fields['عنوان صفحه']).toBe(articlePage.title);
    expect(context.fields['URL']).toBe(articlePage.url);
    expect(context.fields['Intent صفحه (قاعده‌محور)']).toContain(analysis.insight.content.intent.primary);
    expect(context.fields['هدینگ‌ها']).toContain('H1:');
    expect(context.fields['متن صفحه']).toBeTruthy();
    expect(context.approxTokens).toBeGreaterThan(0);
    expect(context.includedSections.length).toBeGreaterThan(3);
  });

  it('حداکثر طول Context را رعایت می‌کند و برش را گزارش می‌دهد', () => {
    const limit = 800;
    const context = buildPageContext(analysis, { limit, includePageText: true });
    const total = Object.values(context.fields).reduce((sum, value) => sum + value.length, 0);
    expect(total).toBeLessThanOrEqual(limit + 100);
    expect(context.truncated).toBe(true);
  });

  it('وقتی متن صفحه لازم نیست، آن را نمی‌فرستد', () => {
    const context = buildPageContext(analysis, { limit: 6000, includePageText: false });
    expect(context.fields['متن صفحه']).toBeUndefined();
    expect(context.fields['یافته‌های کلیدی (اندازه‌گیری‌شده)']).toBeTruthy();
  });

  it('فیلدهای اضافی تسک را در اولویت اول قرار می‌دهد', () => {
    const context = buildPageContext(analysis, {
      limit: 6000,
      includePageText: false,
      extra: { مشکل: 'بدون متا دیسکریپشن', شواهد: 'meta[name=description] خالی است' },
    });
    expect(Object.keys(context.fields)[0]).toBe('مشکل');
    expect(context.fields['شواهد']).toContain('description');
  });

  it('هدینگ‌های تکراری را حذف می‌کند', () => {
    const duplicated = analyzePage({
      ...articlePage,
      headings: [...articlePage.headings, ...articlePage.headings],
    });
    const context = buildPageContext(duplicated, { limit: 6000, includePageText: false });
    const lines = (context.fields['هدینگ‌ها'] ?? '').split('\n');
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('تخمین توکن متناسب با طول متن است', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });

  it('Context خالی صفحهٔ بدون محتوا را بدون خطا مدیریت می‌کند', () => {
    const context = buildPageContext(analyzePage({ ...articlePage, headings: [], visibleText: '', jsonLd: [] }), { limit: 6000 });
    expect(context.fields['عنوان صفحه']).toBeTruthy();
    expect(context.truncated).toBe(false);
  });
});
