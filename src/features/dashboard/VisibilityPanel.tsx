import { useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { loadSearchVisibility, SearchProviderError, type SearchVisibility } from '@/services/visibility/search';
import { googleOAuthAvailable, withGoogleAccess } from '@/services/visibility/google-auth';
import { parseCitationExperiment, summarizeCitations, type CitationExperiment } from '@/services/visibility/citations';
import type { AnalysisResult } from '@/types/analysis';
import { CitationQuerySet } from './CitationQuerySet';
import { attachSearchEvidence } from '@/engines/v2/search-evidence';
import { ensureServiceAccess } from '@/services/permissions';

export function VisibilityPanel({ report, onUpdate }: {
  report: AnalysisResult;
  onUpdate: (change: (current: AnalysisResult) => AnalysisResult) => Promise<void>;
}) {
  const [provider, setProvider] = useState<SearchVisibility['provider']>('google');
  const [dimension, setDimension] = useState<SearchVisibility['dimension']>('query');
  const [pending, setPending] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState('');
  const [citationError, setCitationError] = useState('');
  const active = useRef(false);
  const cooldown = useRef({ google: 0, bing: 0 });
  const property = useRef<HTMLInputElement>(null);
  const token = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLInputElement>(null);
  const brand = useRef<HTMLInputElement>(null);
  const runs = useRef<HTMLTextAreaElement>(null);

  async function readSearch(oauth = false) {
    if (active.current) return;
    if (cooldown.current[provider] > Date.now()) {
      setError(`سهمیهٔ ارائه‌دهنده محدود شده است. زمان تلاش بعدی: ${new Date(cooldown.current[provider]).toLocaleTimeString('fa')}`);
      return;
    }
    active.current = true;
    setPending(true);
    setError('');
    setConnection('');
    try {
      const access = await ensureServiceAccess(provider === 'bing' ? 'bing' : 'searchConsole');
      if (!access.ok) {
        setError(access.error);
        return;
      }
      if (oauth) {
        const oauthAccess = await ensureServiceAccess('googleAuth');
        if (!oauthAccess.ok) {
          setError(oauthAccess.error);
          return;
        }
      }
      const selection = { provider, dimension, page: report.url, property: property.current?.value.trim() ?? '',
        start: start.current?.value ?? '', end: end.current?.value ?? '', inspect };
      const request = (credential: string) => loadSearchVisibility({ ...selection, credential });
      const data = oauth ? await withGoogleAccess(request) : await request(token.current?.value.trim() ?? '');
      await onUpdate((current) => ({ ...current,
        ...(current.evidenceReport ? { evidenceReport: attachSearchEvidence(current.evidenceReport, data) } : {}),
        searchVisibility: [
        ...(current.searchVisibility ?? []).filter((item) => item.provider !== data.provider || item.dimension !== data.dimension),
        data,
      ] }));
      setConnection(data.rows.length ? 'دادهٔ تأییدشده از API دریافت شد.' : 'اتصال موفق بود. API برای این انتخاب ردیفی برنگرداند.');
      if (provider === 'google' && inspect && !data.inspection) {
        cooldown.current.google = data.inspectionError?.retryAt ?? 0;
        setError(`URL Inspection دادهٔ قابل استفاده برنگرداند.${data.inspectionError?.status ? ` HTTP ${data.inspectionError.status}` : ''}`);
      }
    } catch (cause) {
      if (cause instanceof SearchProviderError) {
        cooldown.current[provider] = cause.retryAt ?? 0;
        setError(cause.status === 401 ? 'اعتبارنامه منقضی یا نامعتبر است.'
          : cause.status === 403 ? 'مجوز دارایی، scope و سهمیهٔ API را بررسی کنید.'
            : cause.status === 429 ? 'سهمیهٔ ارائه‌دهنده محدود شده است. کمی بعد دوباره تلاش کنید.'
              : `ارائه‌دهنده پاسخ HTTP ${cause.status} داد.`);
      } else {
        setError('دریافت یا ذخیرهٔ داده ممکن نشد. اعتبارنامه، دارایی، تاریخ و اتصال را بررسی کنید.');
      }
    } finally {
      if (token.current) token.current.value = '';
      active.current = false;
      setPending(false);
    }
  }

  async function readExperiment() {
    setCitationError('');
    try {
      const citationExperiment = parseCitationExperiment(brand.current?.value ?? '', runs.current?.value ?? '');
      await saveExperiment(citationExperiment);
    } catch {
      setCitationError('ساختار، تاریخ یا URLهای آزمایش معتبر نیستند، یا ذخیره انجام نشد.');
    }
  }

  async function saveExperiment(citationExperiment: CitationExperiment) {
    await onUpdate((current) => ({
      ...current, citationExperiment,
      citationHistory: [...(current.citationExperiment ? [current.citationExperiment] : []),
        ...(current.citationHistory ?? [])].slice(0, 10),
    }));
  }

  return <div className="space-y-4">
    <Card>
      <h3 className="font-bold">عملکرد واقعی جست‌وجو</h3>
      <p className="my-2 text-xs">برای خواندن دادهٔ صفحه، دارایی تأییدشده و توکن کوتاه‌عمر Google یا کلید API متعلق به Bing را وارد کنید. اعتبارنامه ذخیره نمی‌شود.</p>
      <div className="flex flex-wrap gap-2 text-sm">
        <select aria-label="ارائه‌دهنده" value={provider} disabled={pending} onChange={(e) => {
          if (token.current) token.current.value = '';
          setProvider(e.target.value === 'bing' ? 'bing' : 'google');
        }}>
          <option value="google">Google Search Console</option><option value="bing">Bing Webmaster</option>
        </select>
        <input className="rounded border p-1" ref={property} placeholder="دارایی ثبت‌شده" aria-label="دارایی ثبت‌شده" />
        <input className="rounded border p-1" ref={token} type="password" autoComplete="off" aria-label="اعتبارنامه API"
          placeholder={provider === 'google' ? 'OAuth access token' : 'Bing API key'} />
        {provider === 'google' && <>
          <label>شروع <input type="date" ref={start} /></label>
          <label>پایان <input type="date" ref={end} /></label>
          <select aria-label="بُعد داده" value={dimension} onChange={(e) => setDimension(e.target.value as SearchVisibility['dimension'])}>
            <option value="query">پرس‌وجو</option><option value="date">تاریخ</option>
            <option value="country">کشور</option><option value="device">دستگاه</option>
          </select>
          <label><input type="checkbox" checked={inspect} onChange={(e) => setInspect(e.target.checked)} /> بررسی ایندکس با URL Inspection</label>
        </>}
        <Button disabled={pending} onClick={() => void readSearch()}>{pending ? 'دریافت داده' : 'خواندن از API'}</Button>
        {provider === 'google' && googleOAuthAvailable() &&
          <Button disabled={pending} variant="secondary" onClick={() => void readSearch(true)}>ورود با Google و دریافت داده</Button>}
      </div>
      {connection && <p role="status" className="mt-2 text-xs">{connection}</p>}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {!report.searchVisibility?.length && <p className="mt-2 text-xs">هنوز دادهٔ واقعی دریافت نشده است.</p>}
      {report.searchVisibility?.map((data) => <details className="mt-3" key={`${data.provider}-${data.dimension}`}>
        <summary>{data.provider} · {data.dimension} · {data.rows.length} ردیف</summary>
        <p className="text-xs">{data.period ? `${data.period.start} تا ${data.period.end}` : 'بازه گزارش‌دهی Bing'} · سقف نمایش {data.rowLimit} ردیف</p>
        {data.inspection && <p className="break-words text-xs">ایندکس ثبت‌شده در گوگل · {data.inspection.coverage ?? data.inspection.verdict ?? 'داده موجود نیست'}
          {data.inspection.googleCanonical && ` · canonical انتخاب‌شده: ${data.inspection.googleCanonical}`}</p>}
        {data.rows.map((row, index) => <p className="break-words text-xs" key={index}>
          {row.key} · {row.date && `${row.date} · `}{row.clicks} کلیک · {row.impressions} نمایش · CTR {row.ctr === null ? '—' : `${(row.ctr * 100).toFixed(2)}٪`} · رتبهٔ میانگین {row.position.toFixed(2)}
        </p>)}
      </details>)}
    </Card>
    <Card>
      <h3 className="font-bold">آزمایش کنترل‌شدهٔ استناد AI</h3>
      <p className="my-2 text-xs">نتایج ثبت‌شدهٔ آزمایش خود را وارد کنید. شمارش ذکر برند با تطبیق متن و شمارش استناد با تطبیق URLهای ثبت‌شده انجام می‌شود.</p>
      <input ref={brand} className="rounded border p-1 text-sm" placeholder="نام دقیق برند" aria-label="نام دقیق برند" />
      <label className="mt-2 block text-xs">
        آرایهٔ JSON اجراها با فیلدهای query، platform، model، language، region، date، answer و citations
        <textarea ref={runs} dir="ltr" rows={5} maxLength={500000} className="w-full rounded border p-1" />
      </label>
      <Button variant="secondary" onClick={() => void readExperiment()}>ثبت آزمایش</Button>
      {citationError && <p className="mt-2 text-sm text-red-600" role="alert">{citationError}</p>}
      {report.citationExperiment && summarizeCitations(report.citationExperiment, report.url).map((group, index) =>
        <p className="mt-2 break-words text-xs" key={index}>{group.query} · {group.platform}/{group.model} · {group.language}/{group.region} · استناد {group.citations} از {group.runs} · ذکر برند {group.mentions} از {group.runs}</p>)}
      <CitationQuerySet brand={() => brand.current?.value.trim() || report.citationExperiment?.brand || ''}
        experiment={report.citationExperiment} history={report.citationHistory ?? []} page={report.url} onSave={saveExperiment} />
    </Card>
  </div>;
}
