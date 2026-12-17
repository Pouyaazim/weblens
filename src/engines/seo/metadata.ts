/**
 * بررسی‌های دسته Metadata — زیرمجموعه‌ای از بررسی‌های فنی که امتیاز Metadata را می‌سازد.
 * برای جلوگیری از تکرار، موتور فنی فقط یک بار اجرا می‌شود و نتایج آن اینجا تفکیک می‌شوند.
 */
import type { CheckResult } from '@/types/analysis';

export const METADATA_IDS = new Set([
  'seo.title.exists', 'seo.title.length',
  'seo.meta.description',
  'seo.canonical', 'seo.robots',
  'seo.open-graph', 'seo.twitter-card',
]);

/** بررسی‌های مربوط به Metadata را از نتایج Technical SEO جدا می‌کند. */
export function extractMetadataChecks(checks: CheckResult[]): CheckResult[] {
  return checks
    .filter((c) => METADATA_IDS.has(c.id))
    .map((c) => ({ ...c, category: 'metadata' as const }));
}

/** بررسی‌هایی که پس از جدا شدن متادیتا در دستهٔ Technical SEO می‌مانند. */
export function excludeMetadataChecks(checks: CheckResult[]): CheckResult[] {
  return checks.filter((c) => !METADATA_IDS.has(c.id));
}
