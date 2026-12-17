import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { useAnalysisStore } from '@/stores/analysis';
import { useSettingsStore } from '@/stores/settings';
import { analyzePage } from '@/services/analysis-service';
import { saveReport } from '@/services/storage/reports';
import { runAiRequest } from '@/services/ai/client';
import { buildPageContext } from '@/services/ai/context';
import { AiError, type AiResult } from '@/types/ai';
import type { AnalysisResult, CheckResult } from '@/types/analysis';
import { OverviewTab } from '@/features/dashboard/OverviewTab';
import { TechnicalTab } from '@/features/technical-seo/TechnicalTab';
import { PerformancePanel } from '@/features/technical-seo/PerformancePanel';
import { ProbePanel } from '@/features/technical-seo/ProbePanel';
import { SiteCrawlPanel } from '@/features/technical-seo/SiteCrawlPanel';
import { SchemaPanel } from '@/features/technical-seo/SchemaPanel';
import { attachProbeEvidence, collectProbeLinks } from '@/services/extraction/local-probe';
import { ContentTab } from '@/features/content-intelligence/ContentTab';
import { GeoTab } from '@/features/geo-intelligence/GeoTab';
import { AuditTab } from '@/features/audit/AuditTab';
import { AiTab } from '@/features/ai-assistant/AiTab';
import { ReportsTab } from '@/features/reports/ReportsTab';
import { SettingsTab } from '@/features/settings/SettingsTab';
import { Button } from '@/components/ui/Button';
import { Spinner, EmptyState, ErrorState, Notice } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { ensurePageAccess, ensureServiceAccess } from '@/services/permissions';
import { normalizeHttpUrl } from '@/utils/url';
import { toUserError } from '@/utils/user-errors';
import type { ActiveTabResponse, ExtractResponse } from '@/types/messages';

const VisibilityPanel = lazy(() => import('@/features/dashboard/VisibilityPanel').then((module) => ({ default: module.VisibilityPanel })));
const SemanticPanel = lazy(() => import('@/features/content-intelligence/SemanticPanel').then((module) => ({ default: module.SemanticPanel })));
const BenchmarkTab = lazy(() => import('@/features/reports/BenchmarkTab').then((module) => ({ default: module.BenchmarkTab })));
const DiagnosticsTab = lazy(() => import('@/features/dashboard/DiagnosticsTab').then((module) => ({ default: module.DiagnosticsTab })));
const SiteAuditTab = lazy(() => import('@/features/technical-seo/SiteAuditTab').then((module) => ({ default: module.SiteAuditTab })));

