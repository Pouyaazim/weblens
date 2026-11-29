import { describe, it, expect } from 'vitest';
import { analyzeContent } from '@/engines/content/intelligence';
import { makePage } from '../helpers';
import { articlePage, emptyPage, productPage } from '../fixtures/pages';

describe('Content Intelligence', () => {
  it('Intent تراکنشی صفحهٔ محصول را با شواهد تشخیص می‌دهد', () => {
    const { insight } = analyzeContent(productPage);
    expect(insight.intent.primary).toBe('transactional');
    expect(insight.intent.confidence).toBe('high');
    expect(insight.intent.evidence.length).toBeGreaterThan(0);
    expect(insight.intent.signals.transactionalTerms).toBeGreaterThan(0);
    expect(insight.intent.signals.priceSignals).toBeGreaterThan(0);
    expect(insight.intent.method).toBe('deterministic');
  });

  it('Intent آموزشی مقاله را با شواهد تشخیص می‌دهد', () => {
    const { insight } = analyzeContent(articlePage);
    expect(insight.intent.primary).toBe('informational');
    expect(insight.intent.signals.questionCount).toBe(2);
    expect(insight.intent.limitations.length).toBeGreaterThan(0);
  });

  it('متریک‌های محتوا را از متن واقعی محاسبه می‌کند', () => {
    const { insight } = analyzeContent(articlePage);
    expect(insight.metrics.wordCount).toBe(620);
    expect(insight.metrics.uniqueWordRatio).toBeGreaterThan(0);
    expect(insight.metrics.averageSentenceWords).toBeGreaterThan(0);
    expect(insight.metrics.externalReferenceCount).toBe(2);
    expect(insight.metrics.hasAuthor).toBe(true);
    expect(insight.metrics.hasDates).toBe(true);
  });

  it('موجودیت‌ها را از Schema و متن استخراج می‌کند', () => {
    const { insight } = analyzeContent(articlePage);
    expect(insight.entities.length).toBeGreaterThan(0);
    expect(insight.entities.some((e) => e.source === 'schema')).toBe(true);
    expect(insight.entities.some((e) => e.kind === 'person')).toBe(true);
  });

  it('شکاف‌های واقعی محتوا را فهرست می‌کند', () => {
    const { insight } = analyzeContent(productPage);
    expect(insight.gaps.some((g) => g.includes('نویسنده'))).toBe(true);
    expect(insight.gaps.some((g) => g.includes('تاریخ'))).toBe(true);
  });

  it('صفحهٔ خالی را بدون خطا تحلیل می‌کند', () => {
    const { insight, checks } = analyzeContent(emptyPage);
    expect(insight.metrics.wordCount).toBe(0);
    expect(insight.entities).toEqual([]);
    expect(checks.length).toBeGreaterThan(0);
  });

  it('هیچ بررسی محتوایی با شناسهٔ تکراری تولید نمی‌شود', () => {
    const { checks } = analyzeContent(makePage());
    expect(new Set(checks.map((c) => c.id)).size).toBe(checks.length);
  });
});
