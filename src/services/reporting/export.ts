/**
 * سرویس گزارش و خروجی — JSON، HTML، Markdown و چاپ/PDF.
 * همهٔ قالب‌ها برای هر یافته فقط «مشکل» و «راه‌حل» را نشان می‌دهند.
 */
import type { AnalysisResult, Issue } from '@/types/analysis';
import { formatDateFa, formatScore } from '@/utils/format';
import { scoreEvidence } from '@/engines/v2/scoring';
import { describeLink } from '@/services/extraction/local-probe';
import { dedupeFindings, SEVERITY_FA, toPlainFinding, type PlainFinding } from './plain';
import {
  countCards,
  escapeHtml,
  findingCard,
  printHtml,
  reportDocument,
  scoreCards,
  section as htmlSection,
} from './document';
import {
  type ExportFormat,
  type ExportSectionId,
  sectionLabel,
  sliceAnalysis,
} from './sections';

export { printHtml } from './document';

const omitLimitations = (key: string, value: unknown) => (key === 'limitations' ? undefined : value);

export function exportJson(result: AnalysisResult): string {
  return JSON.stringify(result, omitLimitations, 2);
}

function plainFindings(result: AnalysisResult): PlainFinding[] {
  const sorted = [...result.issues].sort((a: Issue, b: Issue) => (b.priority ?? 0) - (a.priority ?? 0));
  return dedupeFindings(sorted).map(toPlainFinding);
}

function scoresFor(result: AnalysisResult, section: ExportSectionId) {
  const s = result.scores;
  if (section === 'technical') return [{ label: 'سئوی فنی', value: s.technicalSeo }, { label: 'متادیتا', value: s.metadata }];
  if (section === 'content') return [{ label: 'کیفیت محتوا', value: s.contentQuality }];
  if (section === 'geo') return [{ label: 'آمادگی GEO', value: s.geoReadiness }];
  return [
    { label: 'امتیاز کلی', value: s.overall },
    { label: 'سئوی فنی', value: s.technicalSeo },
    { label: 'کیفیت محتوا', value: s.contentQuality },
    { label: 'آمادگی GEO', value: s.geoReadiness },
    { label: 'متادیتا', value: s.metadata },
  ];
}

function countsFor(result: AnalysisResult, section: ExportSectionId) {
  if (section === 'technical' || section === 'content' || section === 'geo') {
    const by = (status: string) => result.checks.filter((check) => check.status === status).length;
    return { failed: by('fail'), warnings: by('warning'), passed: by('pass') };
  }
  return { failed: result.summary.failed, warnings: result.summary.warnings, passed: result.summary.passed };
}

const showsFindings = (section: ExportSectionId) => section !== 'actions';
const showsActions = (section: ExportSectionId) => section === 'actions';
const showsPassed = (section: ExportSectionId) => section === 'all' || section === 'technical' || section === 'content' || section === 'geo';

/** خروجی Markdown قابل‌خواندن برای همان برش گزارش. */
export function exportMarkdown(result: AnalysisResult, section: ExportSectionId = 'all'): string {
  const data = sliceAnalysis(result, section);
  const findings = plainFindings(data);
  const counts = countsFor(data, section);
  const lines: string[] = [
    `# گزارش WebLens — ${data.title}`,
    '',
    `- **بخش:** ${sectionLabel(section)}`,
    `- **صفحه:** ${data.url}`,
    `- **زمان تحلیل:** ${formatDateFa(data.analyzedAt)}`,
    '',
    '## امتیازها',
    '',
    '| معیار | امتیاز |',
    '| --- | ---: |',
    ...(section === 'technical' || section === 'content' || section === 'geo'
      ? scoresFor(data, section).map(({ label, value }) => `| ${label} | ${formatScore(value)} |`)
      : [
        `| کلی | ${formatScore(data.scores.overall)} |`,
        `| سئوی فنی | ${formatScore(data.scores.technicalSeo)} |`,
        `| کیفیت محتوا | ${formatScore(data.scores.contentQuality)} |`,
        `| آمادگی GEO | ${formatScore(data.scores.geoReadiness)} |`,
        `| متادیتا | ${formatScore(data.scores.metadata)} |`,
      ]),
    '',
    `**${counts.failed} مشکل · ${counts.warnings} مورد نیازمند بررسی · ${counts.passed} بررسی موفق**`,
    '',
  ];

  if (showsFindings(section) && findings.length > 0) {
    lines.push(section === 'summary' ? '## مهم‌ترین کارها' : '## مشکلات و راه‌حل‌ها', '');
    findings.forEach((finding, index) => {
      lines.push(
        `### ${index + 1}. ${finding.title}`,
        '',
        `- **اهمیت:** ${SEVERITY_FA[finding.severity]}`,
        `- **مشکل:** ${finding.problem}`,
        `- **راه‌حل:** ${finding.fix}`,
      );
      const sample = finding.evidence.find(Boolean);
      if (sample) lines.push(`- **در صفحه:** \`${sample.replace(/`/g, "'")}\``);
      lines.push('');
    });
  }

  if (showsActions(section) && data.actionPlan.length > 0) {
    lines.push('## برنامهٔ اقدام', '');
    for (const group of data.actionPlan) {
      lines.push(`### ${group.title}`, '');
      group.items.forEach((item, index) => lines.push(`${index + 1}. **${item.title}** — ${item.action}`));
      lines.push('');
    }
  }

  const passed = data.checks.filter((check) => check.status === 'pass');
  if (showsPassed(section) && passed.length > 0) {
    lines.push('## درست انجام شده', '');
    for (const check of passed) lines.push(`- ✓ ${check.title}`);
    lines.push('');
  }

  lines.push('_این گزارش با افزونهٔ وب‌لنز ساخته شده است · weblens.ir_', '');
  return lines.join('\n');
}

