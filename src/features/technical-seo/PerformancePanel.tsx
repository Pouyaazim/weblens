import { useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { fieldVitalBand, requestCrux, requestPageSpeed, type PerformanceDevice, type PerformanceReport } from '@/services/performance/pagespeed';
import { formatDateFa } from '@/utils/format';
import { ensureServiceAccess } from '@/services/permissions';

export function PerformancePanel({ url, reports, onResult }: {
  url: string;
  reports: readonly PerformanceReport[];
  onResult: (report: PerformanceReport) => Promise<void>;
}) {
  const [strategy, setStrategy] = useState<PerformanceDevice>('mobile');
  const keyInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function measure(crux = false) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      const access = await ensureServiceAccess(crux ? 'crux' : 'pagespeed');
      if (!access.ok) {
        setError(access.error);
        return;
      }
      const key = keyInput.current?.value.trim() ?? '';
      await onResult(crux ? await requestCrux(url, strategy, key) : await requestPageSpeed(url, strategy, key));
    } catch (cause) {
      setError(cause instanceof Error && /^(PageSpeed|CrUX)/.test(cause.message) ? cause.message : 'دریافت یا ذخیرهٔ نتیجه ممکن نشد.');
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <h3 className="font-bold">اندازه‌گیری PageSpeed Insights</h3>
      <p className="my-2 text-xs">با اجرای آزمون، URL صفحه برای Google ارسال می‌شود. کلید اختیاری فقط در همین فرم استفاده می‌شود.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">دستگاه
          <select className="mx-2 rounded border p-1" value={strategy} disabled={pending}
            onChange={(event) => setStrategy(event.target.value === 'desktop' ? 'desktop' : 'mobile')}>
            <option value="mobile">موبایل</option><option value="desktop">دسکتاپ</option>
          </select>
        </label>
        <input ref={keyInput} type="password" autoComplete="off" aria-label="کلید اختیاری PageSpeed"
          placeholder="کلید اختیاری API" className="min-w-0 rounded border p-1 text-xs" />
        <Button variant="secondary" disabled={pending} onClick={() => void measure()}>
          {pending ? 'در حال اندازه‌گیری' : 'اجرای آزمون'}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => void measure(true)}>دریافت مستقیم CrUX با کلید</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      {reports.map((report) => (
        <section key={`${report.provider ?? 'pagespeed'}-${report.strategy}`} className="mt-4 border-t pt-2">
          <h4 className="text-sm font-semibold">{report.provider === 'crux' ? 'CrUX مستقیم' : 'PageSpeed'} · {report.strategy === 'mobile' ? 'موبایل' : 'دسکتاپ'} · {formatDateFa(report.receivedAt)}</h4>
          {report.fieldPeriod && <p className="text-xs">بازه داده میدانی · {report.fieldPeriod.first} تا {report.fieldPeriod.last}</p>}
          {(['lab', 'field'] as const).filter((method) => report.provider !== 'crux' || method === 'field').map((method) => {
            const samples = report.samples.filter((sample) => sample.method === method);
            return (
              <div key={method} className="mt-2 text-sm">
                <p>{method === 'lab' ? 'آزمایشگاهی · Lighthouse' : 'میدانی · CrUX سطح صفحه (صدک ۷۵)'}</p>
                {samples.length ? <ul>{samples.map((sample) => {
                  const band = fieldVitalBand(sample);
                  return <li key={sample.name}><bdi>{sample.name} {sample.value} {sample.unit === 'ms' ? 'ms' : ''}</bdi>
                    {band && ` · ${band === 'good' ? 'خوب' : band === 'poor' ? 'ضعیف' : 'نیازمند بهبود'}`}</li>;
                })}</ul>
                  : <p className="text-xs">دادهٔ معتبر برای این بخش دریافت نشد.</p>}
                {method === 'lab' && report.labUrl && report.labUrl !== report.requestedUrl && <p className="break-all text-xs">URL نهایی آزمون · {report.labUrl}</p>}
              </div>
            );
          })}
        </section>
      ))}
      <a className="text-xs underline" href="https://developers.google.com/speed/docs/insights/v5/about" target="_blank" rel="noreferrer">روش اندازه‌گیری Google</a>
    </Card>
  );
}
