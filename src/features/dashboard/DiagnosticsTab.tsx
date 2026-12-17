import { useEffect, useRef, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { diagnosticDefault, diagnosticServices, runDiagnostic, type DiagnosticResult, type DiagnosticService } from '@/services/visibility/diagnostics';
import { ensureServiceAccess } from '@/services/permissions';
import type { ServiceOrigin } from '@/constants/permissions';

const serviceOrigins: Record<DiagnosticService, ServiceOrigin> = {
  google: 'searchConsole', 'google-inspection': 'searchConsole', bing: 'bing',
  crux: 'crux', openai: 'openai', openrouter: 'openrouter',
};

const labels: Record<DiagnosticService, string> = {
  google: 'Google Search Console', 'google-inspection': 'Google URL Inspection', bing: 'Bing Webmaster',
  crux: 'CrUX', openai: 'OpenAI Web Search', openrouter: 'OpenRouter',
};
const messages: Record<DiagnosticResult['outcome'], string> = {
  ok: 'پاسخ معتبر دریافت شد.', empty: 'اتصال موفق بود و داده‌ای برای انتخاب فعلی برنگشت.',
  unauthorized: 'احراز هویت رد شد.', forbidden: 'سرویس دسترسی را رد کرد.', quota: 'سهمیه یا نرخ درخواست محدود شد.',
  unavailable: 'پاسخ قابل استفاده دریافت نشد. ورودی، اتصال یا مجوز را بررسی کنید.', 'not-configured': 'اعتبارنامه وارد نشده است.',
};

function ServiceDiagnostic({ service, page }: { service: DiagnosticService; page: string }) {
  const [result, setResult] = useState(diagnosticDefault);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const key = useRef<HTMLInputElement>(null);
  const hasPage = !['openai', 'openrouter'].includes(service);
  const hasProperty = ['google', 'google-inspection', 'bing'].includes(service);
  const storageKey = `weblens.diagnostics.success.${service}`;
  useEffect(() => {
    let mounted = true;
    void browser.storage.local.get(storageKey).then((values) => {
      const value: unknown = values[storageKey];
      if (mounted && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) {
        setResult((current) => current.lastSuccessfulAt ? current : { ...current, lastSuccessfulAt: value });
      }
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [storageKey]);

  async function test(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current) return;
    working.current = true;
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const access = await ensureServiceAccess(serviceOrigins[service]);
      if (!access.ok) {
        setResult((current) => ({ ...current, outcome: 'unavailable' }));
        return;
      }
      const cached = (await browser.storage.local.get(storageKey).catch(() => ({})) as Record<string, unknown>)[storageKey];
      const lastSuccessfulAt = typeof cached === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(cached) ? cached : result.lastSuccessfulAt;
      const tested = await runDiagnostic(service, {
        credential: key.current?.value.trim() ?? '', page: String(data.get('page') ?? '').trim(),
        property: String(data.get('property') ?? '').trim(), model: String(data.get('model') ?? '').trim(),
        region: String(data.get('region') ?? 'US').trim().toUpperCase(),
      }, { ...result, lastSuccessfulAt });
      setResult(tested);
      if (tested.lastSuccessfulAt && tested.response === 'PASS') {
        await browser.storage.local.set({ [storageKey]: tested.lastSuccessfulAt }).catch(() => undefined);
      }
    } finally {
      if (key.current) key.current.value = '';
      working.current = false;
      setBusy(false);
    }
  }

  return <Card>
    <h3 className="font-bold">{labels[service]}</h3>
    <form onSubmit={(event) => void test(event)} className="my-2 flex flex-wrap gap-2 text-xs">
      <input ref={key} type="password" autoComplete="off" aria-label={`اعتبارنامهٔ ${labels[service]}`} placeholder="اعتبارنامهٔ همین آزمون" className="rounded border p-1" />
      {hasPage && <input name="page" type="url" required defaultValue={page} aria-label="URL صفحه" placeholder="URL صفحه" className="rounded border p-1" />}
      {hasProperty && <input name="property" required aria-label="دارایی ثبت‌شده" placeholder="دارایی ثبت‌شده" className="rounded border p-1" />}
      {!hasPage && <input name="model" required aria-label="شناسه مدل" placeholder="شناسه مدل" className="rounded border p-1" />}
      {service === 'openai' && <input name="region" defaultValue="US" pattern="[A-Za-z]{2}" aria-label="کشور" className="w-12 rounded border p-1" />}
      <Button disabled={busy} type="submit">{busy ? 'در حال آزمون' : 'آزمون اتصال'}</Button>
    </form>
    <dl className="grid grid-cols-2 gap-1 text-xs">
      <dt>اعتبارنامه</dt><dd>{result.credential}</dd>
      <dt>احراز هویت</dt><dd>{result.authentication}</dd>
      <dt>مجوز عملیات</dt><dd>{result.permission}</dd>
      <dt>پاسخ API</dt><dd>{result.response}{result.http ? ` · HTTP ${result.http}` : ''}</dd>
      <dt>آخرین موفقیت</dt><dd>{result.lastSuccessfulAt ?? '—'}</dd>
    </dl>
    <p role="status" className="mt-2 text-xs">{messages[result.outcome]}</p>
  </Card>;
}

export function DiagnosticsTab({ page }: { page: string }) {
  return <div className="space-y-3">
    <h2 className="font-bold">Diagnostics اتصال‌ها</h2>
    <p className="text-xs">آزمون‌ها به درخواست شما به API واقعی ارسال می‌شوند. اجرای آزمون مدل ممکن است هزینه داشته باشد. فقط زمان موفقیت ذخیره می‌شود.</p>
    {diagnosticServices.map((service) => <ServiceDiagnostic key={service} service={service} page={page} />)}
  </div>;
}