/** نام فایل و محتوای خروجی بر اساس قالب و بخش. PDF از طریق چاپ/Save as PDF. */
export function prepareExport(
  result: AnalysisResult,
  format: ExportFormat,
  section: ExportSectionId = 'all',
): { filename: string; content: string; mime: string; print: boolean } {
  const sliced = sliceAnalysis(result, section);
  const stamp = result.id.slice(0, 8);
  const sectionSlug = section === 'all' ? 'full' : section;
  const base = `weblens-${sectionSlug}-${stamp}`;

  if (format === 'json') {
    return { filename: `${base}.json`, content: exportJson(sliced), mime: 'application/json;charset=utf-8', print: false };
  }
  if (format === 'md') {
    return { filename: `${base}.md`, content: exportMarkdown(result, section), mime: 'text/markdown;charset=utf-8', print: false };
  }
  const html = exportHtml(sliced, section);
  if (format === 'pdf') {
    return { filename: `${base}.pdf`, content: html, mime: 'text/html;charset=utf-8', print: true };
  }
  return { filename: `${base}.html`, content: html, mime: 'text/html;charset=utf-8', print: false };
}

/** دانلود مستقیم فایل خروجی (شامل ساخت واقعی فایل PDF چندصفحه‌ای A4). */
export async function downloadExport(result: AnalysisResult, format: ExportFormat, section: ExportSectionId = 'all'): Promise<void> {
  const prepared = prepareExport(result, format, section);
  if (prepared.print) {
    await printHtml(prepared.content, prepared.filename);
    return;
  }
  downloadFile(prepared.filename, prepared.content, prepared.mime);
}

export function exportHtml(result: AnalysisResult, section: ExportSectionId = 'all'): string {
  if (!result.insight) return legacyHtml(result);
  const findings = plainFindings(result);
  const counts = countsFor(result, section);
  const parts: string[] = [];

  parts.push(htmlSection('امتیازها', scoreCards(scoresFor(result, section))));
  parts.push(`<div style="margin-top:10px">${countCards([
    { label: 'مشکل', value: counts.failed, tone: 'bad' },
    { label: 'نیاز به بررسی', value: counts.warnings, tone: 'warn' },
    { label: 'بررسی موفق', value: counts.passed, tone: 'ok' },
  ])}</div>`);

  if (showsFindings(section)) {
    const title = section === 'summary' ? 'مهم‌ترین کارها' : 'مشکلات و راه‌حل‌ها';
    parts.push(htmlSection(title, findings.length
      ? `<div class="stack">${findings.map((finding, index) => findingCard(finding, index + 1)).join('')}</div>`
      : '<div class="card"><p>مشکل قابل اقدامی پیدا نشد؛ این بخش وضعیت خوبی دارد.</p></div>'));
  }

  if (showsActions(section) && result.actionPlan.length > 0) {
    parts.push(htmlSection('برنامهٔ اقدام', `<div class="stack">${result.actionPlan.map((group) => `<div class="card">
      <h3>${escapeHtml(group.title)}</h3>
      <ol class="steps">${group.items.map((item) => `<li><b>${escapeHtml(item.title)}</b> — ${escapeHtml(item.action)}</li>`).join('')}</ol>
    </div>`).join('')}</div>`));
  }

  const passed = result.checks.filter((check) => check.status === 'pass');
  if (showsPassed(section) && passed.length > 0) {
    parts.push(htmlSection('درست انجام شده', `<div class="card passed">${passed.map((check) =>
      `<span>✓ ${escapeHtml(check.title)}</span>`).join('')}</div>`));
  }

  const extras = evidenceSections(result);
  if (extras.trim()) parts.push(`<div class="appendix">${extras}</div>`);

  return reportDocument({
    kicker: section === 'all' ? 'گزارش کامل' : `گزارش ${sectionLabel(section)}`,
    title: result.title || 'صفحهٔ بدون عنوان',
    url: result.url,
    meta: [`زمان تحلیل: ${formatDateFa(result.analyzedAt)}`, `امتیاز کلی: ${formatScore(result.scores.overall)}`],
    body: parts.join('\n'),
  });
}

