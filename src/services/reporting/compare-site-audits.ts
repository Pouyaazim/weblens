import { auditAxes, type AuditAxis, type SiteAudit } from '@/engines/v2/site-audit';

export function compareSiteAudits(previous: SiteAudit, current: SiteAudit) {
  const warnings: string[] = [];
  if (previous.seed !== current.seed || previous.rubric !== current.rubric) {
    return { warnings: ['نشانی شروع یا نسخهٔ معیار یکسان نیست.'], pages: [], overallDelta: null };
  }
  const before = new Map(previous.pages.map((page) => [page.url, page]));
  if (previous.pages.length !== current.pages.length || current.pages.some((page) => !before.has(page.url))) {
    warnings.push('مجموعهٔ URLهای دو خزش یکسان نیست. تغییر امتیاز کل سایت قابل مقایسه نیست.');
  }
  for (const key of ['maxPages', 'maxDepth', 'stop', 'pending'] as const) {
    if (previous.scope[key] !== current.scope[key]) {
      warnings.push('محدوده، وضعیت پایان یا پوشش صف خزش تغییر کرده است.');
      break;
    }
  }
  const pages = current.pages.flatMap((page) => {
    const old = before.get(page.url);
    if (!old) return [];
    if (old.finalUrl !== page.finalUrl) {
      return [{ url: page.url, deltas: {} as Partial<Record<AuditAxis, number>>, newIssues: [], resolved: [],
        coverageChanged: true }];
    }
    const oldFindings = new Map(old.findings.map((finding) => [finding.id, finding]));
    const missingState = (status: string) => ['missing', 'not-applicable', 'not-tested'].includes(status) ? status : 'evaluated';
    const axisComparable = (axis: AuditAxis) => {
      const candidates = page.findings.filter((finding) => finding.axis === axis);
      return candidates.length === old.findings.filter((finding) => finding.axis === axis).length && candidates.every((finding) => {
        const prior = oldFindings.get(finding.id);
        return prior?.weight === finding.weight && missingState(prior.status) === missingState(finding.status);
      });
    };
    const comparable = new Set(auditAxes.filter(axisComparable));
    const deltas: Partial<Record<AuditAxis, number>> = {};
    for (const axis of comparable) {
      const previousValue = old.scores[axis].value;
      const currentValue = page.scores[axis].value;
      if (previousValue !== null && currentValue !== null) deltas[axis] = Math.round((currentValue - previousValue) * 10) / 10;
    }
    const problem = (status: string) => status === 'warning' || status === 'fail';
    const newIssues = page.findings.filter((finding) => oldFindings.get(finding.id)?.status === 'pass' && problem(finding.status));
    const resolved = page.findings.filter((finding) => {
      const previous = oldFindings.get(finding.id);
      return finding.status === 'pass' && !!previous && problem(previous.status);
    });
    return { url: page.url, deltas, newIssues, resolved, coverageChanged: comparable.size !== auditAxes.length };
  });
  if (pages.some(({ coverageChanged }) => coverageChanged)) warnings.push('پوشش معیارها یا مقصد نهایی برخی صفحات عوض شده است. امتیازهای ناسازگار کنار گذاشته شده‌اند.');
  if (current.pages.some((page) => before.get(page.url)?.priority !== page.priority)) warnings.push('وزن اهمیت صفحات تغییر کرده است.');
  if (auditAxes.some((axis) => current.overall.weights[axis] !== previous.overall.weights[axis])) warnings.push('وزن دسته‌ها تغییر کرده است.');
  return {
    warnings, pages,
    overallDelta: !warnings.length && previous.overall.value !== null && current.overall.value !== null
      ? Math.round((current.overall.value - previous.overall.value) * 10) / 10 : null,
  };
}
