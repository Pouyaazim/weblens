import type { AnalysisResult, Category } from '@/types/analysis';

/** بخش‌های قابل انتخاب برای خروجی. */
export const EXPORT_SECTIONS = [
  { id: 'all', label: 'همهٔ گزارش' },
  { id: 'summary', label: 'خلاصه و امتیازها' },
  { id: 'technical', label: 'سئوی فنی' },
  { id: 'content', label: 'محتوا' },
  { id: 'geo', label: 'GEO' },
  { id: 'issues', label: 'یافته‌ها' },
  { id: 'actions', label: 'اقدام‌ها' },
] as const;

export type ExportSectionId = (typeof EXPORT_SECTIONS)[number]['id'];
export type ExportFormat = 'json' | 'html' | 'md' | 'pdf';

export const EXPORT_FORMATS: Array<{ id: ExportFormat; label: string }> = [
  { id: 'md', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'json', label: 'JSON' },
  { id: 'pdf', label: 'PDF' },
];

const CATEGORY_BY_SECTION: Partial<Record<ExportSectionId, Category[]>> = {
  technical: ['technical-seo', 'metadata'],
  content: ['content'],
  geo: ['geo'],
};

/** برش نتیجهٔ تحلیل به همان بخشی که کاربر برای خروجی انتخاب کرده است. */
export function sliceAnalysis(result: AnalysisResult, section: ExportSectionId): AnalysisResult {
  if (section === 'all') return result;

  if (section === 'summary') {
    return {
      ...result,
      checks: [],
      issues: [...result.issues].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).slice(0, 5),
      recommendations: [],
      actionPlan: [],
      evidenceReport: undefined,
      performanceReports: undefined,
      semanticReport: undefined,
      searchVisibility: undefined,
      citationExperiment: undefined,
      siteCrawl: undefined,
      schemaVocabulary: undefined,
      linkHealth: undefined,
    };
  }

  if (section === 'issues') {
    return {
      ...result,
      checks: result.checks.filter((c) => c.status === 'fail' || c.status === 'warning'),
      recommendations: [],
      actionPlan: [],
      evidenceReport: undefined,
    };
  }

  if (section === 'actions') {
    return {
      ...result,
      checks: [],
      issues: [],
      evidenceReport: undefined,
      performanceReports: undefined,
      semanticReport: undefined,
      searchVisibility: undefined,
      citationExperiment: undefined,
      siteCrawl: undefined,
      schemaVocabulary: undefined,
      linkHealth: undefined,
    };
  }

  const categories = CATEGORY_BY_SECTION[section] ?? [];
  const checks = result.checks.filter((c) => categories.includes(c.category));
  const issues = result.issues.filter((issue) => categories.includes(issue.category));
  const issueIds = new Set(issues.map((issue) => issue.id));

  return {
    ...result,
    checks,
    issues,
    recommendations: result.recommendations.filter((item) => categories.includes(item.category)),
    actionPlan: result.actionPlan
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => issueIds.has(item.id) || checks.some((c) => c.id === item.id || c.title === item.title)),
      }))
      .filter((group) => group.items.length > 0),
    evidenceReport: undefined,
    performanceReports: section === 'technical' ? result.performanceReports : undefined,
    semanticReport: section === 'content' || section === 'geo' ? result.semanticReport : undefined,
    siteCrawl: section === 'technical' ? result.siteCrawl : undefined,
    schemaVocabulary: section === 'technical' ? result.schemaVocabulary : undefined,
    linkHealth: section === 'technical' ? result.linkHealth : undefined,
    searchVisibility: undefined,
    citationExperiment: undefined,
  };
}

export function sectionLabel(section: ExportSectionId): string {
  return EXPORT_SECTIONS.find((item) => item.id === section)?.label ?? section;
}
