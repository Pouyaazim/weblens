import { describe, it, expect } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { buildReport } from '@/services/reporting/report-builder';
import { exportHtml, exportJson } from '@/services/reporting/export';
import { articlePage } from '../fixtures/pages';

describe('Report Builder and Export', () => {
  it('همهٔ بخش‌های گزارش حرفه‌ای را می‌سازد', () => {
    const report = buildReport(analyzePage(articlePage));
    const ids = report.sections.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining([
      'executive', 'technical', 'content', 'signals', 'geo', 'structured-data',
      'performance', 'issues', 'strengths', 'action-plan', 'limitations',
    ]));
    expect(report.overall).toBeGreaterThanOrEqual(0);
    expect(report.limitations.length).toBeGreaterThan(0);
  });

  it('گزارش HTML شامل یافته‌ها، برنامهٔ اقدام و محدودیت‌هاست', () => {
    const result = analyzePage(articlePage);
    const html = exportHtml(result);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('برنامهٔ اقدام');
    expect(html).toContain('محدودیت‌ها');
    expect(html).toContain('یافته‌ها با شواهد');
    for (const issue of result.issues.slice(0, 3)) {
      expect(html).toContain(issue.title.replace(/&/g, '&amp;'));
    }
  });

  it('عنوان مخرب را در HTML خروجی فرار می‌دهد', () => {
    const result = analyzePage(articlePage);
    const malicious = { ...result, title: '<script>alert(1)</script>' };
    const html = exportHtml(malicious);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('خروجی JSON قابل تجزیه و شامل engineVersion است', () => {
    const result = analyzePage(articlePage);
    const json = JSON.parse(exportJson(result)) as Record<string, unknown>;
    expect(json.engineVersion).toBe(result.engineVersion);
    expect(Array.isArray(json.issues)).toBe(true);
  });
});
