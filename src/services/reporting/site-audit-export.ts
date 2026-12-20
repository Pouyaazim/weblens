import { auditAxes, type AuditAxis, type AuditFinding, type SiteAudit } from '@/engines/v2/site-audit';
import { formatDateFa } from '@/utils/format';
import { countCards, escapeHtml, findingCard, reportDocument, scoreCards, section } from './document';
import { dedupeFindings, SEVERITY_FA, type PlainFinding } from './plain';

const AXIS_FA: Record<AuditAxis, string> = { technical: 'سئوی فنی', content: 'سئوی محتوا', geo: 'آمادگی GEO' };
const severityOrder = ['critical', 'high', 'medium', 'low', 'info'];

function toPlain(finding: AuditFinding): PlainFinding {
  return {
    id: finding.id,
    title: finding.title,
    status: finding.status === 'fail' ? 'fail' : 'warning',
    severity: finding.severity,
    problem: finding.explanation,
    fix: finding.recommendation,
    evidence: finding.evidence ? [finding.evidence] : [],
  };
}

/** گزارش HTML/PDF برای Audit چندصفحه‌ای سایت. */
export function exportSiteAuditHtml(audit: SiteAudit): string {
  const problems = (findings: AuditFinding[]) => dedupeFindings(
    findings
      .filter((finding) => finding.status === 'fail' || finding.status === 'warning')
      .sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity))
      .map(toPlain),
  );

  const severityCounts = (['critical', 'high', 'medium', 'low'] as const).map((key) => ({
    label: `شدت ${SEVERITY_FA[key]}`,
    value: audit.severity[key] ?? 0,
    tone: key === 'critical' || key === 'high' ? 'bad' as const : key === 'medium' ? 'warn' as const : 'info' as const,
  }));

  const common = audit.common.length
    ? `<div class="stack">${audit.common.map((item) => `<div class="card">
        <div class="finding-head"><h3>${escapeHtml(item.title)}</h3><span class="chip">${item.urls.length.toLocaleString('fa')} صفحه</span></div>
        <ul class="list">${item.urls.slice(0, 8).map((url) => `<li><code>${escapeHtml(url)}</code></li>`).join('')}</ul>
      </div>`).join('')}</div>`
    : '';

  const pages = audit.pages.map((page) => {
    const list = problems(page.findings);
    return `<div class="card" style="margin-top:12px">
      <h3 class="ltr" style="word-break:break-all">${escapeHtml(page.url)}</h3>
      <div class="meta">${auditAxes.map((axis) => `<span class="chip">${AXIS_FA[axis]}: ${page.scores[axis].value === null ? '—' : Math.round(page.scores[axis].value).toLocaleString('fa')}</span>`).join('')}
      <span class="chip">${list.length.toLocaleString('fa')} مورد برای اصلاح</span></div>
    </div>
    ${list.length ? `<div class="stack" style="margin-top:8px">${list.map((finding, index) => findingCard(finding, index + 1)).join('')}</div>` : '<p class="muted" style="margin-top:6px">مشکلی برای این صفحه ثبت نشد.</p>'}`;
  }).join('');

  let host = audit.seed;
  try { host = new URL(audit.seed).hostname; } catch { /* keep seed */ }

  return reportDocument({
    kicker: 'گزارش Audit سایت',
    title: host,
    url: audit.seed,
    meta: [`زمان: ${formatDateFa(audit.analyzedAt)}`, `${audit.pages.length.toLocaleString('fa')} صفحه بررسی شد`],
    body: [
      section('امتیازها', scoreCards([
        { label: 'امتیاز کل سایت', value: audit.overall.value },
        ...auditAxes.map((axis) => ({ label: AXIS_FA[axis], value: audit.averages[axis].value })),
      ])),
      `<div style="margin-top:10px">${countCards(severityCounts)}</div>`,
      section('مشکلات تکراری در چند صفحه', common),
      section('گزارش هر صفحه', pages),
    ].join('\n'),
  });
}