function legacyHtml(result: AnalysisResult): string {
  const findings = dedupeFindings(result.checks.filter((check) => check.status === 'fail' || check.status === 'warning'))
    .map(toPlainFinding);
  return reportDocument({
    kicker: 'گزارش تحلیل',
    title: result.title || 'صفحهٔ بدون عنوان',
    url: result.url,
    meta: [`زمان تحلیل: ${formatDateFa(result.analyzedAt)}`],
    body: [
      htmlSection('امتیاز', scoreCards([{ label: 'امتیاز کلی', value: result.scores.overall }])),
      htmlSection('مشکلات و راه‌حل‌ها', `<div class="stack">${findings.map((finding, index) => findingCard(finding, index + 1)).join('')}</div>`),
      evidenceSections(result),
    ].join('\n'),
  });
}

export function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function evidenceSections(result: AnalysisResult): string {
  const performance = result.performanceReports?.map((report) => `<section>
    <h3>${escapeHtml(report.strategy)} · ${escapeHtml(report.receivedAt)}</h3>
    <p>${report.provider === 'crux' ? 'CrUX API' : 'PageSpeed Insights'} · ${escapeHtml(report.requestedUrl)}</p>
    <p>URL آزمایشگاهی · ${escapeHtml(report.labUrl ?? '—')} · URL میدانی · ${escapeHtml(report.fieldUrl ?? '—')}</p>
    ${report.fieldPeriod ? `<p>${escapeHtml(report.fieldPeriod.first)} تا ${escapeHtml(report.fieldPeriod.last)}</p>` : ''}
    <ul class="list">${report.samples.map((sample) => `<li>${escapeHtml(sample.method)} · ${escapeHtml(sample.name)}
      · ${sample.value} ${escapeHtml(sample.unit)}</li>`).join('')}</ul></section>`).join('');
  const semantic = result.semanticReport;
  const search = result.searchVisibility?.map((report) => `<section>
    <h3>${escapeHtml(report.provider)} · ${escapeHtml(report.dimension)} · ${escapeHtml(report.receivedAt)}</h3>
    <p>${escapeHtml(report.property)} · ${escapeHtml(report.page)} · ${report.period ? `${escapeHtml(report.period.start)} تا ${escapeHtml(report.period.end)}` : 'بازه ارائه‌دهنده'}</p>
    ${report.inspection ? `<p>URL Inspection · ${escapeHtml(report.inspection.verdict ?? '—')} · ${escapeHtml(report.inspection.coverage ?? '—')} · ${escapeHtml(report.inspection.googleCanonical ?? '—')}</p>` : ''}
    ${report.inspectionError ? `<p>دادهٔ URL Inspection در دسترس نیست · ${report.inspectionError.status ?? '—'}</p>` : ''}
    ${report.rows.length === 0 ? '<p>ارائه‌دهنده ردیفی برنگرداند.</p>' : ''}
    <ul class="list">${report.rows.map((row) => `<li>${escapeHtml(row.key)} · ${escapeHtml(row.date ?? '—')} · ${row.clicks} کلیک · ${row.impressions} نمایش
      · CTR ${row.ctr === null ? '—' : (row.ctr * 100).toFixed(2) + '٪'} · رتبه میانگین ${row.position}</li>`).join('')}</ul></section>`).join('');
  const citations = result.citationExperiment;
  const crawl = result.siteCrawl;
  const schema = result.schemaVocabulary;
  const linkHealth = result.linkHealth;
  const preview = result.evidenceReport;
  const profile = result.readinessProfile;
  const scoreRows = profile && preview && profile.criteriaVersion === preview.criteriaVersion
    ? ['technical', 'crawlability', 'indexability', 'content', 'geo'].map((category) => {
      const value = scoreEvidence(preview.observations.filter((item) => item.category === category), new Map(Object.entries(profile.weights)));
      return `<li>${category} · نمره ${value.score?.toFixed(1) ?? '—'} · پوشش وزنی ${value.weightedCoverage === null ? '—' : (value.weightedCoverage * 100).toFixed(1) + '٪'}</li>`;
    }).join('') : '';
  return `${performance ? `<h2>اندازه‌گیری عملکرد</h2>${performance}` : ''}
${semantic ? `<h2>تحلیل معنایی با مدل</h2><p class="muted">${escapeHtml(semantic.model)} · ${escapeHtml(semantic.rubricVersion)}</p>
<section><ul class="list">${semantic.findings.map((item) => `<li><b>${escapeHtml(item.criterion)}</b> · ${escapeHtml(item.explanation)}
<blockquote>${escapeHtml(item.quote)}</blockquote>
<p><b>راه‌حل:</b> ${escapeHtml(item.recommendation)}</p></li>`).join('')}</ul></section>` : ''}
${search ? `<h2>عملکرد مشاهده‌شده در جست‌وجو</h2>${search}` : ''}
${citations ? `<h2>آزمایش ثبت‌شده استناد AI</h2><section><p>برند · ${escapeHtml(citations.brand)}</p>
<p>منشأ · ${escapeHtml(citations.source)} · اجراهای ناموفق ${citations.failures?.length ?? 0}</p>
<ul class="list">${citations.runs.map((item) => `<li>${escapeHtml(item.query)} · ${escapeHtml(item.platform)} / ${escapeHtml(item.model)}
· ${escapeHtml(item.date)} · ${escapeHtml(item.language)} / ${escapeHtml(item.region)}
<blockquote>${escapeHtml(item.answer)}</blockquote>
<p>${item.citations.map(escapeHtml).join('، ')}</p></li>`).join('')}</ul></section>` : ''}
${crawl ? `<h2>خزش سایت</h2><section><p>${escapeHtml(crawl.stop)} · ${escapeHtml(crawl.measuredAt)} · ${crawl.pending} مقصد در صف</p>
<ul class="list">${crawl.pages.map((page) => `<li><code>${escapeHtml(page.url)}</code> · ${escapeHtml(page.state)} · ${page.chain.map((step) =>
    `${step.status} ${escapeHtml(step.url)}`).join(' ← ')}</li>`).join('')}</ul>
<p>گروه‌های متن یکسان · ${crawl.duplicates.length}</p></section>` : ''}
${schema ? `<h2>بررسی واژگان Schema.org</h2><section><p>${escapeHtml(schema.version)} · ${schema.checkedTerms} واژه بررسی شد</p>
<ul class="list">${schema.findings.map((item) => `<li>${escapeHtml(item.kind)} · <code>${escapeHtml(item.term)}</code> · بلوک ${item.block} · <code>${escapeHtml(item.path)}</code>
 · ${escapeHtml(item.explanation ?? '')} · ${escapeHtml(item.evidence ?? '')}</li>`).join('')}</ul></section>` : ''}
${linkHealth ? `<h2>سلامت لینک‌ها</h2><section><p>${escapeHtml(linkHealth.checkedAt)} · ${linkHealth.internal} داخلی · ${linkHealth.external} خارجی · ${linkHealth.requested} بررسی‌شده</p>
<ul class="list">${linkHealth.checks.map((item) => `<li><code>${escapeHtml(item.url)}</code> · ${escapeHtml(describeLink(item))} · ${item.result?.chain.map(({ status, url }) =>
  `${status} ${escapeHtml(url)}`).join(' ← ') ?? '—'}</li>`).join('')}</ul></section>` : ''}
${scoreRows ? `<h2>امتیاز سفارشی آمادگی</h2><section><ul class="list">${scoreRows}</ul>
<ul class="list">${Object.entries(profile?.weights ?? {}).map(([id, item]) => `<li>${escapeHtml(id)} · ${item.value} · ${escapeHtml(item.basis)}</li>`).join('')}</ul></section>` : ''}
`;
}
