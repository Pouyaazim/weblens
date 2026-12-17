import type { AnalysisResult } from '@/types/analysis';

const order = { fail: 0, warning: 1, pass: 2 } as const;
function rank(status: string | undefined): number | undefined {
  if (status === 'fail' || status === 'warning' || status === 'pass') return order[status];
  return undefined;
}

export function compareReports(previous: AnalysisResult, current: AnalysisResult) {
  if (previous.url !== current.url) return null;
  const useEvidence = Boolean(previous.evidenceReport || current.evidenceReport);
  if (useEvidence && (!previous.evidenceReport || !current.evidenceReport
    || previous.evidenceReport.criteriaVersion !== current.evidenceReport.criteriaVersion)) return null;
  const before = useEvidence ? previous.evidenceReport!.observations : previous.checks;
  const after = useEvidence ? current.evidenceReport!.observations : current.checks;
  const index = new Map(before.map((item) => [item.id, item]));
  return after.flatMap((item) => {
    const old = index.get(item.id);
    if (!old) return [];
    const first = rank(old.status);
    const second = rank(item.status);
    const sameSource = 'dataSource' in item && 'dataSource' in old ? item.dataSource === old.dataSource
      && (item.dataSource !== 'ai-model' || (
        previous.evidenceReport?.evaluator?.model === current.evidenceReport?.evaluator?.model
        && previous.evidenceReport?.evaluator?.rubricVersion === current.evidenceReport?.evaluator?.rubricVersion
      )) : true;
    if (old.status === item.status && sameSource) return [];
    const direction = first === undefined || second === undefined || !sameSource ? 'coverage'
      : second > first ? 'better' : 'worse';
    return [{ id: item.id, name: 'name' in item ? item.name : item.title, from: old.status, to: item.status, direction }];
  });
}
