import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { auditAxes, analyzeSite, type AuditAxis, type AuditFinding, type AuditScore, type SiteAudit } from '@/engines/v2/site-audit';
import { requestSiteCrawl } from '@/services/extraction/site-crawl';
import { listSiteAudits, saveSiteAudit, type StoredSiteAudit } from '@/services/storage/site-audits';
import { compareSiteAudits } from '@/services/reporting/compare-site-audits';
import { downloadFile, printHtml } from '@/services/reporting/export';
import { exportSiteAuditHtml } from '@/services/reporting/site-audit-export';

const names: Record<AuditAxis, string> = {
  technical: 'سئوی فنی', content: 'سئوی محتوا', geo: 'آمادگی GEO',
};
const statuses: Record<AuditFinding['status'], string> = {
  pass: 'قبول', warning: 'هشدار', fail: 'ناموفق', missing: 'داده ناموجود',
  'not-applicable': 'خارج از موضوع', 'not-tested': 'آزموده نشده',
};
const severities: Record<AuditFinding['severity'], string> = {
  critical: 'بحرانی', high: 'زیاد', medium: 'متوسط', low: 'کم', info: 'اطلاعات',
};
const severityOrder = Object.keys(severities);
const stopLabels = {
  complete: 'صف بررسی‌شده تمام شد', 'robots-unavailable': 'قواعد robots.txt در دسترس نبود',
  'time-budget': 'سقف زمان', 'scope-budget': 'سقف صفحه، عمق یا نمونه',
};
const fmt = (value: number | null) => value === null ? '—' : value.toLocaleString('fa', { maximumFractionDigits: 1 });
const pct = (value: number | null) => value === null ? '—' : `${fmt(value * 100)}٪`;

function ScoreDetails({ axis, score, findings }: { axis: AuditAxis; score: AuditScore; findings: AuditFinding[] }) {
  return <section className="lens-score space-y-2">
    <h4 className="font-semibold">{names[axis]} · {fmt(score.value)} از ۱۰۰ · پوشش {pct(score.coverage)}</h4>
    {score.value !== null && <meter className="lens-meter" min={0} max={100} value={score.value} aria-label={names[axis]} />}
    <p className="text-xs">مبنای اطمینان · {score.confidence === 'direct' ? 'مشاهدهٔ مستقیم' : score.confidence === 'heuristic' ? 'دارای معیار اکتشافی' : 'ناموجود'}</p>
    <p className="text-xs">وزن مشاهده‌شده {score.measured} از {score.eligible} · وزن کسب‌شده {fmt(score.earned)} · نمرهٔ خام {fmt(score.raw)}
      {score.cap !== null && <> · سقف مشکل بحرانی {fmt(score.cap)}</>}
      {score.value === null && ' · داده یا پیش‌شرط کافی برای نمره وجود ندارد.'}
    </p>
    {[...findings].sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity))
      .map((finding) => <details key={finding.id} className="lens-finding" data-severity={finding.severity}>
      <summary className="cursor-pointer">{finding.title} · {statuses[finding.status]} · شدت {severities[finding.severity]} · وزن {finding.weight}</summary>
      <p className="mt-2 break-all" dir="ltr">{finding.url}</p>
      <p className="my-1">{finding.evidence}</p>
      <p>{finding.explanation}</p>
      <p className="my-1"><strong>اقدام پیشنهادی</strong> · {finding.recommendation}</p>
      <p>{finding.weightBasis} · {finding.basis} · <a href={finding.reference} target="_blank" rel="noreferrer" className="underline">مرجع طراحی معیار</a></p>
    </details>)}
  </section>;
}

function Highlights({ audit, select }: { audit: SiteAudit; select: (url: string) => void }) {
  return <div className="space-y-2 text-xs">
    {auditAxes.map((axis) => {
      const ordered = audit.pages.filter((page) => page.scores[axis].value !== null)
        .sort((a, b) => (b.scores[axis].value ?? 0) - (a.scores[axis].value ?? 0));
      if (!ordered.length) return null;
      const extremes = ordered.length === 1 ? [['تنها صفحهٔ امتیازدار', ordered[0]]] as const
        : [['بالاترین', ordered[0]], ['پایین‌ترین', ordered.at(-1)]] as const;
      return <p key={axis} className="break-all">{names[axis]} · {extremes.map(([label, page]) => page &&
        <button type="button" key={label} className="ms-2 underline" onClick={() => select(page.url)}>
          {label} {fmt(page.scores[axis].value)} · پوشش {pct(page.scores[axis].coverage)} · <bdi>{page.url}</bdi>
        </button>)}</p>;
    })}
  </div>;
}

