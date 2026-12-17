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

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type CheckStatus = 'pass' | 'fail' | 'warning' | 'not-applicable';

export type Category = 'technical-seo' | 'content' | 'geo' | 'metadata';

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
}
