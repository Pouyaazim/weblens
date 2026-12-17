import { makePage } from '../helpers';
import type { PageData } from '@/types/page';

const PERFORMANCE: NonNullable<PageData['performance']> = {
  source: 'performance-api',
  domNodeCount: 720,
  resourceCount: 34,
  transferBytes: 850_000,
  blockingResources: 0,
  slowResources: 1,
  scripts: 9,
  stylesheets: 3,
  images: 6,
  ttfbMs: 310,
  domContentLoadedMs: 900,
  loadMs: 1600,
  measuredAt: '2026-11-29T10:00:00.000Z',
};

const SEMANTICS: NonNullable<PageData['semantics']> = {
  main: true,
  nav: true,
  article: true,
  section: 5,
  tables: 1,
  lists: 3,
  blockquotes: 0,
  time: 1,
  ariaRoles: 12,
};

/** مقالهٔ آموزشی کامل با داده واقعی‌گونه. */
export const articlePage: PageData = makePage({
  url: 'https://example.com/blog/complete-seo-guide',
  title: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی',
  metaDescription: 'در این راهنمای کامل با اصول سئو فنی، ساختار محتوا، داده ساختاریافته و آمادگی GEO برای سایت‌های فارسی آشنا شوید.',
  canonical: 'https://example.com/blog/complete-seo-guide',
  lang: 'fa',
  charset: 'UTF-8',
  headings: [
    { level: 1, text: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی' },
    { level: 2, text: 'سئو چیست؟' },
    { level: 3, text: 'تفاوت سئو فنی و محتوا' },
    { level: 2, text: 'چرا ساختار هدینگ مهم است؟' },
    { level: 3, text: 'نمونه ساختار درست' },
    { level: 2, text: 'منابع و مطالعه بیشتر' },
  ],
  paragraphs: [
    { text: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی هر آنچه برای شروع لازم دارید را پوشش می‌دهد.', wordCount: 16 },
    { text: 'سئو فنی شامل سرعت، ایندکس‌پذیری، canonical و داده ساختاریافته است و ۴ عامل اصلی دارد.', wordCount: 18 },
    { text: 'برای مثال، یک صفحهٔ مقاله باید نویسنده، تاریخ انتشار و حداقل دو منبع معتبر داشته باشد.', wordCount: 18 },
  ],
  visibleText: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی. سئو چیست؟ سئو مجموعه‌ای از اقدامات فنی و محتوایی است که به دیده‌شدن صفحه در نتایج جست‌وجو کمک می‌کند. چرا ساختار هدینگ مهم است؟ چون به خواننده و موتور جست‌وجو در فهم موضوع کمک می‌کند. برای مثال، یک صفحهٔ مقاله باید نویسنده، تاریخ انتشار و حداقل دو منبع معتبر داشته باشد. سئو فنی شامل سرعت، ایندکس‌پذیری، canonical و داده ساختاریافته است و ۴ عامل اصلی دارد. منبع: مطالعهٔ رسمی گوگل دربارهٔ ساختار صفحات.',
  wordCount: 620,
  links: [
    { href: '/blog/technical-seo', text: 'راهنمای سئوی فنی', isInternal: true, rel: '', target: null },
    { href: '/blog/content-structure', text: 'ساختار محتوا', isInternal: true, rel: '', target: null },
    { href: 'https://developers.google.com/search/docs', text: 'مستندات رسمی گوگل', isInternal: false, rel: 'noopener', target: '_blank' },
    { href: 'https://schema.org/Article', text: 'مستندات Schema.org', isInternal: false, rel: 'noopener', target: '_blank' },
  ],
  images: [
    { src: 'https://example.com/images/seo-guide.webp', alt: 'نمودار مراحل سئوی فنی', width: 1200, height: 630, loading: 'lazy', hasSrcset: true, dynamicSource: false },
  ],
  openGraph: {
    'og:title': 'راهنمای کامل سئو برای وب‌سایت‌های فارسی',
    'og:description': 'راهنمای کاربردی سئو و GEO',
    'og:image': 'https://example.com/images/seo-guide.webp',
    'og:url': 'https://example.com/blog/complete-seo-guide',
    'article:published_time': '2026-06-01T08:00:00Z',
    'article:modified_time': '2026-09-15T08:00:00Z',
  },
  twitterCard: {
    'twitter:card': 'summary_large_image',
    'twitter:title': 'راهنمای کامل سئو',
    'twitter:description': 'اصول سئو و GEO برای سایت‌های فارسی',
  },
  jsonLd: [
    {
      raw: '{"@type":"Article"}',
      parsed: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: 'راهنمای کامل سئو برای وب‌سایت‌های فارسی',
        datePublished: '2026-06-01T08:00:00Z',
        dateModified: '2026-09-15T08:00:00Z',
        author: { '@type': 'Person', name: 'پویا عظیم‌زاده' },
        image: 'https://example.com/images/seo-guide.webp',
        publisher: { '@type': 'Organization', name: 'وب‌لنز' },
      },
      parseError: null,
      types: ['Article', 'Person', 'Organization'],
    },
  ],
  author: 'پویا عظیم‌زاده',
  publishedTime: '2026-06-01T08:00:00Z',
  modifiedTime: '2026-09-15T08:00:00Z',
  performance: PERFORMANCE,
  semantics: SEMANTICS,
  itemData: { microdataTypes: [], microdataItems: 0, rdfaTypes: [] },
});

/** صفحهٔ محصول با Intent تراکنشی. */
export const productPage: PageData = makePage({
  url: 'https://shop.example.com/products/asus-laptop',
  title: 'خرید لپ‌تاپ ایسوس با قیمت ویژه',
  metaDescription: 'لپ‌تاپ ایسوس با پردازندهٔ جدید، گارانتی معتبر و امکان سفارش آنلاین؛ همین حالا خرید کنید.',
  canonical: 'https://shop.example.com/products/asus-laptop',
  headings: [
    { level: 1, text: 'لپ‌تاپ ایسوس مدل جدید' },
    { level: 2, text: 'مشخصات فنی' },
    { level: 2, text: 'قیمت و شرایط خرید' },
  ],
  paragraphs: [
    { text: 'لپ‌تاپ ایسوس با پردازندهٔ ۱۲ هسته‌ای، ۱۶ گیگابایت رم و ۱ ترابایت حافظهٔ SSD ارائه می‌شود.', wordCount: 17 },
    { text: 'قیمت این محصول 45,000,000 تومان است و امکان پرداخت اقساطی وجود دارد.', wordCount: 13 },
  ],
  visibleText: 'لپ‌تاپ ایسوس مدل جدید. خرید لپ‌تاپ با گارانتی معتبر. سفارش آنلاین و پرداخت امن. قیمت 45,000,000 تومان. افزودن به سبد خرید. مشخصات فنی شامل پردازندهٔ ۱۲ هسته‌ای و ۱۶ گیگابایت رم است.',
  wordCount: 320,
  links: [
    { href: '/products', text: 'همهٔ محصولات', isInternal: true, rel: '', target: null },
    { href: 'https://example.org/reviews', text: 'بررسی تخصصی', isInternal: false, rel: 'noopener', target: '_blank' },
  ],
  jsonLd: [
    {
      raw: '{"@type":"Product"}',
      parsed: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'لپ‌تاپ ایسوس مدل جدید',
        image: 'https://shop.example.com/images/laptop.webp',
        description: 'لپ‌تاپ ایسوس با ۱۶ گیگابایت رم',
        brand: { '@type': 'Brand', name: 'Asus' },
        offers: { '@type': 'Offer', price: '45000000', priceCurrency: 'IRR', availability: 'https://schema.org/InStock' },
      },
      parseError: null,
      types: ['Product'],
    },
  ],
  author: null,
  publishedTime: null,
  modifiedTime: null,
  performance: PERFORMANCE,
  semantics: SEMANTICS,
});

