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
import { SettingsTab } from '@/features/settings/SettingsTab';
import { Button } from '@/components/ui/Button';
import { Spinner, EmptyState, ErrorState, Notice } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { toUserError } from '@/utils/user-errors';
import type { ActiveTabResponse, ExtractResponse } from '@/types/messages';

const BenchmarkTab = lazy(() => import('@/features/reports/BenchmarkTab').then((module) => ({ default: module.BenchmarkTab })));
const SiteAuditTab = lazy(() => import('@/features/technical-seo/SiteAuditTab').then((module) => ({ default: module.SiteAuditTab })));

type SectionId = 'audit' | 'reports' | 'more';
type DetailId = 'summary' | 'technical' | 'content' | 'geo' | 'review';
type MoreId = 'menu' | 'site-audit' | 'benchmark' | 'settings';

const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: 'audit', label: 'تحلیل' },
  { id: 'reports', label: 'گزارش‌ها' },
  { id: 'more', label: 'بیشتر' },
];

const DETAILS: Array<{ id: DetailId; label: string }> = [
  { id: 'summary', label: 'خلاصه' },
  { id: 'technical', label: 'سئوی فنی' },
  { id: 'content', label: 'تحلیل محتوا' },
  { id: 'geo', label: 'تحلیل GEO' },
  { id: 'review', label: 'بازبینی' },
];

const MORE: Array<{ id: Exclude<MoreId, 'menu'>; label: string }> = [
  { id: 'site-audit', label: 'Audit سایت' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'settings', label: 'تنظیمات' },
];

export default function App() {
  const [section, setSection] = useState<SectionId>('audit');
  const [detail, setDetail] = useState<DetailId>('summary');
  const [more, setMore] = useState<MoreId>('menu');
  const [showDetails, setShowDetails] = useState(false);
  const [pageUrl, setPageUrl] = useState('');
  const { status, result, error, setLoading, setResult, setError } = useAnalysisStore();
  const { settings, loaded, load } = useSettingsStore();
  const [storageError, setStorageError] = useState(false);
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
    try {
      const active = (await browser.runtime.sendMessage({ type: 'weblens:active-tab' })) as ActiveTabResponse;
      const activeUrl = active?.ok ? active.url : null;
      if (!activeUrl) {
        setError('خواندن این صفحه ممکن نشد. روی آیکون وب‌لنز در همین زبانه بزنید، بعد دوباره تحلیل را شروع کنید.');
        return;
      }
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
      setSection('audit');
      setDetail('summary');
      setShowDetails(false);
    } catch (e) {
      setError(toUserError(e instanceof Error ? e.message : 'خطای نامشخص در تحلیل صفحه'));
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
          <h1 className="lens-brand"><img src="/logo.png" width={240} height={126} alt="" className="lens-logo" />وب‌لنز</h1>
          {status === 'success' && (
            <Button variant="secondary" onClick={() => void analyze()}>تحلیل دوباره</Button>
          )}
        </div>
        {section === 'audit' && (
          <form className="lens-url" onSubmit={(event) => { event.preventDefault(); void analyze(); }}>
            <input
              className="mono ltr"
              dir="ltr"
              value={pageUrl}
              readOnly
              placeholder="صفحهٔ فعال مرورگر"
              aria-label="آدرس صفحهٔ فعال"
              disabled={status === 'loading'}
            />
            <Button type="button" variant="secondary" onClick={() => void refreshActiveUrl()} disabled={status === 'loading'}>
              به‌روز
            </Button>
            <Button type="submit" disabled={status === 'loading'}>{status === 'loading' ? 'در حال تحلیل...' : 'شروع تحلیل'}</Button>
          </form>
        )}
        {section === 'audit' && (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer">گزینه‌های پیشرفته</summary>
            <label className="mt-2 block text-[var(--lens-muted)]">
              متن robots.txt
              <textarea className="mt-1 w-full rounded-xl border p-2" dir="ltr" rows={3} maxLength={512000} disabled={status === 'loading'} value={robotsText} onChange={(event) => setRobotsText(event.currentTarget.value)} />
            </label>
            <label className="mt-2 block text-[var(--lens-muted)]">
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
            {item.label}
          </button>
        ))}
      </nav>

      <main className="lens-main">
        {section === 'reports' && <ReportsTab />}
        {section === 'more' && more === 'menu' && (
          <div className="lens-more">
            {MORE.map((item) => (
              <button key={item.id} className="lens-nav-item text-right" onClick={() => setMore(item.id)}>{item.label}</button>
            ))}
          </div>
        )}
        {section === 'more' && more !== 'menu' && (
          <div className="space-y-3">
            <Button variant="ghost" onClick={() => setMore('menu')}>بازگشت</Button>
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
                title="صفحه را ببین"
                description="روی آیکون وب‌لنز در همین زبانه بزن، بعد شروع تحلیل را بزن."
                action={<Button onClick={() => void analyze()}>شروع تحلیل</Button>}
              />
            )}
            {status === 'success' && result && (
              <div className="space-y-4">
                <OverviewTab showDetails={showDetails} onSaveWeights={(weights) => updateReport((current) =>
                  current.evidenceReport ? { ...current, readinessProfile: { criteriaVersion: current.evidenceReport.criteriaVersion, weights } } : current)} />
                <ExportPanel result={result} />
                <Button variant="secondary" onClick={() => setShowDetails((value) => !value)}>
                  {showDetails ? 'بستن جزئیات' : 'جزئیات'}
                </Button>
                {showDetails && (
                  <>
                    <div className="flex flex-wrap gap-1" role="tablist" aria-label="جزئیات تحلیل">
                      {DETAILS.map((item) => (
                        <button key={item.id} role="tab" aria-selected={detail === item.id} className="lens-nav-item" onClick={() => setDetail(item.id)}>
                          {item.label}
                        </button>
                      ))}
                    </div>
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
                                <p className="mt-2 text-xs text-[var(--lens-muted)]">برای اعمال، دوباره تحلیل را شروع کنید.</p>
                              </details>
                            </Card>
                          </div>
                        </details>
                      </div>
                    )}
                    {detail === 'content' && <ContentTab />}
                    {detail === 'geo' && <GeoTab />}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
