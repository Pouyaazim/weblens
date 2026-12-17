import { describe, expect, it } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { inspectRobots } from '@/engines/v2/robots';
import { PageDataSchema } from '@/services/extraction/validator';
import { makePage } from '../helpers';

describe('technical V2 evidence', () => {
  it('checks membership only within supplied sitemap URL sets', () => {
    const ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
    const status = (xml: string) => analyzePage(makePage(), undefined, xml).evidenceReport?.observations
      .find(({ id }) => id === 'indexability.sitemap')?.status;
    expect(status(`<urlset ${ns}><url><loc>https://example.com/page</loc></url></urlset>`)).toBe('pass');
    expect(status(`<sitemapindex ${ns}/>`)).toBe('unavailable');
    expect(status(`<!DOCTYPE urlset><urlset ${ns}/>`)).toBe('unavailable');
  });
  it('uses the matching Googlebot groups, longest rule, and allow on a tie', () => {
    const text = 'User-agent: *\nDisallow: /\nUser-agent: Googlebot\nDisallow: /store*\n'
      + 'User-agent: Googlebot\nAllow: /store*\nDisallow: /store/private$\nSitemap: https://example.com/sitemap.xml';
    expect(inspectRobots(text, 'https://example.com/store/private')).toMatchObject({ allowed: false });
    expect(inspectRobots(text, 'https://example.com/store/private?x=1')).toMatchObject({
      allowed: true, sitemaps: ['https://example.com/sitemap.xml'],
    });
    expect(inspectRobots(text, 'https://example.com/page')).toMatchObject({ allowed: true, rule: null });
  });

  it('handles escaped UTF-8 paths and bounds imported text', () => {
    expect(inspectRobots('User-agent: *\nDisallow: /فروش', 'https://example.com/فروش')?.allowed).toBe(false);
    expect(inspectRobots('x'.repeat(512001), 'https://example.com')).toBeNull();
  });

  it('reports browser observations without inferring indexing or link health', () => {
    const page = PageDataSchema.parse(makePage({
      technicalSnapshot: {
        baseUrl: 'https://example.com/base/', canonicalHrefs: ['./one', './two'], canonicalTruncated: false,
        navigation: { status: 404, redirects: 1, ttfbMs: 175 },
      },
    }));
    const report = analyzePage(page, 'User-agent: *\nDisallow: /page').evidenceReport;
    const get = (id: string) => report?.observations.find((item) => item.id === id);
    expect(get('indexability.canonical-dom')?.status).toBe('warning');
    expect(get('crawlability.navigation-status')).toMatchObject({ dataSource: 'browser-timing', status: 'fail', observed: 404 });
    expect(get('technical.browser-ttfb')?.observed).toBe(175);
    expect(get('crawlability.googlebot-rep')).toMatchObject({ dataSource: 'user-supplied', status: 'warning' });
    expect(get('indexability.google-index')?.status).toBe('unavailable');
    expect(get('crawlability.link-health')?.status).toBe('unavailable');
    expect(get('technical.vitals-field')?.status).toBe('unavailable');
  });
});
