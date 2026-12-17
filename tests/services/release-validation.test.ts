import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { attachSearchEvidence } from '@/engines/v2/search-evidence';
import { attachProbeEvidence, collectProbeLinks, describeLink } from '@/services/extraction/local-probe';
import { compareReports } from '@/services/reporting/compare';
import { exportHtml, exportJson } from '@/services/reporting/export';
import { loadSearchVisibility, type SearchVisibility } from '@/services/visibility/search';
import { requestCrux } from '@/services/performance/pagespeed';
import { makePage } from '../helpers';

const observedAt = '2026-12-17T00:00:00Z';
const search: SearchVisibility = {
  provider: 'google', property: 'sc-domain:example.com', page: 'https://example.com/', dimension: 'date',
  receivedAt: observedAt, period: { start: '2026-12-01', end: '2026-12-10' }, rowLimit: 100, rows: [],
};
afterEach(() => vi.unstubAllGlobals());

describe('release validation', () => {
  it('does not pass empty search observations or adverse inspection verdicts', () => {
    const report = analyzePage(makePage()).evidenceReport!;
    const inspection = { verdict: 'FAIL', coverage: 'Excluded', lastCrawl: null, googleCanonical: null, userCanonical: null };
    const result = attachSearchEvidence(report, { ...search, inspection });
    expect(result.observations.find(({ id }) => id === 'visibility.google-search')).toMatchObject({ status: 'unavailable', confidence: null });
    expect(result.observations.find(({ id }) => id === 'indexability.google-index')).toMatchObject({ status: 'warning', observed: 'Excluded' });
  });

  it('preserves coverage changes for the same status when the source changes', () => {
    const before = analyzePage(makePage());
    const evidence = before.evidenceReport!;
    const after = { ...before, evidenceReport: attachSearchEvidence(evidence, search) };
    expect(compareReports(before, after)).toContainEqual(expect.objectContaining({
      id: 'visibility.google-search', direction: 'coverage',
    }));
  });

  it('treats a policy-stopped redirect as unavailable and exports provider provenance', () => {
    const result = analyzePage(makePage());
    const evidence = attachProbeEvidence(result.evidenceReport!, {
      page: { state: 'out-of-scope', chain: [{ url: result.url, status: 302, robots: null, contentType: null }], body: null },
      robots: null, checkedAt: observedAt, agent: 'test',
    }, result.url);
    expect(evidence.observations.find(({ id }) => id === 'crawlability.http-probe')?.status).toBe('unavailable');
    const withSources = { ...result, evidenceReport: evidence, searchVisibility: [{ ...search, inspectionError: { status: 429, retryAt: null } }] };
    expect(exportHtml(withSources)).toContain('URL Inspection در دسترس نیست · 429');
    expect(exportHtml(withSources)).toContain('2026-12-01 تا 2026-12-10');
    expect(JSON.parse(exportJson(withSources)).searchVisibility[0].inspectionError.status).toBe(429);
  });

  it('keeps Search Analytics data when the separately authorized URL Inspection request is rate limited', async () => {
    const request = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ rows: [
      { keys: ['2026-12-08'], clicks: 1, impressions: 2, ctr: 0.5, position: 4 },
    ] }))).mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '60' } }));
    vi.stubGlobal('fetch', request);
    const data = await loadSearchVisibility({
      provider: 'google', property: search.property, page: search.page, credential: 'test-token',
      dimension: 'date', start: '2026-12-01', end: '2026-12-10', inspect: true,
    });
    expect(data.rows).toHaveLength(1);
    expect(data.inspectionError).toMatchObject({ status: 429, retryAt: expect.any(Number) });
    expect(String(request.mock.calls[1]?.[0])).toBe('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
    expect(JSON.parse(request.mock.calls[1]?.[1].body)).toEqual({ inspectionUrl: search.page, siteUrl: search.property });
    expect(JSON.stringify(data)).not.toContain('test-token');
  });

  it('uses the page and phone form factor for a CrUX request and never stores the key', async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ record: {
      key: { url: search.page, formFactor: 'PHONE' }, metrics: { interaction_to_next_paint: { percentiles: { p75: 110 } } },
      collectionPeriod: { firstDate: { year: 2026, month: 11, day: 16 }, lastDate: { year: 2026, month: 12, day: 13 } },
    } })));
    vi.stubGlobal('fetch', request);
    const data = await requestCrux(search.page, 'mobile', 'test-key');
    expect(request.mock.calls[0]?.[0]).toBe('https://chromeuxreport.googleapis.com/v1/records:queryRecord');
    expect(JSON.parse(request.mock.calls[0]?.[1].body)).toEqual({ url: search.page, formFactor: 'PHONE' });
    expect(data.samples).toEqual([{ name: 'INP', unit: 'ms', method: 'field', value: 110 }]);
    expect(JSON.stringify(data)).not.toContain('test-key');
  });

  it('samples internal and external targets and distinguishes a rate limit from a broken link', () => {
    const urls = Array.from({ length: 20 }, (_, index) => index < 10 ? `/path${index}` : `https://outside.test/path${index}`);
    const selected = collectProbeLinks(makePage({
      links: urls.map((href) => ({ href, text: '', rel: '', target: null, isInternal: false })),
    }));
    expect(selected).toMatchObject({ internal: 10, external: 10 });
    expect(selected.urls).toHaveLength(12);
    expect(selected.urls.filter((url) => new URL(url).hostname === 'outside.test')).toHaveLength(6);
    const url = selected.urls[0]!;
    const check = (status: number) => ({
      url, result: { state: 'complete' as const, body: null, chain: [{ url, status, robots: null, contentType: null }] },
    });
    expect(describeLink(check(429))).toBe('transient');
    expect(describeLink(check(410))).toBe('broken');
    expect(describeLink({ url, result: null, reason: 'time-budget' })).toBe('time-budget');
  });

  it.each([[404, 'pass'], [410, 'pass'], [429, 'unavailable'], [503, 'unavailable']] as const)(
    'records robots HTTP %i with status %s without inferring actual indexing', (status, expected) => {
      const result = analyzePage(makePage());
      const observed = attachProbeEvidence(result.evidenceReport!, {
        page: { state: 'complete', chain: [{ url: result.url, status: 200, robots: null, contentType: 'text/html' }], body: null },
        robots: { state: 'complete', chain: [{ url: 'https://example.com/robots.txt', status, robots: null, contentType: null }], body: null },
        checkedAt: observedAt, agent: 'fixture',
      }, result.url);
      expect(observed.observations.find(({ id }) => id === 'crawlability.googlebot-rep')?.status).toBe(expected);
      expect(observed.observations.find(({ id }) => id === 'indexability.google-index')?.status).toBe('unavailable');
    },
  );
});
