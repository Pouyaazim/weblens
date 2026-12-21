import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { useAnalysisStore } from '@/stores/analysis';
import { useSettingsStore } from '@/stores/settings';
import { analyzePage } from '@/services/analysis-service';
import { saveReport } from '@/services/storage/reports';
import type { AnalysisResult } from '@/types/analysis';
import { OverviewTab } from '@/features/dashboard/OverviewTab';
import { TechnicalTab } from '@/features/technical-seo/TechnicalTab';
import { ProbePanel } from '@/features/technical-seo/ProbePanel';
import { SiteCrawlPanel } from '@/features/technical-seo/SiteCrawlPanel';
import { attachProbeEvidence, collectProbeLinks } from '@/services/extraction/local-probe';
import { ContentTab } from '@/features/content-intelligence/ContentTab';
import { GeoTab } from '@/features/geo-intelligence/GeoTab';
import { AuditTab } from '@/features/audit/AuditTab';
import { ReportsTab } from '@/features/reports/ReportsTab';
import { ExportPanel } from '@/features/reports/ExportPanel';
import { SolutionsTab } from '@/features/solutions/SolutionsTab';
import { ingestAnalysis, ingestFailure } from '@/services/cloud/ingest';
import { downloadExport } from '@/services/reporting/export';
import type { ExportSectionId } from '@/services/reporting/sections';
import { SettingsTab } from '@/features/settings/SettingsTab';
import { Button } from '@/components/ui/Button';
import { Spinner, EmptyState, ErrorState, Notice } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { toUserError } from '@/utils/user-errors';
import type { ActiveTabResponse, ExtractResponse } from '@/types/messages';

const BenchmarkTab = lazy(() => import('@/features/reports/BenchmarkTab').then((module) => ({ default: module.BenchmarkTab })));
const SiteAuditTab = lazy(() => import('@/features/technical-seo/SiteAuditTab').then((module) => ({ default: module.SiteAuditTab })));

type SectionId = 'audit' | 'reports' | 'more';
type DetailId = 'summary' | 'technical' | 'content' | 'geo' | 'solutions' | 'review' | 'export';
type MoreId = 'menu' | 'site-audit' | 'benchmark' | 'settings';

const ICONS = {
  audit: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4',
  reports: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  'site-audit': 'M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  benchmark: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7 7 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7 7 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  back: 'M9 6l6 6-6 6',
  download: 'M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14',
} as const;

