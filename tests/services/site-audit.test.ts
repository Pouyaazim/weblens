import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { analyzeSite, auditAxes, auditScore, type AuditFinding } from '@/engines/v2/site-audit';
import type { SiteCrawl } from '@/services/extraction/site-crawl';
import { compareSiteAudits } from '@/services/reporting/compare-site-audits';
import { listSiteAudits, saveSiteAudit } from '@/services/storage/site-audits';

const seed = 'https://audit.example/';
const guide = `${seed}guide`;
const text = 'Accessible images support accessible documents with meaningful alternative labels for readers and assistive tools. Clear captions explain complex diagrams and identify the important details for readers.';

function crawl(title = 'Accessible images', emptyGuide = false): SiteCrawl {
  const facts: NonNullable<SiteCrawl['pages'][number]['facts']> = {
    title, description: 'A guide to accessible images.', canonical: [], canonicalCount: 0, robots: [],
    headingCount: 2, headings: [{ level: 1, text: 'Accessible images' }, { level: 2, text: 'What makes images accessible?' }],
    imageCount: 2, missingAlt: 1, viewport: true, jsonLdCount: 1, invalidJsonLd: 0, skippedJsonLd: 0,
    schemaNodes: 1, otherMarkupCount: 0, internalLinks: 1, linksCapped: false,
    mainText: text, bodyText: text, bodyClipped: false, textClipped: false, mainWords: 24, firstParagraph: text, paragraphCount: 3, blockFormats: ['ul'],
    citedHosts: ['www.w3.org'], author: 'Fixture editor', published: '2026-01-01', modified: '',
    sitemapMembership: 'listed',
    questionHeadings: [{ question: 'What makes images accessible?', following: text }],
  };
  return {
    measuredAt: '2026-12-17T00:00:00.000Z', maxDepth: 2, maxPages: 10, stop: 'complete', pending: 0,
    externalLinks: [], duplicates: emptyGuide ? [] : [[seed, guide]], sitemap: null,
    pages: [seed, guide].map((url, depth) => ({ url, depth, state: 'complete',
      chain: [{ url, status: 200, robots: null, contentType: 'text/html' }],
      facts: { ...facts, ...(emptyGuide && url === guide ? { mainText: '', mainWords: 0 } : {}) }, googleAccess: { decision: 'allowed', rule: '' },
      internalTargets: [url === seed ? guide : seed],
    })),
  };
}

describe('page-level site audit', () => {
  it('produces independent reproducible scores and evidence-backed common problems', () => {
    const audit = analyzeSite(seed, crawl());
    expect(audit.pages.map(({ priority }) => priority)).toEqual([3, 1]);
    expect(audit.overall.value).toBeGreaterThan(0);
    for (const page of audit.pages) {
      for (const axis of auditAxes) expect(page.scores[axis].value).toBeGreaterThan(0);
      for (const finding of page.findings) expect(finding).toEqual(expect.objectContaining({
        url: page.url, evidence: expect.stringMatching(/\S/), explanation: expect.stringMatching(/\S/), recommendation: expect.stringMatching(/\S/),
      }));
    }
    expect(audit.common.find(({ id }) => id === 'duplicate')?.urls).toEqual([seed, guide]);
    expect(audit.pages[0]?.findings.find(({ id }) => id === 'question-sections')?.status).toBe('pass');
    expect(audit.pages[0]?.findings.find(({ id }) => id === 'intent-and-quality')?.status).toBe('not-tested');
  });

  it('distinguishes missing observations from failure and keeps empty HTML in site coverage', () => {
    const findings = [['pass', 8], ['warning', 2], ['missing', 8], ['not-tested', 4], ['not-applicable', 9]]
      .map(([status, weight]) => ({ status, weight }) as AuditFinding);
    expect(auditScore(findings)).toEqual({ value: null, raw: 90, coverage: 10 / 22, measured: 10, eligible: 22, earned: 9, cap: null, confidence: null });
    const audit = analyzeSite(seed, crawl(undefined, true));
    expect(audit.pages[1]?.scores.content.value).toBeNull();
    expect(audit.averages.geo.coverage).toBe(0.75);
  });

  it('caps only the audited page with the critical finding and the overall site', () => {
    const data = crawl();
    const page = data.pages[0]!;
    page.chain[0]!.robots = 'googlebot: noindex';
    const audit = analyzeSite(seed, data);
    expect(audit.overall).toEqual(expect.objectContaining({ value: 49, cap: 49 }));
    expect(audit.pages[0]?.scores.technical.value).toBe(49);
    expect(audit.pages[1]?.scores.technical.cap).toBeNull();
  });

  it('persists independent audits and suppresses deltas when evidence coverage changes', async () => {
    const previous = analyzeSite(seed, crawl(''));
    const current = analyzeSite(seed, { ...crawl(), measuredAt: '2026-12-18T00:00:00.000Z' });
    const oldRecord = await saveSiteAudit(previous);
    const newRecord = await saveSiteAudit(current);
    expect((await listSiteAudits(seed)).map(({ id }) => id)).toEqual([newRecord.id, oldRecord.id]);
    const comparison = compareSiteAudits(previous, current);
    expect(comparison.pages[0]?.deltas.technical).toBeGreaterThan(0);
    expect(comparison.pages[0]?.resolved.map(({ id }) => id)).toContain('title');
    const partial = analyzeSite(seed, { ...crawl('', true), maxDepth: 1 });
    const changed = compareSiteAudits(current, partial);
    expect(changed.warnings.length).toBeGreaterThan(0);
    expect(changed.overallDelta).toBeNull();
    expect(changed.pages[1]?.deltas.geo).toBeUndefined();
  });
});
