import { describe, it, expect } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { buildReport } from '@/services/reporting/report-builder';
import { exportHtml, exportJson, exportMarkdown, prepareExport } from '@/services/reporting/export';
import { sliceAnalysis } from '@/services/reporting/sections';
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

  it('خروجی Markdown و برش بخشی درست کار می‌کند', () => {
    const result = analyzePage(articlePage);
    const md = exportMarkdown(result, 'summary');
    expect(md).toContain('# گزارش WebLens');
    expect(md).toContain('خلاصه و امتیازها');
    expect(md).toContain('| کلی |');

    const sliced = sliceAnalysis(result, 'actions');
    expect(sliced.checks).toEqual([]);
    expect(sliced.issues).toEqual([]);
    expect(sliced.actionPlan.length).toBeGreaterThan(0);

    const prepared = prepareExport(result, 'md', 'issues');
    expect(prepared.filename).toContain('issues');
    expect(prepared.filename.endsWith('.md')).toBe(true);
    expect(prepared.print).toBe(false);

    const pdf = prepareExport(result, 'pdf', 'all');
    expect(pdf.print).toBe(true);
    expect(pdf.content).toContain('<!DOCTYPE html>');
  });
});
