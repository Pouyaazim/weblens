import type { CheckStatus, Severity } from '@/types/analysis';

/** یافتهٔ ساده‌شده برای نمایش و خروجی: مشکل چیست، چطور اصلاح شود، چه دیدیم. */
export interface PlainFinding {
  id: string;
  title: string;
  status: CheckStatus;
  severity: Severity;
  problem: string;
  fix: string;
  why?: string;
  evidence: string[];
  location?: string | null;
}

interface FindingLike {
  id: string;
  title: string;
  status: CheckStatus;
  severity: Severity;
  description: string;
  recommendation: string;
  whyItMatters?: string;
  evidence: string[];
  location?: string | null;
}

const GENERIC_WHY = /^(این سیگنال|این مورد|این بررسی)/;

/** «چرا مهم است» فقط وقتی نشان داده می‌شود که متن مخصوص همان یافته باشد، نه جملهٔ عمومی دسته. */
export function specificWhy(why?: string | null): string | undefined {
  const text = why?.trim();
  return text && !GENERIC_WHY.test(text) ? text : undefined;
}

export function toPlainFinding(item: FindingLike): PlainFinding {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    severity: item.severity,
    problem: item.description,
    fix: item.recommendation,
    why: specificWhy(item.whyItMatters),
    evidence: item.evidence,
    location: item.location ?? null,
  };
}

function findingKey(item: { title: string; evidence: string[] }): string {
  const evidence = item.evidence.map((value) => value.trim()).filter(Boolean).join('|');
  return evidence || item.title.trim();
}

/** یافته‌هایی که دقیقاً همان شواهد را گزارش می‌کنند یک بار نمایش داده می‌شوند (اولین مورد که اولویت بالاتری دارد). */
export function dedupeFindings<T extends { title: string; evidence: string[] }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = findingKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const SEVERITY_FA: Record<Severity, string> = {
  critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'پایین', info: 'اطلاع‌رسانی',
};

export const STATUS_FA: Record<CheckStatus, string> = {
  pass: 'موفق', fail: 'مشکل', warning: 'نیاز به بررسی', 'not-applicable': 'نامرتبط',
};

/** شواهد فارسی با فونت متن نمایش داده می‌شود؛ فونت monospace حروف فارسی را از هم جدا می‌کند. */
export const hasPersian = (text: string) => /[\u0600-\u06FF]/.test(text);
