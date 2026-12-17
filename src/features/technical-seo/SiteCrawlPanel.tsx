import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { requestSiteCrawl, type SiteCrawl } from '@/services/extraction/site-crawl';

const stopLabels = {
  complete: 'پایان صف کشف‌شده', 'robots-unavailable': 'قواعد robots.txt در دسترس نبود',
  'time-budget': 'رسیدن به سقف زمان', 'scope-budget': 'رسیدن به سقف صفحه، عمق یا نمونه',
};
const states = {
  complete: 'پاسخ دریافت شد', 'redirect-loop': 'حلقه تغییرمسیر', 'redirect-limit': 'سقف تغییرمسیر',
  'missing-location': 'مقصد تغییرمسیر اعلام نشده', 'out-of-scope': 'تغییرمسیر خارج از محدوده مجاز',
  'robots-blocked': 'مسیر مسدود در robots.txt', unavailable: 'پاسخ در دسترس نیست',
};

export function SiteCrawlPanel({ url, result, onResult }: {
  url: string; result?: SiteCrawl; onResult: (crawl: SiteCrawl) => Promise<void>;
}) {
  const token = useRef<HTMLInputElement>(null);
  const pages = useRef<HTMLInputElement>(null);
  const depth = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      await onResult(await requestSiteCrawl(url, token.current?.value.trim() ?? '',
        pages.current?.valueAsNumber ?? 10, depth.current?.valueAsNumber ?? 2));
    } catch (cause) {
      setError(cause instanceof Error && (/^کاوشگر محلی|^سقف صفحه|^توکن نشست/).test(cause.message)
        ? cause.message : 'خزش یا ذخیره انجام نشد. اتصال به کاوشگر محلی را بررسی کنید.');
    } finally {
      if (token.current) token.current.value = '';
      active.current = false;
      setBusy(false);
    }
  }

  return <Card>
    <h3 className="font-bold">خزش چندصفحه‌ای سایت</h3>
    <p className="my-2 text-xs">کاوشگر محلی، لینک‌های هم‌مبدأ و Sitemap را در بودجه انتخابی بررسی می‌کند. لینک‌های بیرونی فقط فهرست می‌شوند.</p>
    <div className="flex flex-wrap gap-2 text-sm">
      <label>سقف صفحه <input className="w-16 rounded border p-1" ref={pages} type="number" min={1} max={30} defaultValue={10} /></label>
      <label>عمق <input className="w-16 rounded border p-1" ref={depth} type="number" min={0} max={4} defaultValue={2} /></label>
      <input className="min-w-0 rounded border p-1" ref={token} type="password" autoComplete="off" aria-label="توکن خزش چندصفحه‌ای" />
      <Button disabled={busy} onClick={() => void submit()}>{busy ? 'در حال خزش' : 'شروع خزش محدود'}</Button>
    </div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {result && <div className="space-y-2 pt-3 text-xs">
      <p>{result.pages.length} URL تلاش‌شده · {stopLabels[result.stop]} · {result.pending} مقصد باقی‌مانده در صف</p>
      {result.sitemap && <p>{result.sitemap.checked.length} فایل Sitemap بررسی شد{result.sitemap.incomplete ? ' · پوشش ناقص' : ''}</p>}
      {result.pages.map((page) => <details key={page.url}>
        <summary className="break-all">{page.chain.at(-1)?.status ?? '—'} · {states[page.state]} · <bdi>{page.url}</bdi></summary>
        <ol>{page.chain.map((step) => <li key={step.url} className="break-all" dir="ltr">{step.status} {step.url}</li>)}</ol>
      </details>)}
      <p>{result.externalLinks.length} مقصد بیرونی مشاهده‌شده · {result.duplicates.length} گروه با متن استخراج‌شده یکسان</p>
      {result.duplicates.map((group) => <p key={group[0]} dir="ltr" className="break-all">{group.join(' · ')}</p>)}
    </div>}
  </Card>;
}
