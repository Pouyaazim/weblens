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
import { Spinner, EmptyState, ErrorState } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';

const VisibilityPanel = lazy(() => import('@/features/dashboard/VisibilityPanel').then((module) => ({ default: module.VisibilityPanel })));
const SemanticPanel = lazy(() => import('@/features/content-intelligence/SemanticPanel').then((module) => ({ default: module.SemanticPanel })));
const BenchmarkTab = lazy(() => import('@/features/reports/BenchmarkTab').then((module) => ({ default: module.BenchmarkTab })));
const DiagnosticsTab = lazy(() => import('@/features/dashboard/DiagnosticsTab').then((module) => ({ default: module.DiagnosticsTab })));
const SiteAuditTab = lazy(() => import('@/features/technical-seo/SiteAuditTab').then((module) => ({ default: module.SiteAuditTab })));

type TabId = 'overview' | 'audit' | 'site-audit' | 'technical' | 'content' | 'geo' | 'visibility' | 'ai' | 'reports' | 'settings' | 'benchmark' | 'diagnostics';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'نمای کلی' },
  { id: 'audit', label: 'بازبینی' },
  { id: 'site-audit', label: 'Audit سایت' },
  { id: 'technical', label: 'سئوی فنی' },
  { id: 'content', label: 'تحلیل محتوا' },
  { id: 'geo', label: 'تحلیل GEO' },
  { id: 'visibility', label: 'دیده‌شدن' },
  { id: 'ai', label: 'دستیار هوشمند' },
  { id: 'reports', label: 'گزارش‌ها' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'diagnostics', label: 'اتصال‌ها' },
  { id: 'settings', label: 'تنظیمات' },
];

