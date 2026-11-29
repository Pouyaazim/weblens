/**
 * سرویس گزارش و خروجی — JSON، HTML مستقل و چاپ گزارش.
 * گزارش HTML از ساختار Report Builder ساخته می‌شود و شامل یافته‌ها، شواهد،
 * برنامهٔ اقدام و محدودیت‌هاست.
 */
import type { AnalysisResult } from '@/types/analysis';
import { formatDateFa, formatScore } from '@/utils/format';
import { buildReport } from './report-builder';

export function exportJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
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
</body>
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
</body></html>`;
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
