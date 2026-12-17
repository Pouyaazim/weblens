import { describe, expect, it } from 'vitest';
import { analyzeEvidence } from '@/engines/v2/report';
import { scoreEvidence } from '@/engines/v2/scoring';
import { analyzePage } from '@/services/analysis-service';
import { exportHtml, exportJson } from '@/services/reporting/export';
import { makePage } from '../helpers';

describe('V2 evidence preview', () => {
  it('attaches versioned observations to the existing analysis', () => {
    const result = analyzePage(makePage({ title: 'کوتاه', metaDescription: ' ' }));
    expect(result.algorithmVersion).toBe('V1');
    expect(result.evidenceReport?.criteriaVersion).toBe('2.0.0-preview.5');
    expect(result.evidenceReport?.observations.slice(0, 2).map((item) => item.status)).toEqual(['pass', 'warning']);
  });

  it('keeps JSON syntax and missing data distinct', () => {
    const absent = analyzeEvidence(makePage({ jsonLd: [] }));
    expect(absent.coverage.technical.notApplicable).toBe(1);
    expect(absent.coverage.search.unavailable).toBe(1);
    expect(absent.coverage.citations.unavailable).toBe(1);
    const malformed = analyzeEvidence(makePage({ jsonLd: [{ raw: '{', parseError: 'SyntaxError', parsed: null, types: [] }] }));
    expect(malformed.observations.find(({ id }) => id === 'technical.json-ld-syntax')?.status).toBe('fail');
  });

  it('identifies scoped noindex without assuming actual index status', () => {
    const report = analyzeEvidence(makePage({
      metas: [{ name: 'Googlebot', property: '', content: 'nofollow, NONE' }],
    }));
    expect(report.observations.find(({ id }) => id === 'indexability.googlebot-meta')?.status).toBe('warning');
    expect(report.observations.find(({ id }) => id === 'indexability.google-index')?.status).toBe('unavailable');
  });

  it('scores applicable statuses, rejects repeated metrics, and withholds incomplete scores', () => {
    const observations = analyzeEvidence(makePage({ metaDescription: '', jsonLd: [] })).observations;
    const measured = observations.slice(0, 3);
    const weights = new Map([...measured, ...observations.filter(({ id }) => id === 'technical.vitals-field')]
      .map(({ id }) => [id, { value: 1, basis: 'test fixture' }]));
    expect(scoreEvidence(measured, weights)).toMatchObject({ score: 75, total: 2, earned: 1.5 });
    expect(scoreEvidence(observations, weights)).toMatchObject({ score: null, weightedCoverage: 2 / 3 });
    expect(scoreEvidence(measured, new Map()).score).toBeNull();
    expect(() => scoreEvidence([...measured, ...measured.slice(0, 1)], weights)).toThrow('Duplicate metric');
  });

  it('separates search visibility and overlapping navigation from readiness', () => {
    const observations = analyzeEvidence(makePage()).observations;
    const weight = { value: 1, basis: 'test fixture' };
    expect(() => scoreEvidence(observations, new Map([['visibility.google-search', weight]]))).toThrow('Visibility');
    expect(() => scoreEvidence(observations, new Map([
      ['crawlability.navigation-status', weight], ['crawlability.navigation-redirects', weight],
    ]))).toThrow('Overlapping observations');
  });

  it('exports the V2 preview and escapes evidence in HTML', () => {
    const result = analyzePage(makePage({ title: '<script>alert(1)</script>' }));
    expect(exportJson(result)).toContain('"algorithmVersion": "V2"');
    const html = exportHtml(result);
    expect(html).toContain('technical.title');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    const legacy = { ...result, evidenceReport: undefined };
    expect(exportHtml(legacy)).not.toContain('technical.title');
  });
});
