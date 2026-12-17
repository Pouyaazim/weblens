import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { describeLink, requestLocalProbe, type LocalProbe, type LinkHealthReport } from '@/services/extraction/local-probe';

export function ProbePanel({ url, links, saved, onResult }: { url: string; links: string[]; saved?: LinkHealthReport;
  onResult: (result: LocalProbe, requested: number) => Promise<void> }) {
  const token = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [status, setStatus] = useState<'idle' | 'pending' | 'error' | 'done'>('idle');
  const [includeLinks, setIncludeLinks] = useState(false);
  async function run() {
    if (pending.current) return;
    pending.current = true;
    setStatus('pending');
    try {
      const selected = includeLinks ? links : [];
      await onResult(await requestLocalProbe(url, token.current?.value.trim() ?? '', selected), selected.length);
      setStatus('done');
    } catch {
      setStatus('error');
    } finally {
      pending.current = false;
      if (token.current) token.current.value = '';
    }
  }
  return <Card>
    <h3 className="font-bold">کاوش HTTP و robots.txt</h3>
    <p className="my-1 text-xs">کاوشگر محلی را با <code dir="ltr">npm run seo:probe</code> اجرا کنید و توکن نشست را وارد کنید.</p>
    <label className="my-2 block text-xs"><input type="checkbox" checked={includeLinks} onChange={(event) => setIncludeLinks(event.target.checked)} /> بررسی حداکثر ۱۲ مقصد لینک داخلی و خارجی در بودجهٔ زمانی کاوش</label>
    <div className="flex flex-wrap gap-2">
      <input className="min-w-0 rounded border p-1 text-xs" ref={token} type="password" autoComplete="off" aria-label="توکن کاوشگر محلی" />
      <Button variant="secondary" disabled={status === 'pending'} onClick={() => void run()}>
        {status === 'pending' ? 'در حال کاوش' : 'کاوش URL'}
      </Button>
    </div>
    {status === 'done' && <p className="text-xs">شواهد کاوش در نمای کلی ثبت شدند.</p>}
    {status === 'error' && <p role="alert" className="text-xs text-red-600">کاوش انجام نشد. وضعیت سرویس محلی، توکن و دسترسی عمومی URL را بررسی کنید.</p>}
    {saved && <div className="mt-3 space-y-1 text-xs">
      <p>نمونهٔ DOM · {saved.internal} داخلی و {saved.external} خارجی · {saved.requested} انتخاب‌شده · {saved.internal + saved.external - saved.requested} انتخاب‌نشده</p>
      {saved.checks.map((check) => <details key={check.url}>
        <summary className="break-all">{describeLink(check)} · <bdi>{check.url}</bdi></summary>
        {describeLink(check) === 'redirect' && <p>لینک مستقیم به مقصد نهایی می‌تواند تغییرمسیر را حذف کند.</p>}
        {check.result?.chain.map((step) => <p key={step.url} dir="ltr" className="break-all">{step.status} {step.url}</p>)}
      </details>)}
    </div>}
  </Card>;
}
