import { describe, it, expect } from 'vitest';
import { analyzeContent } from '@/engines/content/intelligence';
import { analyzeGeoIntelligence } from '@/engines/geo/intelligence';
import { articlePage, emptyPage } from '../fixtures/pages';

describe('GEO Intelligence', () => {
  it('شش بُعد GEO را با امتیاز و شواهد تولید می‌کند', () => {
    const content = analyzeContent(articlePage);
    const { insight } = analyzeGeoIntelligence(articlePage, content.insight);
    expect(insight.dimensions).toHaveLength(6);
    for (const dim of insight.dimensions) {
      expect(dim.score).toBeGreaterThanOrEqual(0);
      expect(dim.score).toBeLessThanOrEqual(100);
      expect(dim.evidence.length).toBeGreaterThan(0);
      expect(dim.measured).toBe(true);
    }
    expect(insight.readiness).toBeGreaterThan(50);
  });

  it('روش محاسبه را مستند می‌کند', () => {
    const content = analyzeContent(articlePage);
    const { insight } = analyzeGeoIntelligence(articlePage, content.insight);
    expect(insight.method).toContain('میانگین');
    expect(insight.method).toContain('معیار داخلی');
  });

  it('هیچ تضمین Citation یا نام مدل به‌عنوان ادعای اعتبار ارائه نمی‌کند', () => {
    const content = analyzeContent(articlePage);
    const { insight } = analyzeGeoIntelligence(articlePage, content.insight);
    const text = [insight.method, ...insight.limitations].join(' ');
    expect(text).toContain('تضمین');
    expect(text).toContain('ChatGPT');
  });

  it('برای صفحهٔ خالی امتیاز پایین و یافتهٔ قابل اقدام تولید می‌کند', () => {
    const content = analyzeContent(emptyPage);
    const { insight, checks } = analyzeGeoIntelligence(emptyPage, content.insight);
    expect(insight.readiness).toBeLessThan(50);
    expect(checks.some((c) => c.status === 'warning')).toBe(true);
  });

  it('برای صفحهٔ آماده، بُعد پاسخ‌دهی و استناد را در نقاط قوت می‌آورد', () => {
    const content = analyzeContent(articlePage);
    const { insight } = analyzeGeoIntelligence(articlePage, content.insight);
    const answerability = insight.dimensions.find((d) => d.key === 'answerability');
    const citation = insight.dimensions.find((d) => d.key === 'citation-readiness');
    expect(answerability?.score).toBeGreaterThanOrEqual(50);
    expect(citation?.score).toBe(100);
  });
});
