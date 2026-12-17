/**
 * تایپ‌های موتورهای تحلیل، امتیازدهی و پیشنهادها.
 */
import type { PageData } from './page';
import type { EvidenceReport } from '@/engines/v2/report';
import type { PerformanceReport } from '@/services/performance/pagespeed';
import type { SemanticReport } from '@/services/ai/evidence-analysis';
import type { SearchVisibility } from '@/services/visibility/search';
import type { CitationExperiment } from '@/services/visibility/citations';
import type { SiteCrawl } from '@/services/extraction/site-crawl';
import type { LinkHealthReport } from '@/services/extraction/local-probe';
import type { VocabularyReport } from '@/services/extraction/schema-vocabulary';
import type { ReadinessWeights } from '@/engines/v2/scoring';
import type { PageInsight } from './insights';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type CheckStatus = 'pass' | 'fail' | 'warning' | 'not-applicable';

export type Category = 'technical-seo' | 'content' | 'geo' | 'metadata';

/** نوع یافته — تفکیک شواهد قطعی از ریسک، فرصت و استنباط. */
export type FindingType = 'verified' | 'risk' | 'opportunity' | 'heuristic' | 'informational';

/** سطح اطمینان تحلیل. */
export type ConfidenceLevel = 'high' | 'medium' | 'low';

/** ماهیت تحلیل: اندازه‌گیری قطعی، استنباط قاعده‌محور، یا خروجی مدل. */
export type AnalysisKind = 'deterministic' | 'inferential' | 'ai';

export interface CheckResult {
  /** شناسه پایدار بررسی، مثل `seo.title.length` */
  id: string;
  category: Category;
  title: string;
  description: string;
  status: CheckStatus;
  severity: Severity;
  /** شواهد واقعی از صفحه */
  evidence: string[];
  /** پیشنهاد اصلاح مشخص و عملی */
  recommendation: string;
  /** وزن این بررسی در امتیاز دسته خودش (۰ تا ۱) */
  weight: number;
  /** نوع یافته؛ در صورت نبود از وضعیت استخراج می‌شود. */
  findingType?: FindingType;
  /** سطح اطمینان؛ در بررسی‌های قطعی «high» است. */
  confidence?: ConfidenceLevel;
  /** ماهیت تحلیل. */
  analysisKind?: AnalysisKind;
  /** محل دقیق در صفحه (selector یا توضیح موقعیت). */
  location?: string | null;
  /** دلیل اهمیت یافته. */
  whyItMatters?: string;
  /** تأثیر احتمالی به زبان ساده. */
  impact?: string;
  /** مستندات رسمی مرتبط در صورت وجود. */
  docs?: string[];
  /** اولویت محاسبه‌شده ۰ تا ۱۰۰. */
  priority?: number;
}

export interface ScoreBreakdown {
  checkId: string;
  title: string;
  weight: number;
  earned: number;
  status: CheckStatus;
}

export interface CategoryScore {
  category: Category;
  score: number; // ۰ تا ۱۰۰
  breakdown: ScoreBreakdown[];
}

export interface PageScores {
  technicalSeo: number;
  contentQuality: number;
  geoReadiness: number;
  metadata: number;
  overall: number;
  categories: CategoryScore[];
}

export interface Recommendation {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  evidence: string[];
  problem: string;
  impact: string;
  action: string;
  source: 'rule' | 'ai';
  status: 'pending' | 'approved' | 'rejected';
}

/** یافته یکپارچهٔ موتور Issue — با شواهد، اطمینان و نوع تحلیل. */
export interface Issue {
  id: string;
  checkId: string;
  category: Category;
  severity: Severity;
  title: string;
  description: string;
  evidence: string[];
  location: string | null;
  whyItMatters: string;
  impact: string;
  recommendation: string;
  confidence: ConfidenceLevel;
  findingType: FindingType;
  analysisKind: AnalysisKind;
  docs: string[];
  /** ۰ تا ۱۰۰؛ از Severity و اطمینان محاسبه می‌شود، نه نظر مدل. */
  priority: number;
  status: CheckStatus;
}

export interface ActionPlanItem {
  id: string;
  title: string;
  action: string;
  severity: Severity;
  priority: number;
}

export interface ActionPlanGroup {
  key: 'immediate' | 'short-term' | 'long-term';
  title: string;
  description: string;
  items: ActionPlanItem[];
}

/** پوشش تحلیل — چند بررسی واقعاً اندازه‌گیری شده و چند مورد استنباطی است. */
export interface AnalysisCoverage {
  total: number;
  measured: number;
  inferential: number;
  ai: number;
  byCategory: Record<Category, number>;
  byConfidence: Record<ConfidenceLevel, number>;
  byFindingType: Record<FindingType, number>;
}

export interface AnalysisResult {
  performanceReports?: PerformanceReport[];
  semanticReport?: SemanticReport;
  searchVisibility?: SearchVisibility[];
  citationExperiment?: CitationExperiment;
  citationHistory?: CitationExperiment[];
  siteCrawl?: SiteCrawl;
  linkHealth?: LinkHealthReport;
  schemaVocabulary?: VocabularyReport;
  readinessProfile?: { criteriaVersion: string; weights: ReadinessWeights };
  algorithmVersion?: 'V1';
  evidenceReport?: EvidenceReport;
  id: string;
  url: string;
  title: string;
  analyzedAt: string;
  page: PageData;
  checks: CheckResult[];
  scores: PageScores;
  recommendations: Recommendation[];
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    passed: number;
    failed: number;
    warnings: number;
    notApplicable: number;
  };
  /** یافته‌های یکپارچه و اولویت‌بندی‌شده. */
  issues: Issue[];
  /** برنامهٔ اقدام مرحله‌بندی‌شده. */
  actionPlan: ActionPlanGroup[];
  /** تحلیل تفصیلی موتورهای تخصصی. */
  insight: PageInsight;
  coverage: AnalysisCoverage;
  /** محدودیت‌های شفاف تحلیل که از داخل افزونه قابل بررسی نیستند. */
  limitations: string[];
  engineVersion: string;
}
