import { describe, it, expect } from 'vitest';
import { analyzeImages } from '@/engines/seo/image-analyzer';
import { makePage } from '../helpers';
import { articlePage, malformedPage } from '../fixtures/pages';

describe('Image Analyzer', () => {
  it('تصویر سالم با Alt توصیفی، ابعاد، lazy و srcset را می‌پذیرد', () => {
    const { insight, checks } = analyzeImages(articlePage);
    expect(insight.total).toBe(1);
    expect(insight.missingAlt).toBe(0);
    expect(insight.lazyLoaded).toBe(1);
    expect(insight.withSrcset).toBe(1);
    expect(insight.formats.webp).toBe(1);
    expect(checks.find((c) => c.id === 'images.summary')?.status).toBe('pass');
  });

  it('Alt نام فایل، Alt عمومی و منبع وابسته به JS را شناسایی می‌کند', () => {
    const { insight, checks } = analyzeImages(malformedPage);
    expect(insight.filenameAlt).toBe(1);
    expect(insight.genericAlt).toBe(2);
    expect(insight.dynamicSources).toBe(1);
    expect(insight.missingDimensions).toBe(2);
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('images.alt.quality');
    expect(ids).toContain('images.dynamic-sources');
    expect(ids).toContain('images.format.modern');
  });

  it('Alt تکراری و نبود lazy/srcset را در تصاویر زیاد گزارش می‌کند', () => {
    const images = Array.from({ length: 6 }, (_, i) => ({
      src: `https://example.com/${i}.jpg`,
      alt: 'logo',
      width: 100,
      height: 100,
      loading: 'eager',
      hasSrcset: false,
      dynamicSource: false,
    }));
    const { checks } = analyzeImages(makePage({ images }));
    const ids = checks.map((c) => c.id);
    expect(ids).toContain('images.alt.duplicate');
    expect(ids).toContain('images.lazy-loading');
    expect(ids).toContain('images.srcset.missing');
  });

  it('صفحهٔ بدون تصویر را بدون خطا تحلیل می‌کند', () => {
    const { insight } = analyzeImages(makePage({ images: [] }));
    expect(insight.total).toBe(0);
    expect(insight.formats).toEqual({});
  });
});