/** صفحهٔ تقریباً خالی برای تست حالت‌های مرزی. */
export const emptyPage: PageData = makePage({
  url: 'https://example.com/empty',
  title: '',
  metaDescription: '',
  canonical: null,
  robotsMeta: '',
  viewport: null,
  lang: '',
  headings: [],
  images: [],
  links: [],
  paragraphs: [],
  visibleText: '',
  wordCount: 0,
  jsonLd: [],
  openGraph: {},
  twitterCard: {},
  author: null,
  publishedTime: null,
  modifiedTime: null,
  performance: null,
  semantics: undefined,
  itemData: undefined,
});

/** صفحهٔ آشفته با خطاهای متادیتا، لینک، تصویر و Schema. */
export const malformedPage: PageData = makePage({
  url: 'https://Example.com/My_Page%20name?utm_source=newsletter',
  title: 'خرید بهترین محصول',
  metaDescription: '',
  canonical: 'https://other-domain.com/page',
  robotsMeta: 'noindex, nofollow, noarchive',
  viewport: 'width=1024, user-scalable=no',
  charset: null,
  lang: '',
  headings: [
    { level: 1, text: 'آموزش آشپزی سنتی' },
    { level: 3, text: 'پرش سطح' },
    { level: 2, text: 'آموزش آشپزی سنتی' },
  ],
  paragraphs: [{ text: 'متن کوتاه', wordCount: 2 }],
  visibleText: 'متن کوتاه دربارهٔ آشپزی. اینجا را کلیک کنید. بیشتر بخوانید.',
  wordCount: 40,
  links: [
    { href: '/', text: 'اینجا', isInternal: true, rel: 'nofollow', target: null },
    { href: 'https://x.com/a', text: 'بیشتر', isInternal: false, rel: '', target: '_blank' },
    { href: '/page?utm_source=test', text: '', isInternal: true, rel: '', target: null },
  ],
  images: [
    { src: 'https://example.com/banner_1.jpg', alt: 'banner_1.jpg', width: null, height: null, loading: null, hasSrcset: false, dynamicSource: false },
    { src: 'https://example.com/photo.jpg', alt: 'تصویر', width: 100, height: 100, loading: null, hasSrcset: false, dynamicSource: false },
    { src: 'https://example.com/logo.jpg', alt: 'logo', width: null, height: null, loading: null, hasSrcset: false, dynamicSource: true },
  ],
  openGraph: { 'og:title': 'خرید بهترین محصول' },
  twitterCard: {},
  jsonLd: [
    { raw: '{bad json', parsed: null, parseError: 'Unexpected token b', types: [] },
    {
      raw: '{"@type":"Article"}',
      parsed: { '@type': 'Article', headline: 'Complete Beginner Guide', author: 'Someone' },
      parseError: null,
      types: ['Article'],
    },
  ],
  author: null,
  publishedTime: null,
  modifiedTime: null,
  performance: null,
  semantics: undefined,
  itemData: { microdataTypes: ['https://schema.org/Article'], microdataItems: 1, rdfaTypes: [] },
});

