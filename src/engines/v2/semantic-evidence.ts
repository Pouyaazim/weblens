import { semanticCriteria, type SemanticReport } from '@/services/ai/evidence-analysis';
import type { EvidenceReport, Observation } from './report';

const contentCriteria = new Set(['topic', 'intent', 'content-gaps', 'content-structure']);

export function attachSemanticEvidence(report: EvidenceReport, semantic: SemanticReport): EvidenceReport {
  const findings = new Map(semantic.findings.map((finding) => [finding.criterion, finding]));
  const semanticObservations = semanticCriteria.map((criterion): Observation => {
    const category = contentCriteria.has(criterion) ? 'content' : 'geo';
    const finding = findings.get(criterion);
    return {
      id: `${category}.semantic.${criterion}`, name: criterion, category, basis: 'internal',
      source: category === 'content' ? 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content'
        : 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide',
      method: `ارزیابی مدل بر اساس ${semantic.rubricVersion}، همراه با شاهد قابل تطبیق`,
      expected: 'تفسیر معیار همراه نقل‌قول منطبق با نمونه متن',
      status: !finding ? 'unavailable' : finding.state === 'supported' ? 'pass' : 'warning',
      severity: finding?.state === 'needs-review' ? 'low' : 'info',
      observed: finding?.explanation ?? null, evidence: finding?.quote ?? 'مدل شاهد متنی قابل تطبیق برای این معیار ارائه نکرد.',
      location: finding ? `${semantic.root}, offset ${finding.offset}` : null,
      dataSource: finding ? 'ai-model' : 'unavailable', measuredAt: semantic.measuredAt,
      confidence: finding?.confidence ?? null, fix: finding?.recommendation || null, weight: null, earned: null,
    };
  });
  const ids = new Set(semanticObservations.map(({ id }) => id));
  const observations = [...report.observations.filter(({ id }) => !ids.has(id)), ...semanticObservations];
  const coverage = { ...report.coverage };
  for (const category of ['content', 'geo'] as const) {
    const group = observations.filter((item) => item.category === category);
    const unavailable = group.filter(({ status }) => status === 'unavailable').length;
    const notApplicable = group.filter(({ status }) => status === 'not-applicable').length;
    coverage[category] = { measured: group.length - unavailable - notApplicable, unavailable, notApplicable };
  }
  return { ...report, evaluator: { model: semantic.model, rubricVersion: semantic.rubricVersion }, observations, coverage };
}
