/**
 * Issue Engine — یکپارچه‌سازی بررسی‌ها به یافته‌های قابل اقدام.
 * - Deduplication بر اساس شناسهٔ بررسی انجام می‌شود.
 * - Severity، Confidence و نوع یافته از داده واقعی می‌آیند، نه از مدل.
 * - اولویت از Severity و اطمینان محاسبه می‌شود.
 */
import type {
  ActionPlanGroup, AnalysisCoverage, CheckResult, ConfidenceLevel, FindingType, Issue, Severity,
} from '@/types/analysis';
import { priorityOf } from '../shared/check';

const IMPACT_FA: Record<Severity, string> = {
  critical: 'این مورد می‌تواند مانع دیده‌شدن صفحه در نتایج جست‌وجو شود یا اثر جدی داشته باشد.',
  high: 'این مورد اثر قابل توجهی بر کیفیت فنی یا دیده‌شدن صفحه دارد.',
  medium: 'این مورد کیفیت صفحه را کاهش می‌دهد و بهتر است در برنامهٔ بهبود قرار بگیرد.',
  low: 'این مورد اثر محدودی دارد اما اصلاح آن کیفیت را بهبود می‌دهد.',
  info: 'این مورد اطلاع‌رسانی است و اقدام فوری لازم ندارد.',
};

const DEFAULT_WHY: Record<string, string> = {
  'technical-seo': 'این سیگنال روی کشف، ایندکس یا درک فنی صفحه توسط موتورهای جست‌وجو اثر دارد.',
  metadata: 'این سیگنال روی نمایش و درک صفحه در نتایج جست‌وجو و اشتراک‌گذاری اثر دارد.',
  content: 'این سیگنال روی کیفیت، وضوح و سودمندی محتوا اثر دارد.',
  geo: 'این سیگنال روی قابلیت استخراج و پاسخ‌دهی محتوا در سیستم‌های بازیابی مبتنی بر AI اثر دارد.',
};

function defaultFindingType(check: CheckResult): FindingType {
  if (check.findingType) return check.findingType;
  if (check.status === 'fail') return 'verified';
  if (check.status === 'warning') return 'risk';
  return 'informational';
}

function defaultConfidence(check: CheckResult): ConfidenceLevel {
  if (check.confidence) return check.confidence;
  const analysisKind = check.analysisKind ?? 'deterministic';
  if (analysisKind === 'deterministic') return 'high';
  return 'medium';
}

/** تبدیل بررسی‌ها به Issueهای یکتا و اولویت‌بندی‌شده. */
export function buildIssues(checks: CheckResult[]): Issue[] {
  const relevant = checks.filter((c) => c.status === 'fail' || c.status === 'warning');
  const map = new Map<string, Issue>();

  for (const check of relevant) {
    const confidence = defaultConfidence(check);
    const analysisKind = check.analysisKind ?? 'deterministic';
    const findingType = defaultFindingType(check);
    const issue: Issue = {
      id: check.id,
      checkId: check.id,
      category: check.category,
      severity: check.severity,
      title: check.title,
      description: check.description,
      evidence: check.evidence,
      location: check.location ?? null,
      whyItMatters: check.whyItMatters || DEFAULT_WHY[check.category] || '',
      impact: check.impact || IMPACT_FA[check.severity],
      recommendation: check.recommendation,
      confidence,
      findingType,
      analysisKind,
      docs: check.docs ?? [],
      priority: check.priority ?? priorityOf(check.severity, confidence, check.weight),
      status: check.status,
    };
    const existing = map.get(issue.id);
    if (!existing) {
      map.set(issue.id, issue);
      continue;
    }
    // Deduplication: قوی‌ترین شواهد و بالاترین اولویت حفظ می‌شود.
    map.set(issue.id, {
      ...existing,
      evidence: [...new Set([...existing.evidence, ...issue.evidence])],
      priority: Math.max(existing.priority, issue.priority),
      severity: severityRank(issue.severity) > severityRank(existing.severity) ? issue.severity : existing.severity,
    });
  }

  return [...map.values()].sort((a, b) => b.priority - a.priority);
}

function severityRank(severity: Severity): number {
  return { critical: 5, high: 4, medium: 3, low: 2, info: 1 }[severity];
}

/** ساخت برنامهٔ اقدام مرحله‌بندی‌شده از یافته‌ها. */
export function buildActionPlan(issues: Issue[]): ActionPlanGroup[] {
  const groups: ActionPlanGroup[] = [
    {
      key: 'immediate',
      title: 'اقدام فوری',
      description: 'موارد بحرانی و با اثر بالا که بهتر است پیش از ادامهٔ بهینه‌سازی رفع شوند.',
      items: [],
    },
    {
      key: 'short-term',
      title: 'بهبود کوتاه‌مدت',
      description: 'موارد متوسط که کیفیت صفحه را به‌طور محسوس بهبود می‌دهند.',
      items: [],
    },
    {
      key: 'long-term',
      title: 'بهبود تدریجی',
      description: 'فرصت‌های کم‌اثرتر و بهبودهای تکمیلی.',
      items: [],
    },
  ];

  for (const issue of issues) {
    const group = issue.severity === 'critical' || issue.severity === 'high'
      ? groups[0]
      : issue.severity === 'medium'
        ? groups[1]
        : groups[2];
    group?.items.push({
      id: issue.id,
      title: issue.title,
      action: issue.recommendation,
      severity: issue.severity,
      priority: issue.priority,
    });
  }

  return groups
    .filter((g) => g.items.length > 0)
    .map((g) => ({ ...g, items: g.items.sort((a, b) => b.priority - a.priority) }));
}

/** محاسبهٔ پوشش تحلیل. */
export function computeCoverage(checks: CheckResult[]): AnalysisCoverage {
  const coverage: AnalysisCoverage = {
    total: checks.length,
    measured: 0,
    inferential: 0,
    ai: 0,
    byCategory: { 'technical-seo': 0, content: 0, geo: 0, metadata: 0 },
    byConfidence: { high: 0, medium: 0, low: 0 },
    byFindingType: { verified: 0, risk: 0, opportunity: 0, heuristic: 0, informational: 0 },
  };
  for (const check of checks) {
    const kind = check.analysisKind ?? 'deterministic';
    if (kind === 'deterministic') coverage.measured += 1;
    else if (kind === 'inferential') coverage.inferential += 1;
    else coverage.ai += 1;
    coverage.byCategory[check.category] += 1;
    coverage.byConfidence[defaultConfidence(check)] += 1;
    coverage.byFindingType[defaultFindingType(check)] += 1;
  }
  return coverage;
}
