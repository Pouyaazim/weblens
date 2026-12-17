/**
 * سرویس گزارش و خروجی — JSON، HTML، Markdown و چاپ/PDF.
 * گزارش HTML از ساختار Report Builder ساخته می‌شود و شامل یافته‌ها، شواهد،
 * برنامهٔ اقدام و محدودیت‌هاست.
 */
import type { AnalysisResult } from '@/types/analysis';
import { formatDateFa, formatScore } from '@/utils/format';
import { scoreEvidence } from '@/engines/v2/scoring';
import { describeLink } from '@/services/extraction/local-probe';
import { buildReport } from './report-builder';
import {
  type ExportFormat,
  type ExportSectionId,
  sectionLabel,
  sliceAnalysis,
} from './sections';

export function exportJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}

/** خروجی Markdown قابل‌خواندن برای همان برش گزارش. */
export function exportMarkdown(result: AnalysisResult, section: ExportSectionId = 'all'): string {
  const data = sliceAnalysis(result, section);
  const lines: string[] = [
    `# گزارش WebLens — ${data.title}`,
    '',
    `- **بخش:** ${sectionLabel(section)}`,
    `- **صفحه:** ${data.url}`,
    `- **زمان تحلیل:** ${formatDateFa(data.analyzedAt)}`,
    `- **موتور:** ${data.engineVersion ?? '—'}`,
    '',
    '## امتیازها',
    '',
    `| معیار | امتیاز |`,
    `| --- | ---: |`,
    `| کلی | ${formatScore(data.scores.overall)} |`,
    `| سئوی فنی | ${formatScore(data.scores.technicalSeo)} |`,
    `| کیفیت محتوا | ${formatScore(data.scores.contentQuality)} |`,
    `| آمادگی GEO | ${formatScore(data.scores.geoReadiness)} |`,
    `| متادیتا | ${formatScore(data.scores.metadata)} |`,
    '',
  ];

  if (section === 'all' || section === 'summary') {
    lines.push(
      '## خلاصه وضعیت',
      '',
      `- بحرانی: ${data.summary.critical}`,
      `- بالا: ${data.summary.high}`,
      `- متوسط: ${data.summary.medium}`,
      `- پایین: ${data.summary.low}`,
      `- موفق: ${data.summary.passed}`,
      `- ناموفق: ${data.summary.failed}`,
      '',
    );
  }

  if (data.issues.length > 0) {
    lines.push('## یافته‌ها', '');
    for (const issue of data.issues) {
      lines.push(
        `### ${issue.title}`,
        '',
        `- شدت: ${SEVERITY_FA[issue.severity]}`,
        `- اطمینان: ${CONFIDENCE_FA[issue.confidence]}`,
        `- پیشنهاد: ${issue.recommendation}`,
      );
      if (issue.evidence.length) {
        lines.push('- شواهد:');
        for (const item of issue.evidence) lines.push(`  - \`${item.replace(/`/g, "'")}\``);
      }
      lines.push('');
    }
  }

  if (data.actionPlan.length > 0) {
    lines.push('## برنامهٔ اقدام', '');
    for (const group of data.actionPlan) {
      lines.push(`### ${group.title}`, '', group.description, '');
      for (const item of group.items) {
        lines.push(`- **${item.title}** — ${item.action}`);
      }
      lines.push('');
    }
  }

  if (data.checks.length > 0 && section !== 'issues' && section !== 'actions') {
    lines.push('## بررسی‌ها', '');
    for (const check of data.checks) {
      lines.push(`- **${check.title}** (${check.status}): ${check.description}`);
    }
    lines.push('');
  }

  if (data.limitations.length > 0 && (section === 'all' || section === 'summary')) {
    lines.push('## محدودیت‌ها', '');
    for (const item of data.limitations) lines.push(`- ${item}`);
    lines.push('');
  }

  lines.push('_این گزارش توسط WebLens تولید شده است. امتیازها معیار رسمی موتورهای جست‌وجو نیستند._', '');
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
    return {
      filename: `${base}.json`,
      content: exportJson(sliced),
      mime: 'application/json;charset=utf-8',
      print: false,
    };
  }
  if (format === 'md') {
    return {
      filename: `${base}.md`,
      content: exportMarkdown(result, section),
      mime: 'text/markdown;charset=utf-8',
      print: false,
    };
  }
  const html = exportHtml(sliced);
  if (format === 'pdf') {
    return {
      filename: `${base}.pdf`,
      content: html,
      mime: 'text/html;charset=utf-8',
      print: true,
    };
  }
  return {
    filename: `${base}.html`,
    content: html,
    mime: 'text/html;charset=utf-8',
    print: false,
  };
}