type SectionId = 'audit' | 'reports' | 'more';
type DetailId = 'summary' | 'technical' | 'content' | 'geo' | 'review';
type MoreId = 'menu' | 'site-audit' | 'visibility' | 'ai' | 'benchmark' | 'diagnostics' | 'settings';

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
  { id: 'visibility', label: 'دیده‌شدن' },
  { id: 'ai', label: 'دستیار هوشمند' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'diagnostics', label: 'اتصال‌ها' },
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
  const [aiExplanation, setAiExplanation] = useState<AiResult | null>(null);
  const [aiExplaining, setAiExplaining] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [robotsText, setRobotsText] = useState('');
  const [sitemapText, setSitemapText] = useState('');

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void browser.runtime.sendMessage({ type: 'weblens:active-tab' }).then((response: ActiveTabResponse) => {
      if (response?.ok && response.url) setPageUrl((current) => current || response.url || '');
    }).catch(() => undefined);
  }, []);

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
    setAiExplanation(null);
    setAiError(null);
    setStorageError(false);
    try {
      const active = (await browser.runtime.sendMessage({ type: 'weblens:active-tab' })) as ActiveTabResponse;
      const activeUrl = active?.ok ? active.url : null;
      const requested = normalizeHttpUrl(pageUrl || activeUrl || '');
      if (!requested) {
        setError('آدرس سایت را وارد کنید و تحلیل را شروع کنید.');
        return;
      }
      setPageUrl(requested);
      const access = await ensurePageAccess(requested, activeUrl);
      if (!access.ok) {
        setError(access.error);
        return;
      }
      const response = (await browser.runtime.sendMessage({ type: 'weblens:extract-page', url: requested })) as ExtractResponse;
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
  }, [pageUrl, setLoading, setResult, setError, settings.autoSaveReports, robotsText, sitemapText]);

  const explainIssue = useCallback(async (check: CheckResult) => {
    setAiExplaining(true);
    setAiError(null);
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setAiError(access.error);
        return;
      }
      const context = result
        ? buildPageContext(result, {
            limit: settings.aiContextLimit,
            includePageText: false,
            extra: {
              'مشکل': check.title,
              'توضیح': check.description,
              'شواهد': check.evidence.join('\n'),
              'پیشنهاد': check.recommendation,
            },
          })
        : null;
      const res = await runAiRequest(
        settings.ai,
        {
          task: 'explain-issue',
          payload: context?.fields ?? {
            'مشکل': check.title,
            'توضیح': check.description,
            'شواهد': check.evidence.join('\n'),
            'پیشنهاد': check.recommendation,
          },
          meta: context ? { truncated: context.truncated, approxInputTokens: context.approxTokens } : undefined,
        },
        settings.aiContextLimit,
      );
      setAiExplanation(res);
    } catch (e) {
      setAiError(e instanceof AiError ? e.message : 'توضیح هوشمند دریافت نشد.');
    } finally {
      setAiExplaining(false);
    }
  }, [settings.ai, settings.aiContextLimit, result]);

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
          <h1 className="lens-brand"><span aria-hidden="true" className="lens-mark" />WebLens</h1>
          {status === 'success' && (
            <Button variant="secondary" onClick={() => void analyze()}>تحلیل دوباره</Button>
          )}
        </div>
        {section === 'audit' && (
          <form className="lens-url mt-3" onSubmit={(event) => { event.preventDefault(); void analyze(); }}>
            <input
              className="mono ltr"
              dir="ltr"
              value={pageUrl}
              onChange={(event) => setPageUrl(event.currentTarget.value)}
              placeholder="https://example.com"
              aria-label="آدرس سایت"
              disabled={status === 'loading'}
            />
            <Button type="submit" disabled={status === 'loading'}>{status === 'loading' ? 'در حال تحلیل...' : 'شروع تحلیل'}</Button>
          </form>
        )}
        {section === 'audit' && (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-[var(--lens-muted)]">گزینه‌های پیشرفته</summary>
            <label className="mt-2 block">
              متن robots.txt
              <textarea className="mt-1 w-full rounded border p-2" dir="ltr" rows={3} maxLength={512000} disabled={status === 'loading'} value={robotsText} onChange={(event) => setRobotsText(event.currentTarget.value)} />
            </label>
            <label className="mt-2 block">
              XML نقشه سایت
              <textarea className="mt-1 w-full rounded border p-2" dir="ltr" rows={3} maxLength={1000000} disabled={status === 'loading'} value={sitemapText} onChange={(event) => setSitemapText(event.currentTarget.value)} />
            </label>
          </details>
        )}
        {result && section === 'audit' && <p className="mono ltr mt-2 truncate text-left text-xs text-[var(--lens-muted)]">{result.url}</p>}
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
            {more === 'ai' && <AiTab />}
            {more === 'benchmark' && <Suspense fallback={<Spinner label="در حال بارگذاری..." />}><BenchmarkTab current={result} /></Suspense>}
            {more === 'diagnostics' && <Suspense fallback={<Spinner label="در حال بارگذاری..." />}><DiagnosticsTab page={result?.url ?? pageUrl} /></Suspense>}
            {more === 'site-audit' && <Suspense fallback={<Spinner label="در حال بارگذاری..." />}><SiteAuditTab initialUrl={result?.url ?? pageUrl} autoSave={settings.autoSaveReports} /></Suspense>}
            {more === 'visibility' && (result ? (
              <Suspense fallback={<Spinner label="در حال بارگذاری..." />}>
                <VisibilityPanel key={result.id} report={result} onUpdate={updateReport} />
              </Suspense>
            ) : <EmptyState title="ابتدا صفحه را تحلیل کنید" description="داده‌های دیده‌شدن بعد از تحلیل صفحه در دسترس است." />)}
          </div>
        )}
        {section === 'audit' && (
          <>
            {status === 'loading' && <Spinner label="در حال بررسی صفحه..." />}
            {status === 'error' && <ErrorState message={error ?? 'تحلیل انجام نشد.'} onRetry={() => void analyze()} />}
            {status === 'idle' && (
              <EmptyState title="آدرس را وارد کنید" description="با یک کلیک، امتیاز سئوی فنی، محتوا و GEO را ببینید." />
            )}
            {status === 'success' && result && (
              <div className="space-y-4">
                <OverviewTab showDetails={showDetails} onSaveWeights={(weights) => updateReport((current) =>
                  current.evidenceReport ? { ...current, readinessProfile: { criteriaVersion: current.evidenceReport.criteriaVersion, weights } } : current)} />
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
                        <TechnicalTab onExplain={explainIssue} />
                        <details>
                          <summary className="cursor-pointer text-sm font-semibold">ابزارهای پیشرفته فنی</summary>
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
                            <SchemaPanel key={`schema-${result.id}`} result={result}
                              onSave={(schemaVocabulary) => updateReport((current) => ({ ...current, schemaVocabulary }))} />
                            <PerformancePanel key={result.id} url={result.url} reports={result.performanceReports ?? []} onResult={(report) =>
                              updateReport((current) => ({ ...current,
                                performanceReports: [...(current.performanceReports ?? []).filter((entry) => entry.strategy !== report.strategy
                                  || (entry.provider ?? 'pagespeed') !== (report.provider ?? 'pagespeed')), report],
                              }))} />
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
                    {(detail === 'content' || detail === 'geo') && (
                      <Suspense fallback={<Spinner label="در حال بارگذاری..." />}>
                        <SemanticPanel key={result.id} result={result} settings={settings.ai} limit={settings.aiContextLimit}
                          onResult={async (semanticReport) => {
                            const { attachSemanticEvidence } = await import('@/engines/v2/semantic-evidence');
                            await updateReport((current) => ({ ...current, semanticReport,
                              ...(current.evidenceReport ? { evidenceReport: attachSemanticEvidence(current.evidenceReport, semanticReport) } : {}),
                            }));
                          }} />
                      </Suspense>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {aiExplaining && <Spinner label="در حال دریافت توضیح..." />}
        {aiError && <div className="mt-3"><Notice tone="error">{aiError}</Notice></div>}
        {aiExplanation && (
          <Card className="mt-4">
            <h4 className="mb-2 font-bold">توضیح</h4>
            <pre className="whitespace-pre-wrap text-sm" dir="auto">{typeof aiExplanation.structured === 'object' && aiExplanation.structured ? JSON.stringify(aiExplanation.structured, null, 2) : aiExplanation.content}</pre>
            <Button variant="ghost" className="mt-2 text-xs" onClick={() => setAiExplanation(null)}>بستن</Button>
          </Card>
        )}
      </main>
    </div>
  );
}
