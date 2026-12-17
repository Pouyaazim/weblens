import { expect, it } from 'vitest';
import { analyzeSite } from '@/engines/v2/site-audit';
import { siteCriteria } from '@/engines/v2/site-criteria';
import type { SiteCrawl } from '@/services/extraction/site-crawl';
// @ts-expect-error The local Node probe is a JavaScript entry point.
import { crawlSite } from '../../server/site-crawl.mjs';

it('cross-checks controlled crawl observations against independent DOM and protocol contracts', async () => {
  const url = 'https://reference.example/';
  const cases = [
    { status: 200, deny: false, head: '', body: '<p>Example.</p>', json: '' },
    { status: 200, deny: true, head: '<title>Guide</title><meta name="description" content="Example"><meta name="googlebot" content="noindex"><link rel="canonical" href="/guide"><meta name="viewport" content="width=device-width">', body: '<h1>Guide</h1>', json: '{"@context":"https://schema.org","@type":"Article"}' },
    { status: 200, deny: false, head: '<title> </title><meta name="description" content=""><meta name="bingbot" content="noindex"><link rel="canonical" href="/a"><link rel="canonical" href="/b"><meta property="viewport" content="width=device-width">', body: '<h1>A</h1><h3>B</h3>', json: 'true' },
    { status: 200, deny: false, head: '<title>Revised</title><meta name="robots" content="none"><link rel="canonical" href="/a">', body: '<h1>A</h1><h2>B</h2>', json: '{bad' },
    { status: 404, deny: false, head: '', body: '', json: '' },
  ];
  const counts = { tp: 0, tn: 0, fp: 0, fn: 0, excluded: 0 };
  for (const scenario of cases) {
    const html = '<head>' + scenario.head + (scenario.json ? '<script type="application/ld+json">' + scenario.json + '</script>' : '') + '</head><body><main>' + scenario.body + '</main></body>';
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const crawl: SiteCrawl = { ...await crawlSite(url, { maxPages: 1, maxDepth: 0, includeAudit: true }, async (target: string) => {
      const robots = target.endsWith('/robots.txt');
      const sitemap = target.endsWith('/sitemap.xml');
      return { state: 'complete', chain: [{ url: target, status: robots ? 200 : sitemap ? 404 : scenario.status,
        contentType: 'text/html', robots: null }], body: robots ? 'User-agent: Googlebot\n' + (scenario.deny ? 'Disallow: /' : 'Allow: /') : html };
    }), measuredAt: '2026-12-17T00:00:00Z', maxPages: 1, maxDepth: 0 };
    const audit = analyzeSite(url, crawl);
    expect(analyzeSite(url, structuredClone(crawl))).toEqual(audit);
    const findings = new Map(audit.pages[0]?.findings.map((finding) => [finding.id, finding]));
    expect([...findings.keys()].sort()).toEqual(Object.keys(siteCriteria).sort());
    const headingLevels = [...dom.querySelectorAll('main :is(h1,h2,h3,h4,h5,h6)')].map((node) => Number(node.tagName[1]));
    // JSON document shape is independently declared by the input contract.
    const reference: Record<string, boolean> = { http: scenario.status === 404, robots: scenario.deny };
    if (scenario.status === 200) Object.assign(reference, {
      title: !dom.title.trim(),
      description: !dom.querySelector('meta[name="description"]')?.getAttribute('content')?.trim(),
      viewport: !dom.querySelector('meta[name="viewport"]'),
      headings: headingLevels.length === 0 || headingLevels.some((level, index) => index > 0 && level > headingLevels[index - 1]! + 1),
      'index-directive': Boolean(dom.querySelector('meta[name="googlebot"][content="noindex"], meta[name="robots"][content="none"]')),
      ...(dom.querySelector('link[rel="canonical"]') ? { canonical: dom.querySelectorAll('link[rel="canonical"]').length > 1 } : {}),
      ...(scenario.json ? { schema: scenario.json === 'true' || scenario.json === '{bad' } : {}),
    });
    counts.excluded += findings.size - Object.keys(reference).length;
    for (const [id, expected] of Object.entries(reference)) {
      const status = findings.get(id)?.status;
      expect(['pass', 'warning', 'fail'], id).toContain(status);
      const actual = status === 'warning' || status === 'fail';
      counts[expected ? actual ? 'tp' : 'fn' : actual ? 'fp' : 'tn']++;
    }
    for (const score of Object.values(audit.pages[0]!.scores)) {
      expect(score.earned).toBeLessThanOrEqual(score.measured);
      expect(score.measured).toBeLessThanOrEqual(score.eligible);
      if (score.value !== null) expect(score.value).toBeLessThanOrEqual(score.cap ?? 100);
    }
  }
  console.info('Google-reference contract matrix', counts);
  expect(counts.fp).toBe(0);
  expect(counts.fn).toBe(0);
});