function longText(): string {
  const sentence = 'سئو فنی و محتوای ساختاریافته به کشف و درک بهتر صفحات کمک می‌کند و باید با داده واقعی بررسی شود.';
  return Array.from({ length: 60 }, (_, i) => `${sentence} نمونهٔ ${i + 1}`).join(' ');
}

/** صفحهٔ بزرگ برای تست سقف‌ها و عملکرد. */
export const largePage: PageData = makePage({
  url: 'https://example.com/large',
  title: 'راهنمای جامع سئو فنی برای سایت‌های بزرگ',
  visibleText: longText(),
  wordCount: 2000,
  paragraphs: Array.from({ length: 60 }, (_, i) => ({
    text: `بخش ${i + 1}: این پاراگراف توضیح می‌دهد چگونه سئو فنی و ساختار محتوا به کشف بهتر صفحات کمک می‌کند.`,
    wordCount: 16,
  })),
  headings: [
    { level: 1, text: 'راهنمای جامع سئو فنی' },
    ...Array.from({ length: 20 }, (_, i) => ({ level: 2 as const, text: `بخش ${i + 1}` })),
    ...Array.from({ length: 20 }, (_, i) => ({ level: 3 as const, text: `زیربخش ${i + 1}` })),
  ],
  performance: PERFORMANCE,
  semantics: SEMANTICS,
});