export function SiteAuditTab({ initialUrl, autoSave }: { initialUrl: string; autoSave: boolean }) {
  const credential = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const [history, setHistory] = useState<StoredSiteAudit[]>([]);
  const [active, setActive] = useState<StoredSiteAudit | null>(null);
  const [baselineId, setBaselineId] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let mounted = true;
    void listSiteAudits().then((items) => { if (mounted) setHistory(items); })
      .catch(() => { if (mounted) setError('خواندن تاریخچهٔ Audit سایت ممکن نشد.'); });
    return () => { mounted = false; };
  }, []);

  function show(entry: StoredSiteAudit) {
    setActive(entry); setBaselineId(''); setPageUrl(entry.audit.pages[0]?.url ?? '');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = new FormData(event.currentTarget);
    running.current = true;
    setPending(true);
    setError('');
    try {
      const url = new URL(String(form.get('site')).trim());
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
        throw new Error('نشانی HTTP یا HTTPS عمومی بدون نام کاربری و رمز لازم است.');
      }
      const maxPages = Number(form.get('pages'));
      const maxDepth = Number(form.get('depth'));
      const crawl = await requestSiteCrawl(url.href, credential.current?.value.trim() ?? '', maxPages, maxDepth, true);
      const audit = analyzeSite(url.href, crawl);
      show({ id: 'active-unsaved', audit });
      if (autoSave) {
        const entry = await saveSiteAudit(audit);
        show(entry);
        setHistory((old) => [entry, ...old]);
      }
    } catch (cause) {
      setError(cause instanceof Error && /^(نشانی|کاوشگر محلی|سقف صفحه|توکن نشست)/.test(cause.message)
        ? cause.message : 'کاوش یا ذخیرهٔ گزارش انجام نشد. کاوشگر محلی و مسیر دسترسی را بررسی کنید.');
    } finally {
      if (credential.current) credential.current.value = '';
      setPending(false);
      running.current = false;
    }
  }

  const audit = active?.audit;
  const page = audit?.pages.find(({ url }) => url === pageUrl);
  const previous = history.find(({ id }) => id === baselineId);
  const comparison = audit && previous ? compareSiteAudits(previous.audit, audit) : null;
  const pageDelta = comparison?.pages.find(({ url }) => url === pageUrl);

  return <div className="lens-audit space-y-4">
    <Card>
      <h2 className="font-bold">Audit سئو و GEO سایت</h2>
      <p className="my-2 text-xs">خزش HTML عمومی در همان مبدأ اجرا می‌شود. کاوشگر محلی را با <code dir="ltr">npm run seo:probe</code> راه‌اندازی کنید. توکن نشست، کلید API نیست.</p>
      <form className="lens-audit-form" onSubmit={(event) => void submit(event)}>
        <label className="w-full">URL شروع
          <input name="site" type="url" defaultValue={initialUrl} required dir="ltr" aria-label="URL سایت برای Audit" className="block w-full rounded border p-1" />
        </label>
        <label>حداکثر صفحات <input name="pages" type="number" min={1} max={30} defaultValue={10} required className="w-16 rounded border p-1" /></label>
        <label>عمق <input name="depth" type="number" min={0} max={4} defaultValue={2} required className="w-16 rounded border p-1" /></label>
        <input ref={credential} type="password" autoComplete="off" aria-label="توکن محلی Audit" placeholder="توکن نشست" className="min-w-0 rounded border p-1" />
        <Button disabled={pending} type="submit">{pending ? 'در حال Audit' : 'شروع Audit سایت'}</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      <p className="mt-2 text-xs">پردازش اصلی به مدل زبانی یا کلید سرویس خارجی نیاز ندارد. JavaScript صفحه اجرا و کل دامنه پیمایش نمی‌شود.</p>
    </Card>
    {history.length > 0 && <Card>
      <label className="text-sm">تاریخچهٔ Audit
        <select aria-label="تاریخچهٔ Audit" value={active?.id ?? ''} className="mx-2 max-w-full rounded border"
          onChange={(event) => { const entry = history.find(({ id }) => id === event.target.value); if (entry) show(entry); }}>
          <option value="" disabled>انتخاب Audit</option>
          {history.map((entry) => <option key={entry.id} value={entry.id}>{entry.audit.analyzedAt} · {entry.audit.seed}</option>)}
        </select>
      </label>
      {audit && <label className="block text-sm">مقایسه با Audit پیشین همان URL
        <select aria-label="Audit مبنا" value={baselineId} className="mx-2 max-w-full rounded border"
          onChange={(event) => setBaselineId(event.target.value)}>
          <option value="">انتخاب مبنا</option>
          {history.filter(({ audit: item }) => item.seed === audit.seed && item.analyzedAt < audit.analyzedAt)
            .map(({ id, audit: item }) => <option key={id} value={id}>{item.analyzedAt}</option>)}
        </select>
      </label>}
      {comparison?.warnings.map((warning) => <p key={warning} className="my-1 text-xs text-warn">{warning}</p>)}
      {comparison?.overallDelta != null && <p className="text-xs">تغییر امتیاز کل · {fmt(comparison.overallDelta)}</p>}
    </Card>}
    {audit && <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">نمای کل سایت · {fmt(audit.overall.value)} از ۱۰۰</h3>
          <div className="flex flex-wrap gap-1.5">
            <Button onClick={() => void printHtml(exportSiteAuditHtml(audit), 'weblens-site-audit.pdf')}>PDF</Button>
            <Button variant="secondary" onClick={() => downloadFile('weblens-site-audit.html', exportSiteAuditHtml(audit), 'text/html;charset=utf-8')}>HTML</Button>
            <Button variant="secondary" onClick={() => downloadFile('weblens-site-audit.json', JSON.stringify(audit, null, 2), 'application/json')}>JSON</Button>
          </div>
        </div>
        <p dir="ltr" className="break-all text-xs">{audit.seed} · {audit.analyzedAt} · {audit.rubric}</p>
        <p className="my-2 text-xs">{audit.pages.length} URL بررسی‌شده · {stopLabels[audit.scope.stop]} · {audit.scope.pending} در صف ثبت‌شده
          {audit.overall.cap !== null && <> · سقف مشکل بحرانی {fmt(audit.overall.cap)}</>}
        </p>
        <div className="lens-score-grid">{auditAxes.map((axis) => <div key={axis} className="lens-score-summary">
          <h4>{names[axis]}</h4><strong>{fmt(audit.averages[axis].value)}</strong><p>{audit.averages[axis].scoredPages} صفحهٔ امتیازدار
          {' · '}پوشش صفحهٔ واجد ارزیابی {pct(audit.averages[axis].coverage)} · وزن کل {audit.overall.weights[axis]}٪
        </p></div>)}</div>
        <p className="my-2 text-xs">وزن صفحهٔ شروع ۳، صفحه با حداقل دو مبدأ لینک داخلی مشاهده‌شده ۲ و سایر صفحات ۱ است. امتیازها آزمایشی‌اند. GEO شاخص داخلی آمادگی است و استناد یا رتبهٔ واقعی را پیش‌بینی نمی‌کند.</p>
        <p className="my-2 text-xs">مشکلات · {Object.entries(audit.severity).filter(([severity]) => severity !== 'info')
          .map(([severity, count]) => `${severities[severity as AuditFinding['severity']]} ${count}`).join(' · ')}</p>
        <Highlights audit={audit} select={setPageUrl} />
        {audit.common.length > 0 && <details className="mt-2 text-xs"><summary>مشکلات مشترک صفحات</summary>
          {audit.common.map(({ id, title, urls }) => <p key={id} className="my-1 break-all">{title} · {urls.length} URL · <bdi>{urls.join(' · ')}</bdi></p>)}
        </details>}
      </Card>
      {page && <Card>
        <label className="block text-sm font-semibold">گزارش صفحه
          <select aria-label="صفحهٔ Audit" value={pageUrl} onChange={(event) => setPageUrl(event.target.value)}
            className="my-2 block w-full rounded border" dir="ltr">
            {audit.pages.map(({ url }) => <option key={url} value={url}>{url}</option>)}
          </select>
        </label>
        <p className="mb-3 text-xs">وزن اهمیت {page.priority} · {page.inbound} مبدأ لینک مشاهده‌شده
          {page.finalUrl && page.finalUrl !== page.url && <> · مقصد نهایی <bdi>{page.finalUrl}</bdi></>}
        </p>
        {pageDelta && <div className="mb-3 space-y-1 text-xs">
          {pageDelta.coverageChanged && <p>پوشش این صفحه تغییر کرده است.</p>}
          {auditAxes.map((axis) => pageDelta.deltas[axis] != null && <p key={axis}>تغییر {names[axis]} · {fmt(pageDelta.deltas[axis] ?? null)}</p>)}
          {pageDelta.newIssues.map(({ id, title }) => <p key={id}>مشکل جدید · {title}</p>)}
          {pageDelta.resolved.map(({ id, title }) => <p key={id}>رفع‌شده · {title}</p>)}
        </div>}
        {auditAxes.map((axis) => <ScoreDetails key={axis} axis={axis} score={page.scores[axis]}
          findings={page.findings.filter((finding) => finding.axis === axis)} />)}
      </Card>}
    </>}
  </div>;
}
