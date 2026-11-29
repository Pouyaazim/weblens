import { describe, it, expect } from 'vitest';
import { analyzeLinks } from '@/engines/seo/link-analyzer';
import { articlePage, malformedPage } from '../fixtures/pages';

describe('Link Analyzer', () => {
  it('لینک‌های داخلی و خارجی صفحهٔ سالم را بدون مشکل می‌شناسد', () => {
    const { insight, checks } = analyzeLinks(articlePage);
    expect(insight.internal).toBe(2);
    expect(insight.external).toBe(2);
    expect(insight.emptyAnchor).toBe(0);
    expect(checks.find((c) => c.id === 'links.summary')?.status).toBe('pass');
  });

  it('Anchor عمومی، لینک بدون متن و _blank بدون rel را شناسایی می‌کند', () => {
    const { insight, checks } = analyzeLinks(malformedPage);
    expect(insight.genericAnchors.length).toBeGreaterThan(0);
    expect(insight.emptyAnchor).toBe(1);
    expect(insight.targetBlankWithoutRel).toBe(1);
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('links.anchor.generic');
    expect(ids).toContain('links.target-blank.rel');
  });

  it('nofollow داخلی و پارامترهای ردیابی را جدا گزارش می‌کند', () => {
    const { insight, checks } = analyzeLinks(malformedPage);
    expect(insight.relCounts.nofollow).toBe(1);
    expect(insight.trackingParams).toBe(1);
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('links.rel.internal-nofollow');
    expect(ids).toContain('links.tracking.params');
  });

  it('وضعیت لینک‌ها را بررسی‌نشده اعلام می‌کند و لینک شکسته جعل نمی‌کند', () => {
    const { insight, checks } = analyzeLinks(malformedPage);
    expect(insight.statusVerification).toBe('not-checked');
    expect(insight.statusLimitation).toContain('HTTP');
    expect(checks.some((c) => /شکسته|404/.test(c.title))).toBe(false);
  });
});