export default function App() {
  const [tab, setTab] = useState<TabId>('overview');
  const { status, result, error, setLoading, setResult, setError } = useAnalysisStore();
  const { settings, loaded, load } = useSettingsStore();
  const [aiExplanation, setAiExplanation] = useState<AiResult | null>(null);
  const [aiExplaining, setAiExplaining] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [robotsText, setRobotsText] = useState('');
  const [sitemapText, setSitemapText] = useState('');
  const [stage, setStage] = useState('آماده‌سازی');

  useEffect(() => { void load(); }, [load]);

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
    setStage('استخراج داده صفحه');
    setLoading();
    setAiExplanation(null);
    setAiError(null);
    setStorageError(false);
    try {
      const response = (await browser.runtime.sendMessage({ type: 'weblens:extract-page' })) as
        | { ok: true; data: import('@/types/page').PageData }
        | { ok: false; error: string };
      if (!response?.ok) {
        setError(response?.error || 'پاسخی از افزونه دریافت نشد. صفحه را رفرش کنید.');
        return;
      }
      const analysis = analyzePage(response.data, robotsText || undefined, sitemapText || undefined);
      setRobotsText('');
      setSitemapText('');
      setStage('اجرای موتورهای تحلیل و اولویت‌بندی یافته‌ها');
      // اجازه می‌دهیم UI مرحلهٔ جاری را رندر کند؛ خود تحلیل قطعی و همگام است.
      await new Promise((resolve) => setTimeout(resolve, 0));

      setStage('ساخت گزارش');
      setResult(analysis);
      if (settings.autoSaveReports) {
        await saveReport(analysis).catch(() => setStorageError(true));
      }
      setTab('overview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطای نامشخص در تحلیل صفحه');
    }
  }, [setLoading, setResult, setError, settings.autoSaveReports, robotsText, sitemapText]);

  const explainIssue = useCallback(async (check: CheckResult) => {
    setAiExplaining(true);
    setAiError(null);
    try {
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
      setAiError(e instanceof AiError ? e.message : 'خطا در ارتباط با AI');
    } finally {
      setAiExplaining(false);
    }
  }, [settings.ai, settings.aiContextLimit, result]);

  if (!loaded) return <Spinner label="در حال بارگذاری..." />;
  const probeLinks = result && tab === 'technical' ? collectProbeLinks(result.page) : null;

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
        {storageError && <p role="alert" className="mb-2 text-xs text-red-600">تحلیل انجام شد. ذخیرهٔ خودکار گزارش در تاریخچه ممکن نشد.</p>}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="lens-brand"><span aria-hidden="true" className="lens-mark" />WebLens</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">تحلیل سئو، محتوا و آمادگی GEO</p>
          </div>
          <Button onClick={analyze} disabled={status === 'loading'} className="shrink-0">
            {status === 'loading' ? 'در حال تحلیل...' : 'تحلیل صفحه'}
          </Button>
        </div>
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer">ورودی اختیاری robots.txt و Sitemap</summary>
          <label className="mt-2 block">
            متن robots.txt همین سایت را وارد کنید و تحلیل صفحه را بزنید.
            <textarea
              className="mt-1 w-full rounded border p-2"
              dir="ltr"
              rows={4}
              maxLength={512000}
              disabled={status === 'loading'}
              value={robotsText}
              onChange={(event) => setRobotsText(event.currentTarget.value)}
            />
          </label>
          <label className="mt-2 block">
            XML نقشه سایت برای بررسی عضویت URL
            <textarea
              className="mt-1 w-full rounded border p-2"
              dir="ltr"
              rows={4}
              maxLength={1000000}
              disabled={status === 'loading'}
              value={sitemapText}
              onChange={(event) => setSitemapText(event.currentTarget.value)}
            />
          </label>
        </details>
        {result && (
          <p className="mono ltr mt-2 truncate text-left text-[11px] text-muted/90">{result.url}</p>
        )}
      </header>

      <nav className="lens-nav" aria-label="بخش‌های WebLens" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className="lens-nav-item"
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="lens-main">
        {tab === 'settings' && <SettingsTab />}
        {tab === 'reports' && <ReportsTab />}
        {tab === 'ai' && <AiTab />}
        {tab === 'benchmark' && <Suspense fallback={<Spinner label="در حال بارگذاری Benchmark..." />}><BenchmarkTab current={result} /></Suspense>}
        {tab === 'diagnostics' && <Suspense fallback={<Spinner label="در حال بارگذاری اتصال‌ها..." />}><DiagnosticsTab page={result?.url ?? ''} /></Suspense>}
        {tab === 'site-audit' && <Suspense fallback={<Spinner label="در حال بارگذاری Audit سایت..." />}><SiteAuditTab initialUrl={result?.url ?? ''} autoSave={settings.autoSaveReports} /></Suspense>}
        {tab !== 'settings' && tab !== 'reports' && tab !== 'ai' && tab !== 'benchmark' && tab !== 'diagnostics' && tab !== 'site-audit' && (
          <>
            {status === 'loading' && <Spinner label={`${stage}...`} />}
            {status === 'error' && <ErrorState message={error ?? 'خطای نامشخص'} onRetry={analyze} />}
            {status === 'idle' && (
              <EmptyState
                title="هنوز تحلیلی انجام نشده است"
                description="برای شروع، روی «تحلیل صفحه» کلیک کنید. تحلیل فنی، محتوا و GEO بدون نیاز به هوش مصنوعی انجام می‌شود."
                action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={analyze}>تحلیل صفحه جاری</Button><Button variant="secondary" onClick={() => setTab('site-audit')}>Audit سایت</Button></div>}
              />
            )}
            {status === 'success' && result && (
              <>
                {tab === 'overview' && <OverviewTab onSaveWeights={(weights) => updateReport((current) =>
                  current.evidenceReport ? { ...current, readinessProfile: { criteriaVersion: current.evidenceReport.criteriaVersion, weights } } : current)} />}
                {tab === 'audit' && <AuditTab />}
                {tab === 'visibility' && <Suspense fallback={<Spinner label="در حال بارگذاری دیده‌شدن..." />}>
                  <VisibilityPanel key={result.id} report={result} onUpdate={updateReport} />
                </Suspense>}
                {tab === 'technical' && (
                  <>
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
                    <TechnicalTab onExplain={explainIssue} />
                  </>
                )}
                {tab === 'content' && <ContentTab />}
                {tab === 'geo' && <GeoTab />}
                {(tab === 'content' || tab === 'geo') && (
                  <Suspense fallback={<Spinner label="در حال بارگذاری تحلیل معنایی..." />}>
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
          </>
        )}

        {aiExplaining && <Spinner label="در حال دریافت توضیح از AI..." />}
        {aiError && (
          <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300" role="alert">
            {aiError}
          </div>
        )}
        {aiExplanation && (
          <Card className="mt-4">
            <h4 className="mb-2 font-extrabold">توضیح هوش مصنوعی</h4>
            <pre className="whitespace-pre-wrap text-sm leading-7" dir="auto">
              {aiExplanation.structured ? JSON.stringify(aiExplanation.structured, null, 2) : aiExplanation.content}
            </pre>
            <Button variant="ghost" className="mt-2 text-xs" onClick={() => setAiExplanation(null)}>بستن</Button>
          </Card>
        )}
      </main>
    </div>
  );
}
