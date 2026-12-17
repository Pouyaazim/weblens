/**
 * Image Analyzer — تحلیل کیفیت Alt، ابعاد، Lazy Loading و فرمت تصاویر.
 * هیچ حجم یا Core Web Vital برای تصاویر جعل نمی‌شود؛ فقط داده‌های موجود بررسی می‌شوند.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { ImageInsight } from '@/types/insights';
import { makeCheck } from '../shared/check';

const GENERIC_ALT = ['image', 'photo', 'picture', 'img', 'logo', 'icon', 'banner', 'تصویر', 'عکس', 'لوگو', 'آیکون', 'بنر', 'تصویر محصول'];
const MODERN_FORMATS = ['webp', 'avif'];

function formatOf(src: string): string {
  const clean = src.split('?')[0]?.split('#')[0] ?? '';
  const match = clean.match(/\.([a-z0-9]{2,5})$/i);
  if (!match) return 'unknown';
  const ext = match[1]?.toLowerCase() ?? 'unknown';
  if (ext === 'jpeg') return 'jpg';
  return ext;
}

function looksLikeFilename(alt: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(alt) || /^[a-z0-9_-]+$/i.test(alt) && alt.includes('_');
}

export function analyzeImages(page: PageData): { insight: ImageInsight; checks: CheckResult[] } {
  const images = page.images;
  const altMap = new Map<string, number>();
  let missingAlt = 0;
  let emptyAlt = 0;
  let filenameAlt = 0;
  let genericAlt = 0;
  let missingDimensions = 0;
  let lazyLoaded = 0;
  let withSrcset = 0;
  let dynamicSources = 0;
  const formats: Record<string, number> = {};

  for (const img of images) {
    const format = formatOf(img.src);
    formats[format] = (formats[format] ?? 0) + 1;
    if (img.alt === null) missingAlt += 1;
    else if (img.alt.trim() === '') emptyAlt += 1;
    else {
      const alt = img.alt.trim().toLowerCase();
      if (GENERIC_ALT.includes(alt)) genericAlt += 1;
      else if (looksLikeFilename(img.alt.trim())) filenameAlt += 1;
      altMap.set(img.alt.trim(), (altMap.get(img.alt.trim()) ?? 0) + 1);
    }
    if (!img.width || !img.height) missingDimensions += 1;
    if ((img.loading ?? '').toLowerCase() === 'lazy') lazyLoaded += 1;
    if (img.hasSrcset) withSrcset += 1;
    if (img.dynamicSource) dynamicSources += 1;
  }

  const duplicateAlt = [...altMap.entries()]
    .filter(([, count]) => count > 1)
    .map(([alt, count]) => ({ alt, count }))
    .sort((a, b) => b.count - a.count);

  const insight: ImageInsight = {
    total: images.length,
    missingAlt,
    emptyAlt,
    filenameAlt,
    genericAlt,
    duplicateAlt,
    missingDimensions,
    lazyLoaded,
    withSrcset,
    formats,
    decorativeCandidates: emptyAlt,
    dynamicSources,
  };

  const checks: CheckResult[] = [];

  if (filenameAlt + genericAlt > 0) {
    checks.push(makeCheck({
      id: 'images.alt.quality',
      category: 'technical-seo',
      title: 'کیفیت متن Alt تصاویر پایین است',
      status: 'warning',
      severity: 'low',
      description: `${filenameAlt} تصویر Alt شبیه نام فایل و ${genericAlt} تصویر Alt عمومی («تصویر»، «logo») دارد؛ این متن‌ها محتوای تصویر را توصیف نمی‌کنند.`,
      evidence: images
        .filter((i) => i.alt && (GENERIC_ALT.includes(i.alt.trim().toLowerCase()) || looksLikeFilename(i.alt.trim())))
        .slice(0, 5)
        .map((i) => `alt: «${i.alt}» — ${i.src.slice(0, 80)}`),
      recommendation: 'برای هر تصویر محتوایی، alt توصیفی و مختص همان تصویر بنویسید.',
      findingType: 'opportunity',
      location: 'img[alt]',
      weight: 1,
    }));
  }

  if (duplicateAlt.length > 0) {
    checks.push(makeCheck({
      id: 'images.alt.duplicate',
      category: 'technical-seo',
      title: 'متن Alt تصاویر تکراری است',
      status: 'warning',
      severity: 'low',
      description: 'چند تصویر متن Alt یکسانی دارند؛ Alt تکراری به تشخیص تفاوت تصاویر کمک نمی‌کند.',
      evidence: duplicateAlt.slice(0, 5).map((d) => `«${d.alt}» × ${d.count}`),
      recommendation: 'برای تصاویر مختلف، Alt متناسب با محتوای همان تصویر بنویسید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (images.length >= 5 && lazyLoaded === 0) {
    checks.push(makeCheck({
      id: 'images.lazy-loading',
      category: 'technical-seo',
      title: 'تصاویر Lazy Loading ندارند',
      status: 'warning',
      severity: 'low',
      description: `صفحه ${images.length} تصویر دارد اما هیچ‌کدام loading="lazy" ندارند؛ تصاویر پایین صفحه می‌توانند بار اولیه را سنگین کنند.`,
      evidence: [`تعداد تصاویر: ${images.length}`, `lazy: ${lazyLoaded}`],
      recommendation: 'برای تصاویر خارج از نمای اولیه، loading="lazy" اضافه کنید (تصویر اصلی بالای صفحه را eager نگه دارید).',
      findingType: 'opportunity',
      location: 'img',
      docs: ['https://web.dev/articles/browser-level-image-lazy-loading'],
      weight: 1,
    }));
  }

  const formatsUsed = Object.keys(formats).filter((f) => formats[f] && formats[f]! > 0);
  const hasModern = formatsUsed.some((f) => MODERN_FORMATS.includes(f));
  if (images.length >= 3 && !hasModern) {
    checks.push(makeCheck({
      id: 'images.format.modern',
      category: 'technical-seo',
      title: 'از فرمت‌های تصویر مدرن استفاده نشده است',
      status: 'warning',
      severity: 'low',
      description: `فرمت تصاویر صفحه (${formatsUsed.join('، ') || 'نامشخص'}) شامل WebP یا AVIF نیست؛ فرمت‌های مدرن معمولاً حجم کمتری دارند.`,
      evidence: formatsUsed.map((f) => `${f}: ${formats[f]}`),
      recommendation: 'در صورت پشتیبانی زیرساخت، تصاویر را به WebP یا AVIF تبدیل کنید.',
      findingType: 'opportunity',
      location: 'img[src]',
      weight: 1,
    }));
  }

  if (images.length >= 5 && withSrcset === 0) {
    checks.push(makeCheck({
      id: 'images.srcset.missing',
      category: 'technical-seo',
      title: 'تصاویر Responsive نیستند',
      status: 'warning',
      severity: 'low',
      description: 'برای تصاویر srcset تعریف نشده است؛ دستگاه‌های مختلف نسخهٔ بهینهٔ تصویر را دریافت نمی‌کنند.',
      evidence: [`تصاویر: ${images.length}`, `دارای srcset: ${withSrcset}`],
      recommendation: 'با srcset/sizes نسخه‌های مختلف تصویر را برای صفحه‌های کوچک و بزرگ ارائه کنید.',
      findingType: 'opportunity',
      weight: 1,
    }));
  }

  if (dynamicSources > 0) {
    checks.push(makeCheck({
      id: 'images.dynamic-sources',
      category: 'technical-seo',
      title: 'منبع برخی تصاویر با جاوااسکریپت تعیین می‌شود',
      status: 'warning',
      severity: 'low',
      description: `${dynamicSources} تصویر فقط data-src دارند و src واقعی پس از اجرای جاوااسکریپت تنظیم می‌شود؛ این تصاویر برای خزنده‌های بدون اجرای JS قابل کشف نیستند.`,
      evidence: [`تصاویر وابسته به JS: ${dynamicSources}`],
      recommendation: 'برای تصاویر محتوایی، src واقعی را در HTML قرار دهید و از noscript یا تصویر جایگزین استفاده کنید.',
      findingType: 'risk',
      confidence: 'medium',
      location: 'img[data-src]',
      weight: 1,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'images.summary',
      category: 'technical-seo',
      title: 'تصاویر صفحه وضعیت مناسبی دارند',
      status: 'pass',
      severity: 'info',
      description: 'Alt، ابعاد، Lazy Loading و فرمت تصاویر مشکل مشخصی ندارند.',
      evidence: [
        `تصاویر: ${insight.total} | بدون Alt: ${missingAlt} | Alt خالی: ${emptyAlt}`,
        `دارای ابعاد: ${insight.total - missingDimensions} | lazy: ${lazyLoaded}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
