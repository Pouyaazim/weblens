import { describe, it, expect } from 'vitest';
import { analyzeStructuredData } from '@/engines/seo/structured-data-analyzer';
import { makePage } from '../helpers';
import { articlePage, malformedPage } from '../fixtures/pages';

describe('Structured Data Analyzer', () => {
  it('JSON-LD معتبر و کامل را می‌پذیرد', () => {
    const { insight, checks } = analyzeStructuredData(articlePage);
    expect(insight.valid).toBe(1);
    expect(insight.invalid).toBe(0);
    expect(insight.types).toContain('Article');
    expect(checks.some((c) => c.id === 'schema.syntax.invalid')).toBe(false);
  });

  it('خطای نحوی JSON-LD را به‌عنوان یافتهٔ اثبات‌شده گزارش می‌کند', () => {
    const { insight, checks } = analyzeStructuredData(malformedPage);
    expect(insight.invalid).toBe(1);
    const syntax = checks.find((c) => c.id === 'schema.syntax.invalid');
    expect(syntax?.status).toBe('fail');
    expect(syntax?.findingType).toBe('verified');
    expect(syntax?.evidence.length).toBeGreaterThan(0);
  });

  it('فیلدهای ضروری و پیشنهادی ناقص Article را تشخیص می‌دهد', () => {
    const { insight, checks } = analyzeStructuredData(malformedPage);
    const article = insight.missingProperties.find((m) => m.type === 'Article');
    expect(article?.missing.join(' ')).toContain('datePublished');
    expect(article?.missing.join(' ')).toContain('image');
    expect(checks.some((c) => c.id === 'schema.required-properties')).toBe(true);
  });

  it('ناسازگاری headline با عنوان صفحه را گزارش می‌کند', () => {
    const { insight, checks } = analyzeStructuredData(malformedPage);
    expect(insight.inconsistencies.length).toBeGreaterThan(0);
    expect(checks.some((c) => c.id === 'schema.content.inconsistency')).toBe(true);
  });

  it('فیلدهای پیشنهادی ناقص را به‌عنوان فرصت گزارش می‌کند', () => {
    const page = makePage({
      jsonLd: [{
        raw: '{}',
        parsed: {
          '@type': 'Article',
          headline: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی',
          datePublished: '2026-01-01',
          author: { '@type': 'Person', name: 'نویسنده' },
          image: 'https://example.com/a.jpg',
        },
        parseError: null,
        types: ['Article'],
      }],
    });
    const { checks } = analyzeStructuredData(page);
    const recommended = checks.find((c) => c.id === 'schema.recommended-properties');
    expect(recommended?.findingType).toBe('opportunity');
  });

  it('Microdata و RDFa را از داده استخراج‌شده گزارش می‌کند', () => {
    const { insight } = analyzeStructuredData(malformedPage);
    expect(insight.microdata.items).toBe(1);
    expect(insight.microdata.types).toContain('https://schema.org/Article');
  });
});
