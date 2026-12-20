import { describe, it, expect } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { buildReport } from '@/services/reporting/report-builder';
import { exportHtml, exportJson, exportMarkdown, prepareExport } from '@/services/reporting/export';
import { sliceAnalysis } from '@/services/reporting/sections';
import { dedupeFindings } from '@/services/reporting/plain';
import { buildPdfFromJpegPages } from '@/services/reporting/pdf';
import { articlePage } from '../fixtures/pages';

describe('Report Builder and Export', () => {
  it('همهٔ بخش‌های گزارش حرفه‌ای را می‌سازد', () => {
    const report = buildReport(analyzePage(articlePage));
    const ids = report.sections.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining([
      'executive', 'technical', 'content', 'signals', 'geo', 'structured-data',
      'performance', 'issues', 'strengths', 'action-plan',
    ]));
    expect(ids).not.toContain('limitations');
    expect(report.overall).toBeGreaterThanOrEqual(0);
  });

  it('گزارش HTML شامل مشکل، راه‌حل و برنامهٔ اقدام است و بخش محدودیت‌ها ندارد', () => {
    const result = analyzePage(articlePage);
    const html = exportHtml(result);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).not.toContain('محدودیت‌ها');
    expect(html).toContain('مشکلات و راه‌حل‌ها');
    expect(html).not.toContain('چرا مهم است');
    expect(html).toContain('راه‌حل');
    for (const issue of dedupeFindings(result.issues).slice(0, 3)) {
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
    expect(exportJson(result)).not.toContain('"limitations"');
  });

  it('هیچ قالب و بخشی محدودیت‌ها را خروجی نمی‌دهد', () => {
    const result = analyzePage(articlePage);
    for (const section of ['all', 'summary', 'technical', 'content', 'geo', 'issues', 'actions'] as const) {
      for (const format of ['html', 'md', 'json', 'pdf'] as const) {
        const { content } = prepareExport(result, format, section);
        expect(content).not.toContain('محدودیت‌ها');
        expect(content).not.toContain('"limitations"');
      }
    }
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

  it('باینری استاندارد PDF چندصفحه‌ای A4 می‌سازد', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdfBytes = buildPdfFromJpegPages([
      { bytes: fakeJpeg, width: 1588, height: 2246 },
      { bytes: fakeJpeg, width: 1588, height: 2246 },
    ]);
    const text = new TextDecoder('latin1').decode(pdfBytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(text).toContain('xref\n0 9\n');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