function Icon({ name, className = '' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg className={`lens-icon ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: 'audit', label: 'تحلیل' },
  { id: 'reports', label: 'گزارش‌ها' },
  { id: 'more', label: 'ابزارها' },
];

const DETAILS: Array<{ id: DetailId; label: string }> = [
  { id: 'summary', label: 'خلاصه' },
  { id: 'technical', label: 'سئوی فنی' },
  { id: 'content', label: 'محتوا' },
  { id: 'geo', label: 'GEO' },
  { id: 'solutions', label: 'راهکار' },
  { id: 'review', label: 'بازبینی' },
  { id: 'export', label: 'خروجی' },
];

const DETAIL_EXPORT: Partial<Record<DetailId, ExportSectionId>> = {
  summary: 'summary',
  technical: 'technical',
  content: 'content',
  geo: 'geo',
  review: 'issues',
};

const MORE: Array<{ id: Exclude<MoreId, 'menu'>; label: string; hint: string }> = [
  { id: 'site-audit', label: 'Audit سایت', hint: 'چند صفحه از همان دامنه را می‌خزد و نمای کل سئو و GEO سایت را می‌دهد.' },
  { id: 'benchmark', label: 'Benchmark', hint: 'نتیجه‌های تحلیل را با داوری انسانی مقایسه و دقت را می‌سنجد.' },
  { id: 'settings', label: 'تنظیمات', hint: 'تم، ذخیرهٔ خودکار گزارش و تنظیمات دستیار AI.' },
];

function hostOf(url: string) {
  try {
    const { hostname, pathname } = new URL(url);
    return `${hostname.replace(/^www\./, '')}${pathname === '/' ? '' : pathname}`;
  } catch {
    return url;
  }
}

export default function App() {
  const [section, setSection] = useState<SectionId>('audit');
  const [detail, setDetail] = useState<DetailId>('summary');
  const [more, setMore] = useState<MoreId>('menu');
  const [showDetails, setShowDetails] = useState(false);
  const [pageUrl, setPageUrl] = useState('');
  const { status, result, error, setLoading, setResult, setError } = useAnalysisStore();
  const { settings, loaded, load } = useSettingsStore();
  const [storageError, setStorageError] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [robotsText, setRobotsText] = useState('');
  const [sitemapText, setSitemapText] = useState('');

  useEffect(() => { void load(); }, [load]);

  const refreshActiveUrl = useCallback(async () => {
    try {
      const response = (await browser.runtime.sendMessage({ type: 'weblens:active-tab' })) as ActiveTabResponse;
      if (response?.ok && response.url) setPageUrl(response.url);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refreshActiveUrl();
  }, [refreshActiveUrl]);

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  const analyze = useCallback(async () => {
    setLoading();
    setStorageError(false);
    const startedAt = new Date().toISOString();
    let analyzedUrl = pageUrl;
    try {
      const active = (await browser.runtime.sendMessage({ type: 'weblens:active-tab' })) as ActiveTabResponse;
      const activeUrl = active?.ok ? active.url : null;
      if (!activeUrl) {
        setError('خواندن این صفحه ممکن نشد. روی آیکون وب‌لنز در همین زبانه بزنید، بعد دوباره تحلیل را شروع کنید.');
        return;
      }
      analyzedUrl = activeUrl;
      setPageUrl(activeUrl);
      const response = (await browser.runtime.sendMessage({ type: 'weblens:extract-page' })) as ExtractResponse;
      if (!response?.ok) {
        setError(toUserError(response?.error || 'پاسخی از افزونه دریافت نشد.'));
        return;
      }
      const analysis = analyzePage(response.data, robotsText || undefined, sitemapText || undefined);
      setRobotsText('');
      setSitemapText('');
      setResult(analysis);
      if (settings.autoSaveReports) {
        await saveReport(analysis).catch(() => setStorageError(true));
      }
      void ingestAnalysis(analysis, startedAt).catch(() => undefined);
      setSection('audit');
      setDetail('summary');
      setShowDetails(false);
    } catch (e) {
      const message = toUserError(e instanceof Error ? e.message : 'خطای نامشخص در تحلیل صفحه');
      setError(message);
      void ingestFailure(analyzedUrl, message, startedAt).catch(() => undefined);
    }
  }, [setLoading, setResult, setError, settings.autoSaveReports, robotsText, sitemapText]);

  if (!loaded) return <Spinner label="در حال آماده‌سازی..." />;
  const probeLinks = result && detail === 'technical' ? collectProbeLinks(result.page) : null;

  async function updateReport(change: (current: AnalysisResult) => AnalysisResult) {
    const current = useAnalysisStore.getState();
    if (current.result?.id !== result?.id || current.status !== 'success' || !current.result) {
      throw new Error('گزارش فعال تغییر کرده است.');
    }
    const updated = change(current.result);
    current.setResult(updated);
    if (settings.autoSaveReports) await saveReport(updated);
  }

  return (
    <div className="lens-shell">
      <header className="lens-header">
        <div className="flex items-center justify-between gap-3">
          <h1 className="lens-brand"><img src="/logo.png" width={240} height={128} alt="" className="lens-logo" />وب‌لنز</h1>
          <span className="lens-tagline">تحلیل سئو، محتوا و GEO</span>
        </div>
        {section === 'audit' && (
          <form className="lens-url" onSubmit={(event) => { event.preventDefault(); void analyze(); }}>
            <div className="lens-url-field">
              <input
                className="mono ltr"
                dir="ltr"
                value={pageUrl ? hostOf(pageUrl) : ''}
                title={pageUrl}
                readOnly
                placeholder="صفحهٔ فعال مرورگر"
                aria-label="آدرس صفحهٔ فعال"
                disabled={status === 'loading'}
              />
              <button
                type="button"
                className="lens-icon-btn"
                onClick={() => void refreshActiveUrl()}
                disabled={status === 'loading'}
                title="خواندن دوبارهٔ آدرس زبانهٔ فعال"
                aria-label="خواندن دوبارهٔ آدرس زبانهٔ فعال"
              >
                <Icon name="refresh" />
              </button>
            </div>
            <Button type="submit" disabled={status === 'loading'}>
              {status === 'loading' ? 'در حال تحلیل...' : status === 'success' ? 'تحلیل دوباره' : 'شروع تحلیل'}
            </Button>
          </form>
        )}
        {section === 'audit' && status !== 'success' && (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer">گزینه‌های پیشرفته (robots.txt و نقشه سایت)</summary>
            <label className="mt-2 block text-muted">
              متن robots.txt
              <textarea className="mt-1 w-full rounded-xl border p-2" dir="ltr" rows={3} maxLength={512000} disabled={status === 'loading'} value={robotsText} onChange={(event) => setRobotsText(event.currentTarget.value)} />
            </label>
            <label className="mt-2 block text-muted">
              XML نقشه سایت
              <textarea className="mt-1 w-full rounded-xl border p-2" dir="ltr" rows={3} maxLength={1000000} disabled={status === 'loading'} value={sitemapText} onChange={(event) => setSitemapText(event.currentTarget.value)} />
            </label>
          </details>
        )}
        {storageError && <div className="mt-2"><Notice tone="warn">نتیجه آماده است. ذخیره خودکار گزارش انجام نشد.</Notice></div>}
      </header>

      <nav className="lens-nav" aria-label="بخش‌های WebLens" role="tablist">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={section === item.id}
            onClick={() => { setSection(item.id); if (item.id === 'more') setMore('menu'); }}
            className="lens-nav-item"
          >
            <Icon name={item.id} />
            {item.label}
          </button>
        ))}
      </nav>

      <main className="lens-main">
        {section === 'reports' && <ReportsTab />}
        {section === 'more' && more === 'menu' && (
          <div className="lens-more">
            {MORE.map((item) => (
              <button key={item.id} className="lens-tool" onClick={() => setMore(item.id)}>
                <span className="lens-tool-icon"><Icon name={item.id} /></span>
                <span className="min-w-0">
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        {section === 'more' && more !== 'menu' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" className="px-2.5" onClick={() => setMore('menu')} aria-label="بازگشت به ابزارها">
                <Icon name="back" />
                ابزارها
              </Button>
              <span className="text-sm font-bold text-ink">/ {MORE.find((item) => item.id === more)?.label}</span>
            </div>
            {more === 'settings' && <SettingsTab />}
            {more === 'benchmark' && <Suspense fallback={<Spinner label="در حال بارگذاری..." />}><BenchmarkTab current={result} /></Suspense>}
            {more === 'site-audit' && <Suspense fallback={<Spinner label="در حال بارگذاری..." />}><SiteAuditTab initialUrl={result?.url ?? pageUrl} autoSave={settings.autoSaveReports} /></Suspense>}
          </div>
        )}
        {section === 'audit' && (
          <>
            {status === 'loading' && <Spinner label="در حال بررسی صفحه..." />}
            {status === 'error' && <ErrorState message={error ?? 'تحلیل انجام نشد.'} onRetry={() => void analyze()} />}
            {status === 'idle' && (
              <EmptyState
                title="این صفحه را تحلیل کن"
                description="در چند ثانیه سئوی فنی، کیفیت محتوا و آمادگی GEO همین زبانه بررسی می‌شود و کارهای اولویت‌دار را می‌بینی."
                action={
                  <div className="flex flex-col items-center gap-4">
                    <ul className="lens-checks">
                      <li>سئوی فنی</li>
                      <li>کیفیت محتوا</li>
                      <li>آمادگی GEO</li>
                    </ul>
                    <Button className="px-8" onClick={() => void analyze()}>شروع تحلیل</Button>
                    <p className="max-w-xs text-xs leading-6 text-muted">اگر خطا دیدی، یک بار روی آیکون وب‌لنز در نوار مرورگر بزن و دوباره امتحان کن.</p>
                  </div>
                }
              />
            )}
            {status === 'success' && result && (
              <div className="space-y-3">
                <div className="lens-page-strip">
                  <div className="min-w-0">
                    <strong>{result.title || 'بدون عنوان'}</strong>
                    <span className="mono ltr" dir="ltr" title={result.url}>{hostOf(result.url)}</span>
                  </div>
                  {DETAIL_EXPORT[detail] && (
                    <button
                      type="button"
                      className="lens-pdf-btn"
                      disabled={pdfBusy}
                      onClick={() => {
                        const section = DETAIL_EXPORT[detail];
                        if (pdfBusy || !section) return;
                        setPdfBusy(true);
                        void downloadExport(result, 'pdf', section).finally(() => setPdfBusy(false));
                      }}
                      title={`دریافت PDF بخش ${DETAILS.find((item) => item.id === detail)?.label}`}
                    >
                      <Icon name="download" />
                      {pdfBusy ? '...' : 'PDF'}
                    </button>
                  )}
                </div>
                <div className="lens-subtabs" role="tablist" aria-label="بخش‌های نتیجه">
                  {DETAILS.map((item) => (
                    <button key={item.id} role="tab" aria-selected={detail === item.id} className="lens-subtab" onClick={() => setDetail(item.id)}>
                      {item.label}
                    </button>
                  ))}
                </div>
                {detail === 'summary' && (
                  <div className="space-y-3">
                    <OverviewTab showDetails={showDetails} onSaveWeights={(weights) => updateReport((current) =>
                      current.evidenceReport ? { ...current, readinessProfile: { criteriaVersion: current.evidenceReport.criteriaVersion, weights } } : current)} />
                    <Button variant="secondary" className="w-full" onClick={() => setShowDetails((value) => !value)} aria-expanded={showDetails}>
                      {showDetails ? 'نمایش خلاصهٔ کوتاه' : 'نمایش گزارش کامل خلاصه'}
                    </Button>
                  </div>
                )}
                {detail === 'export' && <ExportPanel result={result} />}
                    {detail === 'review' && <AuditTab />}
                    {detail === 'technical' && (
                      <div className="space-y-3">
                        <TechnicalTab />
                        <details>
                          <summary className="cursor-pointer text-sm font-semibold">ابزارهای محلی اختیاری</summary>
                          <div className="mt-3 space-y-3">
                            {probeLinks && <ProbePanel key={`probe-${result.id}`} url={result.url} links={probeLinks.urls} saved={result.linkHealth}
                              onResult={(report, requested) => updateReport((current) => ({
                                ...current,
                                ...(current.evidenceReport ? { evidenceReport: attachProbeEvidence(current.evidenceReport, report, current.url) } : {}),
                                ...(requested ? { linkHealth: { checkedAt: report.checkedAt, internal: probeLinks.internal, external: probeLinks.external,
                                  requested, checks: report.linkChecks ?? [] } } : {}),
                              }))} />}
                            <SiteCrawlPanel key={`crawl-${result.id}`} url={result.url} result={result.siteCrawl}
                              onResult={(siteCrawl) => updateReport((current) => ({ ...current, siteCrawl }))} />
                            <Card>
                              <details>
                                <summary className="cursor-pointer text-sm">robots.txt و Sitemap اختیاری</summary>
                                <label className="mt-2 block text-xs">
                                  متن robots.txt
                                  <textarea className="mt-1 w-full rounded border p-2" dir="ltr" rows={3} maxLength={512000} value={robotsText} onChange={(event) => setRobotsText(event.currentTarget.value)} />
                                </label>
                                <label className="mt-2 block text-xs">
                                  XML نقشه سایت
                                  <textarea className="mt-1 w-full rounded border p-2" dir="ltr" rows={3} maxLength={1000000} value={sitemapText} onChange={(event) => setSitemapText(event.currentTarget.value)} />
                                </label>
                                <p className="mt-2 text-xs text-muted">برای اعمال، دوباره تحلیل را شروع کنید.</p>
                              </details>
                            </Card>
                          </div>
                        </details>
                      </div>
                    )}
                    {detail === 'content' && <ContentTab />}
                    {detail === 'geo' && <GeoTab />}
                    {detail === 'solutions' && <SolutionsTab result={result} />}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
