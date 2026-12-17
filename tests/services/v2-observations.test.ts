import { afterEach, describe, expect, it, vi } from 'vitest';
import { fieldVitalBand, parsePageSpeed } from '@/services/performance/pagespeed';
import { verifySemanticFindings } from '@/services/ai/evidence-analysis';
import { loadSearchVisibility } from '@/services/visibility/search';
import { parseCitationExperiment, summarizeCitations } from '@/services/visibility/citations';
import { compareReports } from '@/services/reporting/compare';
import { attachProbeEvidence } from '@/services/extraction/local-probe';
import { attachSemanticEvidence } from '@/engines/v2/semantic-evidence';
import { analyzePage } from '@/services/analysis-service';
import { makePage } from '../helpers';

afterEach(() => vi.unstubAllGlobals());

describe('V2 supplemental observations', () => {
  it('keeps CrUX page data and Lighthouse data separate', () => {
    const page = 'https://example.com/';
    const lab = { finalUrl: page, audits: { 'largest-contentful-paint': { numericValue: 1200, numericUnit: 'millisecond' } } };
    const metrics = { INTERACTION_TO_NEXT_PAINT: { percentile: 172 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 12 } };
    const report = parsePageSpeed({ lighthouseResult: lab, loadingExperience: { id: page, origin_fallback: false, metrics } }, page, 'mobile', 'now');
    expect(report.samples).toEqual([
      { name: 'LCP', value: 1200, method: 'lab', unit: 'ms' },
      { name: 'INP', value: 172, method: 'field', unit: 'ms' },
      { name: 'CLS', value: 0.12, method: 'field', unit: 'ratio' },
    ]);
    expect(parsePageSpeed({ loadingExperience: { id: page, origin_fallback: true, metrics } }, page, 'desktop', 'now').samples).toEqual([]);
    expect(report.samples.map(fieldVitalBand)).toEqual([null, 'good', 'needs-improvement']);
  });

  it('discards fabricated quotes and rejects duplicate semantic criteria', () => {
    const source = 'This exact sentence supports the stated topic.';
    const finding = { criterion: 'topic', state: 'supported', explanation: 'Found', recommendation: '', quote: source, confidence: 'medium' };
    expect(verifySemanticFindings({ findings: [finding, { ...finding, criterion: 'intent', quote: 'This phrase is entirely fabricated.' }] }, source))
      .toMatchObject({ findings: [{ ...finding, offset: 0 }], unavailable: expect.arrayContaining(['intent']) });
    expect(() => verifySemanticFindings({ findings: [finding, finding] }, source)).toThrow();
    const evidence = analyzePage(makePage()).evidenceReport;
    if (!evidence) throw new Error('Expected evidence report');
    const updated = attachSemanticEvidence(evidence, {
      ...verifySemanticFindings({ findings: [finding] }, source), rubricVersion: 'weblens-content-geo-1', model: 'test/model',
      measuredAt: '2026-12-16T15:00:00Z', root: 'main', evaluatedCharacters: source.length, partialSnapshot: false,
    });
    expect(updated.evaluator?.model).toBe('test/model');
    expect(updated.observations.find(({ id }) => id === 'content.semantic.topic')).toMatchObject({
      status: 'pass', evidence: source, dataSource: 'ai-model',
    });
    expect(updated.coverage.geo.unavailable).toBeGreaterThan(0);
  });

  it('sends GSC credentials only to the fixed URL and preserves observations', async () => {
    const fakeFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      rows: [{ keys: ['keyword'], clicks: 1, impressions: 2, ctr: 0.5, position: 3 }],
    })));
    vi.stubGlobal('fetch', fakeFetch);
    const result = await loadSearchVisibility({ provider: 'google', property: 'sc-domain:example.com', page: 'https://example.com/#section',
      credential: 'temporary', dimension: 'query', start: '2026-01-01', end: '2026-01-31' });
    expect(String(fakeFetch.mock.calls[0]?.[0])).toMatch(/^https:\/\/searchconsole\.googleapis\.com\//);
    expect(fakeFetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error', credentials: 'omit', headers: { Authorization: 'Bearer temporary' } });
    expect(result.rows[0]).toMatchObject({ key: 'keyword', clicks: 1, position: 3 });
    expect(JSON.stringify(result)).not.toContain('temporary');
  });

  it('parses documented Bing date rows and does not invent a CTR for zero impressions', async () => {
    const fakeFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      d: [{ Query: 'keyword', Clicks: 0, Impressions: 0, AvgImpressionPosition: 0, Date: '/Date(1316156400000-0700)/' }],
    })));
    vi.stubGlobal('fetch', fakeFetch);
    const report = await loadSearchVisibility({ provider: 'bing', property: 'https://example.com/', page: 'https://example.com/page',
      credential: 'temporary', dimension: 'date', start: '', end: '' });
    expect(report.rows[0]).toMatchObject({ date: '/Date(1316156400000-0700)/', ctr: null });
    expect(report.dimension).toBe('query');
    expect(String(fakeFetch.mock.calls[0]?.[0])).toMatch(/^https:\/\/ssl\.bing\.com\/webmaster\/api\.svc\/json\/GetPageQueryStats/);
  });

  it('counts one citation per matching run and preserves the controlled conditions', () => {
    const run = { query: 'Q', platform: 'P', model: 'M', date: '2026-01-01T00:00:00Z', language: 'fa', region: 'IR',
      answer: 'Example is a brand.', citations: ['https://example.com/page', 'https://example.com/page#section'] };
    const experiment = parseCitationExperiment('example', JSON.stringify([run, { ...run, answer: 'Other', citations: [] }]));
    expect(summarizeCitations(experiment, 'https://example.com/page')).toEqual([
      { query: 'Q', platform: 'P', model: 'M', language: 'fa', region: 'IR', runs: 2, mentions: 1, citations: 1 },
    ]);
  });

  it('compares same-version reports and attaches network evidence without reusing the HTML status', () => {
    const before = analyzePage(makePage({ title: '' }));
    const after = analyzePage(makePage());
    expect(compareReports(before, after)).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'technical.title', direction: 'better' })]));
    if (!after.evidenceReport) throw new Error('Expected evidence report');
    const remote = attachProbeEvidence(after.evidenceReport, {
      checkedAt: '2026-12-16T12:00:00Z', agent: 'WebLensSEOProbe/2.0', robots: null,
      page: { state: 'complete', body: null, chain: [{ url: after.url, status: 200, robots: 'googlebot: noindex', contentType: 'text/html' }] },
    }, after.url);
    expect(remote.observations.find(({ id }) => id === 'indexability.header-robots')).toMatchObject({ dataSource: 'local-http', observed: 'googlebot: noindex' });
    expect(compareReports(before, { ...after, evidenceReport: remote })).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'indexability.header-robots', direction: 'coverage' }),
    ]));
    expect(compareReports(before, { ...after, evidenceReport: { ...remote, criteriaVersion: '2.0.0-preview.2' } })).toBeNull();
  });
});
