import type { PageData } from '@/types/page';
import type { Observation } from './report';

export function contentObservations(page: PageData): Observation[] {
  const baseline = {
    category: 'content', basis: 'recommendation', dataSource: 'rendered-dom', confidence: 'high',
    source: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content',
    measuredAt: page.extractedAt, weight: null, earned: null,
  } as const;
  const author = page.author?.trim();
  const dates = [page.publishedTime, page.modifiedTime].filter((value) => !!value?.trim());
  const validDates = dates.flatMap((value) => {
    const timestamp = value ? Date.parse(value) : NaN;
    return Number.isFinite(timestamp) ? [timestamp] : [];
  });
  const sampleTime = Date.parse(page.extractedAt);
  const latest = validDates.length ? Math.max(...validDates) : NaN;
  const age = Number.isFinite(latest) && Number.isFinite(sampleTime) && latest <= sampleTime
    ? Math.floor((sampleTime - latest) / 86400000) : null;
  const main = page.mainContent;

  return [
    {
      ...baseline, id: 'content.author-meta', name: 'اعلان نویسنده', status: author ? 'pass' : 'not-applicable',
      severity: 'info', method: 'خواندن متای نویسنده', expected: 'نام نویسنده در داده استخراج‌شده، در صورت اعلان',
      observed: author || null, evidence: author || 'متای نام نویسنده پیدا نشد. نام نمایشی ممکن است در متن صفحه باشد.',
      location: 'meta[name="author"]', fix: null,
    },
    {
      ...baseline, id: 'content.timestamp-meta', name: 'تاریخ‌های اعلان‌شده محتوا', status: dates.length ? 'pass' : 'not-applicable',
      severity: 'info', method: 'خواندن تاریخ انتشار و تغییر از متادیتای مقاله',
      expected: 'مشاهدهٔ تاریخ اعلان‌شده، در صورت وجود',
      observed: dates.length, evidence: dates.join(' · ') || 'تاریخ انتشار یا تغییر در متادیتای مقاله پیدا نشد.',
      location: 'meta[property^="article:"]', fix: null,
    },
    {
      ...baseline, id: 'content.declared-age', name: 'عمر بر اساس آخرین تاریخ اعلان‌شده', basis: 'internal',
      status: age === null ? 'unavailable' : 'pass', severity: 'info',
      method: 'اختلاف زمان تحلیل و جدیدترین تاریخ قابل پردازش در متادیتای مقاله',
      expected: 'تاریخ اعلان‌شده قابل پردازش و تا زمان مشاهده باشد.',
      observed: age, evidence: age === null ? 'تاریخ قابل استفاده برای محاسبه عمر پیدا نشد.'
        : `آخرین تاریخ اعلان‌شده ${new Date(latest).toISOString()} · ${age} روز تا زمان تحلیل`,
      location: 'meta[property^="article:"]', fix: null,
      ...(age === null ? { dataSource: 'unavailable', confidence: null, measuredAt: null } as const : {}),
    },
    {
      ...baseline, id: 'content.excerpt', name: 'نمونهٔ متن اصلی', basis: 'internal',
      status: !main ? 'unavailable' : main.text.length ? 'pass' : 'warning',
      severity: main && !main.text.length ? 'low' : 'info', method: 'انتخاب main، article یا body و حذف نواحی نویز',
      expected: 'نمونهٔ متنی قابل بررسی',
      observed: main?.text.length ?? null,
      evidence: main ? (main.text.slice(0, 240) || 'متن قابل استخراج پیدا نشد.') : 'نمونه برای این گزارش ثبت نشده است.',
      location: main?.root ?? null, fix: null,
      ...(!main ? { dataSource: 'unavailable', confidence: null, measuredAt: null } as const : {}),
    },
  ];
}