/** دانلود یا باز کردن دیالوگ چاپ (برای PDF) بر اساس انتخاب کاربر. */
export function downloadExport(
  result: AnalysisResult,
  format: ExportFormat,
  section: ExportSectionId = 'all',
): void {
  const prepared = prepareExport(result, format, section);
  if (prepared.print) {
    printHtml(prepared.content);
    return;
  }
  downloadFile(prepared.filename, prepared.content, prepared.mime);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

const STYLE = `
  body { font-family: Tahoma, sans-serif; max-width: 980px; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; line-height: 1.8; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.15rem; margin-top: 2rem; border-bottom: 1px solid #ddd; padding-bottom: .4rem; }
  table { width: 100%; border-collapse: collapse; margin-top: .6rem; }
  th, td { border: 1px solid #ddd; padding: 8px; text-align: right; font-size: 13px; vertical-align: top; }
  th { background: #f5f5f5; }
  .scores { display: flex; gap: .8rem; flex-wrap: wrap; }
  .score { border: 1px solid #ddd; border-radius: 8px; padding: .8rem 1rem; min-width: 110px; text-align: center; }
  .score b { font-size: 1.7rem; display: block; }
  .section { margin-top: 1.2rem; padding: .8rem 1rem; border: 1px solid #e5e5e5; border-radius: 8px; }
  .section h3 { margin: 0 0 .3rem; font-size: 1rem; }
  .muted { color: #666; font-size: 12px; }
  ul { margin: .4rem 0; padding-right: 1.2rem; }
  code { font-family: Consolas, monospace; font-size: 12px; direction: ltr; display: inline-block; }
`;

export function exportHtml(result: AnalysisResult): string {
  if (!result.insight) return legacyHtml(result);
  const report = buildReport(result);

  const scores = `
    <div class="score"><b>${formatScore(result.scores.overall)}</b>امتیاز کلی</div>
    <div class="score"><b>${formatScore(result.scores.technicalSeo)}</b>سئوی فنی</div>
    <div class="score"><b>${formatScore(result.scores.contentQuality)}</b>کیفیت محتوا</div>
    <div class="score"><b>${formatScore(result.scores.geoReadiness)}</b>آمادگی GEO</div>
    <div class="score"><b>${formatScore(result.scores.metadata)}</b>متادیتا</div>`;

  const sections = report.sections.map((s) => `
    <div class="section">
      <h3>${escapeHtml(s.title)}</h3>
      <p class="muted">${escapeHtml(s.summary)}</p>
      <ul>${s.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
    </div>`).join('');

  const issueRows = result.issues.map((i) => `
    <tr>
      <td>${escapeHtml(i.title)}</td>
      <td>${SEVERITY_FA[i.severity]}</td>
      <td>${CONFIDENCE_FA[i.confidence]}</td>
      <td>${FINDING_FA[i.findingType]}</td>
      <td>${escapeHtml(i.recommendation)}</td>
      <td>${i.evidence.map((e) => `<code>${escapeHtml(e)}</code>`).join('<br>')}</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<title>گزارش WebLens — ${escapeHtml(result.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>گزارش تحلیل WebLens — SEO و GEO</h1>
<p>صفحه: ${escapeHtml(result.url)}<br>زمان تحلیل: ${formatDateFa(result.analyzedAt)}<br>موتور تحلیل: ${escapeHtml(result.engineVersion ?? '—')}</p>
<div class="scores">${scores}</div>
${sections}
<h2>یافته‌ها با شواهد</h2>
<table>
<thead><tr><th>یافته</th><th>Severity</th><th>اطمینان</th><th>نوع</th><th>پیشنهاد</th><th>شواهد</th></tr></thead>
<tbody>${issueRows || '<tr><td colspan="6">یافتهٔ قابل اقدامی ثبت نشده است.</td></tr>'}</tbody>
</table>
<h2>محدودیت‌ها</h2>
<ul>${result.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
<p class="muted" style="margin-top:2rem">این گزارش توسط WebLens تولید شده است. امتیازها معیار رسمی موتورهای جست‌وجو یا سیستم‌های AI نیستند و هیچ تضمین رتبه یا Citation ارائه نمی‌شود.</p>
${evidenceSections(result)}</body>
</html>`;
}

/** چاپ گزارش در یک iframe جدا، بدون چاپ خود پنل افزونه. */
export function printHtml(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  };
}

function legacyHtml(result: AnalysisResult): string {
  const rows = result.checks.map((c) => `
    <tr>
      <td>${escapeHtml(c.title)}</td>
      <td>${c.status === 'pass' ? 'موفق' : c.status === 'fail' ? 'مشکل' : c.status === 'warning' ? 'هشدار' : 'قابل ارزیابی نیست'}</td>
      <td>${escapeHtml(c.description)}</td>
      <td>${escapeHtml(c.recommendation)}</td>
    </tr>`).join('');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش WebLens</title><style>${STYLE}</style></head>
<body>
<h1>گزارش تحلیل WebLens</h1>
<p>صفحه: ${escapeHtml(result.url)}<br>زمان تحلیل: ${formatDateFa(result.analyzedAt)}</p>
<div class="scores"><div class="score"><b>${formatScore(result.scores.overall)}</b>امتیاز کلی</div></div>
<table><thead><tr><th>بررسی</th><th>وضعیت</th><th>توضیح</th><th>پیشنهاد</th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted">امتیازها معیار رسمی موتورهای جست‌وجو نیستند.</p>
${evidenceSections(result)}</body></html>`;
}

export function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const SEVERITY_FA = { critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'پایین', info: 'اطلاع‌رسانی' } as const;
const CONFIDENCE_FA = { high: 'بالا', medium: 'متوسط', low: 'کم' } as const;
const FINDING_FA = { verified: 'اثبات‌شده', risk: 'ریسک', opportunity: 'فرصت', heuristic: 'استنباطی', informational: 'اطلاعاتی' } as const;

function evidenceSections(result: AnalysisResult): string {
  const performance = result.performanceReports?.map((report) => `<section>
    <h3>${escapeHtml(report.strategy)} · ${escapeHtml(report.receivedAt)}</h3>
    <p>${report.provider === 'crux' ? 'CrUX API' : 'PageSpeed Insights'} · ${escapeHtml(report.requestedUrl)}</p>
    <p>URL آزمایشگاهی · ${escapeHtml(report.labUrl ?? '—')} · URL میدانی · ${escapeHtml(report.fieldUrl ?? '—')}</p>
    ${report.fieldPeriod ? `<p>${escapeHtml(report.fieldPeriod.first)} تا ${escapeHtml(report.fieldPeriod.last)}</p>` : ''}
    <ul>${report.samples.map((sample) => `<li>${escapeHtml(sample.method)} · ${escapeHtml(sample.name)}
      · ${sample.value} ${escapeHtml(sample.unit)}</li>`).join('')}</ul></section>`).join('');
  const semantic = result.semanticReport;
  const search = result.searchVisibility?.map((report) => `<section>
    <h3>${escapeHtml(report.provider)} · ${escapeHtml(report.dimension)} · ${escapeHtml(report.receivedAt)}</h3>
    <p>${escapeHtml(report.property)} · ${escapeHtml(report.page)} · ${report.period ? `${escapeHtml(report.period.start)} تا ${escapeHtml(report.period.end)}` : 'بازه ارائه‌دهنده'}</p>
    ${report.inspection ? `<p>URL Inspection · ${escapeHtml(report.inspection.verdict ?? '—')} · ${escapeHtml(report.inspection.coverage ?? '—')} · ${escapeHtml(report.inspection.googleCanonical ?? '—')}</p>` : ''}
    ${report.inspectionError ? `<p>دادهٔ URL Inspection در دسترس نیست · ${report.inspectionError.status ?? '—'}</p>` : ''}
    ${report.rows.length === 0 ? '<p>ارائه‌دهنده ردیفی برنگرداند.</p>' : ''}
    <ul>${report.rows.map((row) => `<li>${escapeHtml(row.key)} · ${escapeHtml(row.date ?? '—')} · ${row.clicks} کلیک · ${row.impressions} نمایش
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
  const evidenceRows = preview?.observations.map((item) => `
    <tr><td>${escapeHtml(item.id)}<br>${escapeHtml(item.name)}</td>
    <td>${escapeHtml(item.status)} · ${escapeHtml(item.severity)}<br>اطمینان · ${escapeHtml(item.confidence ?? '—')}</td>
    <td>${escapeHtml(item.evidence)}<br>${escapeHtml(String(item.observed ?? '—'))}<br>${escapeHtml(item.location ?? '—')}</td>
    <td>${escapeHtml(item.method)}<br>${escapeHtml(item.expected)}<br>${escapeHtml(item.fix ?? '—')}</td>
    <td>${escapeHtml(item.source)}<br>${escapeHtml(item.dataSource)}<br>${escapeHtml(item.measuredAt ?? '—')}</td></tr>
  `).join('');
  return `${preview ? `<h2>گزارش شواهد V2 آزمایشی</h2>
<p>نسخه معیار ${escapeHtml(preview.criteriaVersion)}</p>
<table><thead><tr><th>معیار</th><th>وضعیت</th><th>شواهد</th><th>روش و اصلاح</th><th>مرجع و مشاهده</th></tr></thead>
<tbody>${evidenceRows}</tbody></table>` : ''}
${performance ? `<h2>اندازه‌گیری عملکرد</h2>${performance}` : ''}
${semantic ? `<h2>تحلیل معنایی با مدل</h2><p>${escapeHtml(semantic.model)} · ${escapeHtml(semantic.rubricVersion)}</p>
<ul>${semantic.findings.map((item) => `<li>${escapeHtml(item.criterion)} · ${escapeHtml(item.explanation)}
<blockquote>${escapeHtml(item.quote)}</blockquote><p>${escapeHtml(semantic.root)} · ${item.offset} · ${escapeHtml(item.confidence)}</p>
<p>${escapeHtml(item.recommendation)}</p></li>`).join('')}</ul>
<p>داده در دسترس نیست · ${semantic.unavailable.map(escapeHtml).join('، ') || '—'}</p>` : ''}
${search ? `<h2>عملکرد مشاهده‌شده در جست‌وجو</h2>${search}` : ''}
${citations ? `<h2>آزمایش ثبت‌شده استناد AI</h2><p>برند · ${escapeHtml(citations.brand)}</p>
<p>منشأ · ${escapeHtml(citations.source)} · اجراهای ناموفق ${citations.failures?.length ?? 0}</p>
<ul>${citations.runs.map((item) => `<li>${escapeHtml(item.query)} · ${escapeHtml(item.platform)} / ${escapeHtml(item.model)}
· ${escapeHtml(item.date)} · ${escapeHtml(item.language)} / ${escapeHtml(item.region)}
<blockquote>${escapeHtml(item.answer)}</blockquote>
<p>${item.citations.map(escapeHtml).join('، ')}</p></li>`).join('')}</ul>` : ''}
${crawl ? `<h2>خزش سایت</h2><p>${escapeHtml(crawl.stop)} · ${escapeHtml(crawl.measuredAt)} · ${crawl.pending} مقصد در صف</p>
<ul>${crawl.pages.map((page) => `<li>${escapeHtml(page.url)} · ${escapeHtml(page.state)} · ${page.chain.map((step) =>
    `${step.status} ${escapeHtml(step.url)}`).join(' ← ')}</li>`).join('')}</ul>
<p>گروه‌های متن یکسان · ${crawl.duplicates.length}</p>` : ''}
${schema ? `<h2>بررسی واژگان Schema.org</h2><p>${escapeHtml(schema.version)} · ${schema.checkedTerms} واژه · ${schema.skippedBranches} خارج از پوشش</p>
<ul>${schema.findings.map((item) => `<li>${escapeHtml(item.kind)} · ${escapeHtml(item.term)} · بلوک ${item.block} · ${escapeHtml(item.path)}
 · ${escapeHtml(item.explanation ?? '')} · ${escapeHtml(item.evidence ?? '')}</li>`).join('')}</ul>` : ''}
${linkHealth ? `<h2>سلامت لینک‌ها</h2><p>${escapeHtml(linkHealth.checkedAt)} · ${linkHealth.internal} داخلی · ${linkHealth.external} خارجی · ${linkHealth.requested} انتخاب‌شده
 · ${linkHealth.internal + linkHealth.external - linkHealth.requested} انتخاب‌نشده</p>
<ul>${linkHealth.checks.map((item) => `<li>${escapeHtml(item.url)} · ${escapeHtml(describeLink(item))} · ${item.result?.chain.map(({ status, url }) =>
  `${status} ${escapeHtml(url)}`).join(' ← ') ?? '—'}</li>`).join('')}</ul>` : ''}
${scoreRows ? `<h2>امتیاز سفارشی آمادگی V2</h2><ul>${scoreRows}</ul>
<ul>${Object.entries(profile?.weights ?? {}).map(([id, item]) => `<li>${escapeHtml(id)} · ${item.value} · ${escapeHtml(item.basis)}</li>`).join('')}</ul>` : ''}
`;
}
