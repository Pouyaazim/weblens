import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareCitationExperiments, parseCitationResponse, runCitationQuerySet, type CitationExperiment } from '@/services/visibility/citations';
import { withGoogleAccess } from '@/services/visibility/google-auth';
import { parseRetryAfter, SearchProviderError } from '@/services/visibility/search';
import { checkVocabulary, readVocabulary } from '@/services/extraction/schema-vocabulary';
import { parseCrux } from '@/services/performance/pagespeed';

afterEach(() => vi.unstubAllGlobals());

describe('V2 provider and evidence controls', () => {
  it('evicts an expired Google access token and retries only once', async () => {
    const getAuthToken = vi.fn().mockResolvedValueOnce({ token: 'expired' }).mockResolvedValueOnce({ token: 'fresh' });
    const removeCachedAuthToken = vi.fn().mockResolvedValue(undefined);
    const operation = vi.fn().mockRejectedValueOnce(new SearchProviderError(401)).mockResolvedValueOnce('observed');
    await expect(withGoogleAccess(operation, { getAuthToken, removeCachedAuthToken })).resolves.toBe('observed');
    expect(removeCachedAuthToken).toHaveBeenCalledWith({ token: 'expired' });
    expect(getAuthToken.mock.calls).toEqual([[{ interactive: true }], [{ interactive: false }]]);
    expect(operation.mock.calls).toEqual([['expired'], ['fresh']]);
    expect(parseRetryAfter('20', 1000)).toBe(21000);
  });

  it('classifies only official annotation URLs and keeps failed API attempts out of the denominator', async () => {
    const response = { status: 'completed', model: 'actual-model', output: [
      { type: 'web_search_call', status: 'completed' },
      { type: 'message', content: [{ type: 'output_text', text: 'Brand answer https://uncited.example/',
        annotations: [{ type: 'url_citation', url: 'https://example.test/' }] }] },
    ] };
    expect(parseCitationResponse(response).citations).toEqual(['https://example.test/']);
    expect(() => parseCitationResponse({ ...response, output: response.output.slice(1) })).toThrow();
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(response))).mockResolvedValueOnce(new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await runCitationQuerySet({ queries: ['A question'], model: 'requested-model', repeats: 2, language: 'en', region: 'GB' }, 'Brand', 'temporary');
    expect(result.runs).toHaveLength(1);
    expect(result.runs[0]?.model).toBe('actual-model');
    expect(result.failures).toEqual([{ query: 'A question', repeat: 2, status: 429 }]);
    expect(JSON.stringify(result)).not.toContain('temporary');
    const manual: CitationExperiment = { ...result, source: 'user-recorded-controlled-experiment' };
    expect(compareCitationExperiments(manual, result, 'https://example.test/')).toEqual([]);
    expect(compareCitationExperiments(result, result, 'https://example.test/')[0]?.citationDelta).toBe(0);
  });

  it('checks known classes and reports unknown terms without guessing custom contexts', () => {
    const vocabulary = readVocabulary({ '@graph': [
      { '@id': 'schema:Thing', '@type': 'rdfs:Class' },
      { '@id': 'schema:name', '@type': 'rdf:Property' },
    ] });
    const result = checkVocabulary([
      { raw: '', parseError: null, types: [], parsed: { '@context': 'https://schema.org', '@type': 'Thing', name: 'x', madeUp: 'y' } },
      { raw: '', parseError: null, types: [], parsed: { '@context': { local: 'urn:custom' }, local: 'x' } },
    ], vocabulary);
    expect(result).toMatchObject({ checkedTerms: 3, skippedBranches: 1, findings: [{ block: 1, term: 'madeUp', kind: 'property' }] });
  });

  it('keeps malformed, nested and range findings distinct across JSON-LD blocks', () => {
    const vocabulary = readVocabulary({ '@graph': [
      { '@id': 'schema:Thing', '@type': 'rdfs:Class' }, { '@id': 'schema:Person', '@type': 'rdfs:Class' },
      { '@id': 'schema:Organization', '@type': 'rdfs:Class' }, { '@id': 'schema:name', '@type': 'rdf:Property' },
      { '@id': 'schema:author', '@type': 'rdf:Property', 'schema:rangeIncludes': { '@id': 'schema:Person' } },
    ] });
    const result = checkVocabulary([
      { raw: '{', parsed: null, parseError: 'invalid JSON', types: [] },
      { raw: '', parseError: null, types: [], parsed: { '@context': 'https://schema.org',
        '@graph': [{ '@id': false, '@type': 'Thing', author: { '@type': 'Organization' } }, 17] } },
    ], vocabulary);
    expect(result.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ block: 1, kind: 'syntax' }),
      expect.objectContaining({ block: 2, kind: 'structure', path: '$.@graph' }),
      expect.objectContaining({ block: 2, kind: 'structure', path: '$.@graph[0].@id' }),
      expect.objectContaining({ block: 2, kind: 'range', path: '$.@graph[0].author', evidence: 'Organization' }),
    ]));
  });

  it('retains the CrUX collection period and rejects data for a different device', () => {
    const record = {
      key: { url: 'https://example.test/', formFactor: 'PHONE' },
      metrics: { cumulative_layout_shift: { percentiles: { p75: '0.18' } } },
      collectionPeriod: { firstDate: { year: 2026, month: 11, day: 16 }, lastDate: { year: 2026, month: 12, day: 13 } },
    };
    const report = parseCrux({ record }, record.key.url, 'mobile', '2026-12-17T00:00:00Z');
    expect(report.fieldPeriod).toEqual({ first: '2026-11-16', last: '2026-12-13' });
    expect(report.samples).toEqual([{ name: 'CLS', unit: 'ratio', value: 0.18, method: 'field' }]);
    expect(() => parseCrux({ record }, record.key.url, 'desktop', '2026-12-17T00:00:00Z')).toThrow('different URL or device');
  });
});
