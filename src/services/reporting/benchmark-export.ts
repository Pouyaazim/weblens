import { summarizeBenchmark, type BenchmarkCase } from '@/services/storage/human-benchmark';
import { formatDateFa } from '@/utils/format';
import { escapeHtml, reportDocument, section } from './document';

const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toLocaleString('fa', { maximumFractionDigits: 1 })}٪`);

/** گزارش HTML/PDF برای پرونده‌های داوری انسانی Benchmark. */
export function exportBenchmarkHtml(cases: BenchmarkCase[]): string {
  const metrics = summarizeBenchmark(cases);
  const metricRows = metrics.map((metric) => `<tr>
    <td><code>${escapeHtml(metric.version)}</code></td>
    <td>${percent(metric.precision)}</td><td>${percent(metric.recall)}</td><td>${percent(metric.f1)}</td>
    <td>${percent(metric.falsePositiveRate)}</td><td>${percent(metric.agreement)}</td>
    <td>${metric.paired.toLocaleString('fa')}</td><td>${metric.uncertain.toLocaleString('fa')}</td></tr>`).join('');
  const caseRows = cases.map((item) => `<tr>
    <td><code>${escapeHtml(item.report.url)}</code></td>
    <td>${escapeHtml(item.report.title || '—')}</td>
    <td>${escapeHtml(item.reviewers.join('، '))}</td>
    <td>${item.reviews.length.toLocaleString('fa')}</td>
    <td>${formatDateFa(item.capturedAt)}</td></tr>`).join('');

  return reportDocument({
    kicker: 'گزارش Benchmark داوری انسانی',
    title: `${cases.length.toLocaleString('fa')} پروندهٔ داوری`,
    meta: [`زمان خروجی: ${formatDateFa(new Date().toISOString())}`],
    body: [
      section('دقت نسخه‌های معیار', metricRows ? `<table><thead><tr><th>نسخه</th><th>Precision</th><th>Recall</th><th>F1</th><th>FPR</th><th>توافق داوران</th><th>جفت داوری</th><th>نامطمئن</th></tr></thead><tbody>${metricRows}</tbody></table>` : '<div class="card"><p>هنوز داوری کاملی ثبت نشده است.</p></div>'),
      section('پرونده‌ها', caseRows ? `<table><thead><tr><th>صفحه</th><th>عنوان</th><th>داوران</th><th>رأی‌ها</th><th>زمان ثبت</th></tr></thead><tbody>${caseRows}</tbody></table>` : ''),
    ].join('\n'),
  });
}
