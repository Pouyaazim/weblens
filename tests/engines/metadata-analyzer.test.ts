import { describe, it, expect } from 'vitest';
import { analyzeMetadata } from '@/engines/seo/metadata-analyzer';
import { makePage } from '../helpers';
import { articlePage, malformedPage } from '../fixtures/pages';

describe('Metadata Analyzer', () => {
  it('صفحهٔ کامل را بدون یافتهٔ مشکل‌دار می‌شناسد', () => {
    const { insight, checks } = analyzeMetadata(articlePage);
    expect(insight.titleLength).toBeGreaterThan(0);
    expect(insight.canonical.selfReferencing).toBe(true);
    expect(insight.robots.noindex).toBe(false);
    expect(insight.openGraph.missing).toHaveLength(0);
    expect(insight.twitter.missing).toHaveLength(0);
    expect(checks.find((c) => c.id === 'metadata.summary')?.status).toBe('pass');
  });

  it('noindex، nofollow و canonical دامنهٔ دیگر را گزارش می‌کند', () => {
    const { insight, checks } = analyzeMetadata(malformedPage);
    expect(insight.robots.noindex).toBe(true);
    expect(insight.robots.nofollow).toBe(true);
    expect(insight.canonical.sameHost).toBe(false);
    expect(insight.canonical.selfReferencing).toBe(false);
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('metadata.canonical.host-mismatch');
    expect(ids).toContain('metadata.robots.indexability');
    expect(ids).toContain('metadata.robots.nofollow');
  });

  it('Open Graph ناقص، viewport محدودکننده و ساختار URL را شناسایی می‌کند', () => {
    const { insight, checks } = analyzeMetadata(malformedPage);
    expect(insight.openGraph.missing.length).toBeGreaterThan(0);
    expect(insight.viewport.valid).toBe(false);
    expect(insight.charset).toBeNull();
    expect(insight.url.hasUnderscore).toBe(true);
    expect(insight.url.hasTrackingParams).toBe(true);
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('metadata.open-graph.incomplete');
    expect(ids).toContain('metadata.viewport.quality');
    expect(ids).toContain('metadata.charset.missing');
    expect(ids).toContain('metadata.url.structure');
  });

  it('canonical نسبی را جدا از canonical دامنهٔ دیگر گزارش می‌کند', () => {
    const { checks } = analyzeMetadata(makePage({ canonical: '/page' }));
    expect(checks.some((c) => c.id === 'metadata.canonical.relative')).toBe(true);
  });

  it('URL بسیار طولانی را با شناسهٔ مستقل گزارش می‌کند', () => {
    const { checks } = analyzeMetadata(makePage({ url: `https://example.com/${'a'.repeat(130)}` }));
    expect(checks.some((c) => c.id === 'metadata.url.length')).toBe(true);
  });

  it('هم‌خوانی ضعیف عنوان و محتوا را به‌عنوان استنباط با اطمینان متوسط گزارش می‌کند', () => {
    const { insight, checks } = analyzeMetadata(malformedPage);
    expect(insight.alignment?.ratio).toBeLessThan(0.34);
    const check = checks.find((c) => c.id === 'metadata.content.alignment');
    expect(check?.analysisKind).toBe('inferential');
    expect(check?.confidence).toBe('medium');
    expect(check?.evidence.length).toBeGreaterThan(0);
  });
});
