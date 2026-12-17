import { describe, it, expect } from 'vitest';
import { analyzePage, dedupeChecks, ENGINE_VERSION } from '@/services/analysis-service';
import { makeCheck } from '@/engines/shared/check';
import { articlePage, emptyPage, largePage, malformedPage, productPage } from '../fixtures/pages';

describe('Analysis Service Integration', () => {
  it('شناسهٔ همهٔ بررسی‌ها یکتاست (بدون تکرار متادیتا)', () => {
    const result = analyzePage(articlePage);
    const ids = result.checks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('همهٔ بخش‌های Insight را تولید می‌کند', () => {
    const result = analyzePage(articlePage);
    expect(result.insight.metadata).toBeDefined();
    expect(result.insight.headings).toBeDefined();
    expect(result.insight.links).toBeDefined();
    expect(result.insight.images).toBeDefined();
    expect(result.insight.structuredData).toBeDefined();
    expect(result.insight.performance.available).toBe(true);
    expect(result.insight.crawlability).toBeDefined();
    expect(result.insight.content.intent.primary).toBeDefined();
    expect(result.insight.geo.dimensions).toHaveLength(6);
    expect(result.insight.searchSignals.signals.length).toBeGreaterThan(5);
  });

  it('یافته‌ها، برنامهٔ اقدام و پوشش را از بررسی‌ها می‌سازد', () => {
    const result = analyzePage(articlePage);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(new Set(result.issues.map((i) => i.id)).size).toBe(result.issues.length);
    expect(result.actionPlan.length).toBeGreaterThan(0);
    expect(result.coverage.total).toBe(result.checks.length);
    expect(result.engineVersion).toBe(ENGINE_VERSION);
  });

  it('محدودیت‌های صریح را گزارش می‌کند و هیچ CWV جعلی ندارند', () => {
    const result = analyzePage(articlePage);
    const text = result.limitations.join(' ');
    expect(text).toContain('Core Web Vitals');
    expect(text).toContain('robots.txt');
    expect(text).toContain('Rich Results');
    expect(JSON.stringify(result.insight.performance)).not.toContain('lcp');
  });

  it('تحلیل قطعی و تکرارپذیر است', () => {
    const a = analyzePage(articlePage);
    const b = analyzePage(articlePage);
    expect(a.scores).toEqual(b.scores);
    expect(a.checks.map((c) => `${c.id}:${c.status}`)).toEqual(b.checks.map((c) => `${c.id}:${c.status}`));
    expect(a.issues.map((i) => i.id)).toEqual(b.issues.map((i) => i.id));
  });

  it('صفحهٔ خالی را بدون خطا تحلیل می‌کند', () => {
    const result = analyzePage(emptyPage);
    expect(result.checks.length).toBeGreaterThan(0);
    expect(result.scores.overall).toBeGreaterThanOrEqual(0);
    expect(result.scores.overall).toBeLessThanOrEqual(100);
    expect(result.insight.content.metrics.wordCount).toBe(0);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('صفحهٔ آشفته (JSON-LD نامعتبر، Alt بد، noindex) را تحلیل می‌کند', () => {
    const result = analyzePage(malformedPage);
    const ids = result.issues.map((i) => i.id);
    expect(ids).toContain('schema.syntax.invalid');
    expect(ids).toContain('images.alt.quality');
    expect(ids).toContain('metadata.robots.indexability');
    expect(result.insight.metadata.robots.noindex).toBe(true);
  });

  it('صفحهٔ بزرگ را بدون تکرار شناسه پردازش می‌کند', () => {
    const result = analyzePage(largePage);
    const ids = result.checks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.insight.headings.levelCounts[2]).toBe(20);
  });

  it('صفحهٔ محصول، Intent تراکنشی را در نتیجهٔ نهایی می‌آورد', () => {
    const result = analyzePage(productPage);
    expect(result.insight.content.intent.primary).toBe('transactional');
    expect(result.insight.content.entities.some((e) => e.kind === 'product')).toBe(true);
  });

  it('همهٔ یافته‌ها Evidence و Confidence دارند', () => {
    const result = analyzePage(malformedPage);
    for (const issue of result.issues) {
      expect(issue.evidence.length).toBeGreaterThan(0);
      expect(['high', 'medium', 'low']).toContain(issue.confidence);
      expect(issue.priority).toBeGreaterThanOrEqual(0);
      expect(issue.priority).toBeLessThanOrEqual(100);
    }
  });

  it('dedupeChecks شواهد را ادغام و شدیدترین وضعیت را حفظ می‌کند', () => {
    const pass = makeCheck({ id: 'same', title: 'الف', status: 'pass', severity: 'info', evidence: ['a'] });
    const fail = makeCheck({ id: 'same', title: 'ب', status: 'fail', severity: 'high', evidence: ['b'] });
    const merged = dedupeChecks([pass, fail]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.status).toBe('fail');
    expect(merged[0]?.evidence).toEqual(['a', 'b']);
  });
});
