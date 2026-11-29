/**
 * ابزار مشترک تولید بررسی با متادیتای یافته.
 * اولویت بر اساس Severity و اطمینان محاسبه می‌شود؛ وزن آن یک عامل کوچک است.
 */
import type { CheckResult, ConfidenceLevel, Severity } from '@/types/analysis';

export const SEVERITY_PRIORITY: Record<Severity, number> = {
  critical: 100,
  high: 80,
  medium: 55,
  low: 30,
  info: 10,
};

export const CONFIDENCE_FACTOR: Record<ConfidenceLevel, number> = {
  high: 1,
  medium: 0.75,
  low: 0.5,
};

export function priorityOf(severity: Severity, confidence: ConfidenceLevel = 'high', weight = 1): number {
  const base = SEVERITY_PRIORITY[severity] * CONFIDENCE_FACTOR[confidence];
  const weightBonus = Math.min(10, Math.max(0, weight - 1) * 2);
  return Math.max(0, Math.min(100, Math.round(base + weightBonus)));
}

export function makeCheck(
  partial: Partial<CheckResult> & Pick<CheckResult, 'id' | 'title' | 'status' | 'severity'>,
): CheckResult {
  const confidence = partial.confidence ?? 'high';
  return {
    category: 'technical-seo',
    description: '',
    evidence: [],
    recommendation: '',
    weight: 1,
    findingType:
      partial.status === 'fail' ? 'verified'
        : partial.status === 'warning' ? 'risk'
          : 'informational',
    confidence,
    analysisKind: 'deterministic',
    location: null,
    whyItMatters: '',
    impact: '',
    docs: [],
    ...partial,
    priority: partial.priority ?? priorityOf(partial.severity, confidence, partial.weight ?? 1),
  };
}

/** تقسیم رشتهٔ robots به دستورهای مستقل. */
export function parseRobotsDirectives(raw: string): string[] {
  return raw
    .toLowerCase()
    .split(/[,;]/)
    .map((d) => d.trim())
    .filter(Boolean);
}

/** استخراج دستور max-snippet یا سایر دستورهای مقداردار. */
export function findDirective(directives: string[], name: string): string | null {
  const found = directives.find((d) => d === name || d.startsWith(`${name}:`));
  if (!found) return null;
  const parts = found.split(':');
  return parts.length > 1 ? parts[1] ?? null : null;
}

/** نسبت اشتراک واژه‌های معنادار دو متن. */
export function termOverlap(source: string, target: string, minLength = 4): { ratio: number; matched: string[]; missing: string[] } {
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const sourceTerms = [...new Set(normalize(source).split(/\s+/).filter((w) => w.length >= minLength))];
  const targetText = normalize(target);
  if (sourceTerms.length === 0) return { ratio: 0, matched: [], missing: [] };
  const matched = sourceTerms.filter((w) => targetText.includes(w));
  return {
    ratio: matched.length / sourceTerms.length,
    matched,
    missing: sourceTerms.filter((w) => !matched.includes(w)),
  };
}
