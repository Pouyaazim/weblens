import { useEffect, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { listReports } from '@/services/storage/reports';
import type { AnalysisResult } from '@/types/analysis';
import { downloadFile, printHtml } from '@/services/reporting/export';
import { exportBenchmarkHtml } from '@/services/reporting/benchmark-export';
import { benchmarkCsv, captureBenchmark, listBenchmark, pairedRows, recordReview, summarizeBenchmark,
  type BenchmarkCase, type Verdict } from '@/services/storage/human-benchmark';

export function BenchmarkTab({ current }: { current: AnalysisResult | null }) {
  const [cases, setCases] = useState<BenchmarkCase[]>([]);
  const [reports, setReports] = useState<AnalysisResult[]>([]);
  const [selected, setSelected] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [criterion, setCriterion] = useState('');
  const [error, setError] = useState('');
  const entry = cases.find((row) => row.id === selected);
  const rows = entry ? pairedRows(entry) : [];
  const row = rows.find(({ finding }) => finding.id === criterion);
  const prior = row?.reviews.find((review) => review?.reviewer === reviewer);
  const reviewComplete = row?.agreement != null;
  const percent = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)}٪`;

  useEffect(() => {
    void Promise.all([listBenchmark(), listReports()]).then(([saved, history]) => {
      setCases(saved);
      setReports(history.map(({ result }) => result).filter((report) => !!report.evidenceReport));
    }).catch(() => setError('خواندن پرونده‌های محلی انجام نشد.'));
  }, []);

  async function run(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault();
    setError('');
    try { await action(new FormData(event.currentTarget)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'عملیات انجام نشد.'); }
  }

  return <div className="space-y-4">
    <Card>
      <h3 className="font-bold">داوری انسانی Benchmark</h3>
      <p className="my-2 text-xs">هدف اولیه ۳۰ صفحه واقعی است. توافق دو داور و شواهد انسانی برای ارزیابی لازم‌اند. شناسه‌های داور محلی و خوداظهاری هستند.</p>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => void run(event, async (data) => {
        const url = new URL(String(data.get('url')));
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('آدرس HTTP یا HTTPS بدون اعتبارنامه لازم است.');
        await browser.tabs.create({ url: url.href });
      })}>
        <input name="url" type="url" required placeholder="URL صفحه" aria-label="URL صفحه برای Benchmark" className="rounded border p-1" />
        <Button type="submit" variant="secondary">باز کردن صفحه</Button>
      </form>
      <p className="my-2 text-xs">در تب مقصد، افزونه را باز کنید و «تحلیل صفحه» را بزنید. سپس گزارش را به این پرونده اضافه کنید.</p>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => void run(event, async (data) => {
        const id = String(data.get('report'));
        const report = id === 'current' ? current : reports.find((item) => item.id === id);
        if (!report) throw new Error('گزارش موجود نیست.');
        const captured = await captureBenchmark(report, String(data.get('first')), String(data.get('second')));
        setCases(await listBenchmark()); setSelected(captured.id); setReviewer(''); setCriterion('');
      })}>
        <select name="report" aria-label="گزارش مورد داوری" className="max-w-full rounded border p-1">
          {current?.evidenceReport && <option value="current">تحلیل جاری</option>}
          {reports.map((report) => <option value={report.id} key={report.id}>{report.title} · {report.analyzedAt}</option>)}
        </select>
        <input name="first" required maxLength={80} aria-label="شناسهٔ داور اول" placeholder="داور اول" className="rounded border p-1" />
        <input name="second" required maxLength={80} aria-label="شناسهٔ داور دوم" placeholder="داور دوم" className="rounded border p-1" />
        <Button type="submit" disabled={!current?.evidenceReport && !reports.length}>ثبت نسخهٔ گزارش</Button>
      </form>
    </Card>
    {error && <p className="text-sm text-bad" role="alert">{error}</p>}
    <Card>
      <div className="flex flex-wrap gap-2">
        <select className="max-w-full rounded border p-1" aria-label="پرونده Benchmark" value={selected}
          onChange={(event) => { setSelected(event.target.value); setReviewer(''); setCriterion(''); }}>
          <option value="">پرونده را انتخاب کنید</option>
          {cases.map((item) => <option value={item.id} key={item.id}>{item.report.url} · {item.capturedAt}</option>)}
        </select>
        <Button disabled={!cases.length} onClick={() => void printHtml(exportBenchmarkHtml(cases), 'weblens-benchmark.pdf')}>PDF</Button>
        <Button disabled={!cases.length} variant="secondary" onClick={() => downloadFile('weblens-benchmark.json', JSON.stringify({ cases, metrics: summarizeBenchmark(cases) }, null, 2), 'application/json')}>JSON</Button>
        <Button disabled={!cases.length} variant="secondary" onClick={() => downloadFile('weblens-benchmark.csv', benchmarkCsv(cases), 'text/csv;charset=utf-8')}>CSV</Button>
      </div>
      {entry && <div className="mt-3 space-y-2 text-sm">
        <p dir="ltr" className="break-all">{entry.report.evidenceReport?.criteriaVersion} · SHA-256 {entry.id}</p>
        <select aria-label="داور فعال" value={reviewer} onChange={(event) => setReviewer(event.target.value)} className="rounded border p-1">
          <option value="">انتخاب داور</option>{entry.reviewers.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="معیار مورد داوری" value={criterion} onChange={(event) => setCriterion(event.target.value)} className="max-w-full rounded border p-1">
          <option value="">انتخاب معیار</option>{rows.map(({ finding }) => <option value={finding.id} key={finding.id}>{finding.name}</option>)}
        </select>
        {row && <>
          <p>{row.finding.expected}</p>
          <details><summary>نمونهٔ ثبت‌شده برای داوری</summary>
            <p dir="auto" className="whitespace-pre-wrap break-words">{entry.report.page.mainContent?.text ?? entry.report.page.visibleText}</p>
            <p>عنوان · {entry.report.page.title} · توضیح · {entry.report.page.metaDescription}</p>
            <p>محل بررسی · {row.finding.location ?? '—'}</p>
            <pre dir="auto" className="max-h-72 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify({
              heads: entry.report.page.headings, canonical: entry.report.page.canonical, meta: entry.report.page.metas,
              jsonLd: entry.report.page.jsonLd, farLinks: entry.report.linkHealth?.checks, navigation: entry.report.page.technicalSnapshot?.navigation,
            }, null, 2).slice(0, 60000)}</pre>
          </details>
          {reviewComplete && <>
            <p>{row.agreement ? 'توافق داوران' : 'اختلاف ثبت‌شده'} · {row.outcome} · {row.finding.status}</p>
            <p>{row.finding.evidence}</p>
            {row.reviews.map((review) => review && <p key={review.reviewer}>{review.reviewer} · {review.verdict} · {review.evidence} · {review.reason}</p>)}
          </>}
          {reviewer && <form key={`${entry.id}-${criterion}-${reviewer}-${prior?.revision ?? 0}`} className="space-y-2" onSubmit={(event) => void run(event, async (data) => {
            const updated = await recordReview(entry.id, { reviewer, criterion, verdict: String(data.get('verdict')) as Verdict,
              evidence: String(data.get('evidence')), reason: String(data.get('reason')) }, prior?.revision ?? 0);
            setCases((items) => items.map((item) => item.id === updated.id ? updated : item));
          })}>
            <select name="verdict" aria-label="رأی انسانی" defaultValue={prior?.verdict ?? 'uncertain'} className="rounded border p-1">
              <option value="issue">مشکل وجود دارد</option><option value="clear">مشکل وجود ندارد</option><option value="uncertain">شواهد ناکافی</option>
            </select>
            <textarea required name="evidence" aria-label="شاهد انسانی" defaultValue={prior?.evidence} maxLength={4000} className="block w-full rounded border p-1" />
            <textarea required name="reason" aria-label="دلیل رأی یا اصلاح" placeholder={prior ? 'دلیل بازبینی و رأی جدید' : 'دلیل رأی'} maxLength={2000} className="block w-full rounded border p-1" />
            <Button type="submit">{prior ? 'ثبت بازبینی با حفظ رأی قبلی' : 'ثبت رأی انسانی'}</Button>
          </form>}
        </>}
      </div>}
      {summarizeBenchmark(cases).map((metric) => <p key={metric.version} className="mt-2 text-xs" dir="ltr">
        {metric.version} · Precision {percent(metric.precision)} · Recall {percent(metric.recall)} · F1 {percent(metric.f1)}
        {' · '}FPR {percent(metric.falsePositiveRate)} · Agreement {percent(metric.agreement)} ({metric.paired}) · Uncertain {metric.uncertain}
      </p>)}
    </Card>
  </div>;
}
