import { describe, it, expect } from 'vitest';
import { extractPageData } from '@/services/extraction/extractor';
import { PageDataSchema } from '@/services/extraction/validator';

function makeDoc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('Extraction — سیگنال‌های تکمیلی', () => {
  const html = `<!DOCTYPE html><html lang="fa"><head>
    <meta charset="utf-8"><title>صفحهٔ نمونه</title>
  </head><body>
    <main><nav>منو</nav><article>
      <h1>عنوان اصلی صفحه</h1>
      <section><p>متن قابل مشاهده برای تحلیل محتوا و ساختار صفحه.</p></section>
      <table><tr><td>داده</td></tr></table>
      <ul><li>مورد اول</li></ul>
      <time datetime="2026-01-01">ژانویه</time>
      <img src="https://example.com/a.webp" alt="تصویر اول" loading="lazy" srcset="a-2x.webp 2x">
      <img data-src="https://example.com/b.jpg" alt="">
      <div itemscope itemtype="https://schema.org/Product"></div>
      <span typeof="Person"></span>
    </article></main>
  </body></html>`;

  it('ساختار معنایی HTML را استخراج می‌کند', () => {
    const data = extractPageData(makeDoc(html), 'https://example.com/');
    expect(data.semantics?.main).toBe(true);
    expect(data.semantics?.article).toBe(true);
    expect(data.semantics?.nav).toBe(true);
    expect(data.semantics?.tables).toBe(1);
    expect(data.semantics?.lists).toBe(1);
    expect(data.semantics?.time).toBe(1);
  });

  it('Microdata و RDFa را استخراج می‌کند', () => {
    const data = extractPageData(makeDoc(html), 'https://example.com/');
    expect(data.itemData?.microdataItems).toBe(1);
    expect(data.itemData?.microdataTypes).toContain('https://schema.org/Product');
    expect(data.itemData?.rdfaTypes).toContain('Person');
  });

  it('ویژگی‌های loading، srcset و منبع پویا را برای تصاویر نگه می‌دارد', () => {
    const data = extractPageData(makeDoc(html), 'https://example.com/');
    const lazy = data.images.find((i) => i.src.includes('a.webp'));
    const dynamic = data.images.find((i) => i.src.includes('b.jpg'));
    expect(lazy?.loading).toBe('lazy');
    expect(lazy?.hasSrcset).toBe(true);
    expect(dynamic?.dynamicSource).toBe(true);
  });

  it('charset را استخراج می‌کند', () => {
    const data = extractPageData(makeDoc(html), 'https://example.com/');
    expect(data.charset?.toUpperCase()).toBe('UTF-8');
  });

  it('داده‌های جدید با اسکیما اعتبارسنجی می‌شوند', () => {
    const data = extractPageData(makeDoc(html), 'https://example.com/');
    const parsed = PageDataSchema.safeParse(data);
    expect(parsed.success).toBe(true);
  });
});
