/**
 * سرویس گزارش و خروجی — JSON، HTML مستقل و چاپ.
 */
import type { AnalysisResult } from '@/types/analysis';
import { formatDateFa, formatScore } from '@/utils/format';
import { scoreEvidence } from '@/engines/v2/scoring';
import { describeLink } from '@/services/extraction/local-probe';

export function exportJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

/** تولید گزارش HTML مستقل و قابل اشتراک‌گذاری. */
export function exportHtml(result: AnalysisResult): string {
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
  const rows = result.checks.map((c) => `
    <tr>
      <td>${escapeHtml(c.title)}</td>
      <td>${c.status === 'pass' ? 'موفق' : c.status === 'fail' ? 'مشکل' : c.status === 'warning' ? 'هشدار' : 'قابل ارزیابی نیست'}</td>
      <td>${escapeHtml(c.description)}</td>
      <td>${escapeHtml(c.recommendation)}</td>
    </tr>`).join('');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<title>گزارش WebLens — ${escapeHtml(result.title)}</title>
<style>
  body { font-family: Tahoma, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; }
  table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
  th, td { border: 1px solid #ddd; padding: 8px; text-align: right; font-size: 14px; }
  th { background: #f5f5f5; }
  .scores { display: flex; gap: 1rem; flex-wrap: wrap; }
  .score { border: 1px solid #ddd; border-radius: 8px; padding: 1rem; min-width: 120px; text-align: center; }
  .score b { font-size: 2rem; display: block; }
</style>
</head>
<body>
<h1>گزارش تحلیل WebLens</h1>
<p>صفحه: ${escapeHtml(result.url)}<br>زمان تحلیل: ${formatDateFa(result.analyzedAt)}</p>
<h2>امتیازهای الگوریتم V1</h2>
<div class="scores">
  <div class="score"><b>${formatScore(result.scores.overall)}</b>امتیاز کلی</div>
  <div class="score"><b>${formatScore(result.scores.technicalSeo)}</b>سئوی فنی</div>
  <div class="score"><b>${formatScore(result.scores.contentQuality)}</b>کیفیت محتوا</div>
  <div class="score"><b>${formatScore(result.scores.geoReadiness)}</b>آمادگی GEO</div>
  <div class="score"><b>${formatScore(result.scores.metadata)}</b>متادیتا</div>
</div>
<table>
<thead><tr><th>بررسی</th><th>وضعیت</th><th>توضیح</th><th>پیشنهاد</th></tr></thead>
<tbody>${rows}</tbody>
</table>
${preview ? `<h2>گزارش شواهد V2 آزمایشی</h2>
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
<p style="margin-top:2rem;color:#666;font-size:12px">این گزارش توسط WebLens تولید شده است. امتیازها معیار رسمی موتورهای جست‌وجو نیستند.</p>
</body>
</html>`;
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
