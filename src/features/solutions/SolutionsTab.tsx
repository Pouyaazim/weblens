import { useEffect, useMemo, useState } from 'react';
import type { AnalysisResult, Category, Severity } from '@/types/analysis';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { SeverityBadge } from '@/components/shared/Badges';
import { SEVERITY_LABELS_FA } from '@/constants/severities';
import { cloudConfig, cloudPost } from '@/services/cloud/api';
import { ingestAnalysis } from '@/services/cloud/ingest';
import { groupSolutionIssues, solutionContext, type SolutionGroup } from '@/services/solutions/groups';

interface SolutionItem {
  label: string;
  current: string;
  suggested: string;
  reason: string;
  code?: string;
  imageUrl?: string;
  pageUrl?: string;
  fileName?: string;
  unavailable?: boolean;
}

interface SolutionResult {
  summary?: string;
  diagnosis?: string;
  importance?: string;
  impact?: string;
  items?: SolutionItem[];
  steps?: string[];
  verification?: string[];
  warnings?: string[];
  limits?: string[];
}

interface StoredSolution {
  check_id: string;
  status: string;
  result?: SolutionResult;
  created_at?: string;
}

const CATEGORY_FA: Record<Category, string> = {
  'technical-seo': 'سئوی فنی',
  content: 'محتوا',
  geo: 'GEO',
  metadata: 'متادیتا',
};

const SEVERITY_OPTIONS: Array<Severity | 'all'> = ['all', 'critical', 'high', 'medium', 'low'];
const FETCH_COPY = /میزبان تصویر|تصویر برای تحلیل|دریافت یا بررسی|دریافت یا تحلیل|بدون دیدن تصویر|دسترسی میزبان به تصویر|متن جایگزین ساختگی|Alt ساختگی|تصویر دریافت/;

function visibleText(value?: string) {
  const text = value?.trim() ?? '';
  return text && !FETCH_COPY.test(text) ? text : '';
}

function usableResult(result?: SolutionResult) {
  if (!result) return false;
  const items = (result.items ?? []).filter((item) => visibleText(item.suggested) || item.code);
  return Boolean(items.length || visibleText(result.diagnosis) || visibleText(result.summary));
}

function displayCurrent(value: string) {
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    const path = new URL(value).pathname.split('/').filter(Boolean).pop();
    return path || value;
  } catch {
    return value;
  }
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

function ChipFilter({ value, onChange, options, label }: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  label: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold text-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            className="lens-chip-choice"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ImagePreview({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      className="mb-3 max-h-32 w-full rounded-xl bg-surface object-contain"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      className="px-3 py-1.5 text-xs"
      onClick={() => {
        void copyText(value).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        });
      }}
    >
      {copied ? 'کپی شد' : label}
    </Button>
  );
}

function SolutionCard({ result, group, stored, onStored }: {
  result: AnalysisResult;
  group: SolutionGroup;
  stored?: StoredSolution;
  onStored: (solution: StoredSolution) => void;
}) {
  const ready = usableResult(stored?.result);
  const [open, setOpen] = useState(ready);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(ready ? 'پیشنهاد آماده است' : 'آماده اجرا');
  const [error, setError] = useState('');

  useEffect(() => {
    if (usableResult(stored?.result)) {
      setOpen(true);
      setStatus('پیشنهاد آماده است');
    }
  }, [stored?.created_at, stored?.result]);

  async function run(force: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('در حال خواندن همین صفحه');
    try {
      await ingestAnalysis(result, result.analyzedAt);
      setStatus('در حال ساخت پیشنهاد');
      const response = await cloudPost('run', {
        analysisId: result.id,
        checkId: group.checkId,
        context: solutionContext(result, group),
        force,
      });
      const solution = response.solution as StoredSolution;
      onStored(solution);
      setOpen(true);
      setStatus(usableResult(solution.result) ? 'پیشنهاد آماده است' : 'پیشنهاد کامل نشد');
      if (!usableResult(solution.result)) setError('پیشنهاد قابل استفاده‌ای ساخته نشد. دوباره اجرا کنید.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'اجرای راهکار انجام نشد.';
      setError(message);
      setStatus(message.includes('ظرفیت رایگان') ? 'ظرفیت موقتاً تکمیل شده' : 'اجرا انجام نشد');
    } finally {
      setBusy(false);
    }
  }

  const details = ready ? stored?.result : undefined;
  const items = (details?.items ?? []).filter((item) => visibleText(item.suggested) || item.code || visibleText(item.reason));
  const diagnosis = visibleText(details?.diagnosis) || visibleText(details?.summary);
  const importance = visibleText(details?.importance);
  const impact = visibleText(details?.impact);
  const steps = (details?.steps ?? []).map(visibleText).filter(Boolean);
  const verification = (details?.verification ?? []).map(visibleText).filter(Boolean);

  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold leading-6">{group.title}</h3>
          <p className="mt-1 text-xs leading-6 text-muted">{group.description}</p>
        </div>
        <SeverityBadge severity={group.severity} />
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted">
        <span className="rounded-full bg-tint px-2 py-0.5">{CATEGORY_FA[group.category]}</span>
        <span className="rounded-full bg-tint px-2 py-0.5">{group.count} مورد</span>
        <span className="rounded-full bg-tint px-2 py-0.5">{status}</span>
      </div>

      {group.current && (
        <div className="rounded-xl bg-tint px-3 py-2">
          <p className="text-[11px] font-bold text-muted">وضعیت فعلی</p>
          <p className="mt-1 break-words text-xs leading-6">{displayCurrent(group.current)}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button className="min-w-24" disabled={busy || !cloudConfig().ready} onClick={() => void run(Boolean(stored?.result))}>
          {busy ? 'در حال ساخت...' : ready ? 'پیشنهاد تازه' : 'دریافت پیشنهاد'}
        </Button>
        {error && !busy && (
          <Button variant="secondary" disabled={!cloudConfig().ready} onClick={() => void run(true)}>تلاش مجدد</Button>
        )}
        {ready && (
          <Button variant="ghost" onClick={() => setOpen((value) => !value)}>{open ? 'بستن پاسخ' : 'نمایش پاسخ'}</Button>
        )}
      </div>

      {!cloudConfig().ready && <p className="text-xs text-muted">برای ساخت پیشنهاد، اتصال سرور وب‌لنز باید تنظیم شود.</p>}
      {busy && <p className="text-xs leading-6 text-muted">{status}. این کار فقط با کلیک شما انجام می‌شود.</p>}
      {error && <p role="alert" className="text-xs leading-6 text-bad">{error}</p>}

      {open && details && (
        <div className="space-y-3 border-t border-line pt-3">
          {items.map((item, index) => {
            const suggested = visibleText(item.suggested);
            const reason = visibleText(item.reason);
            return (
              <article key={`${item.label}-${index}`} className="rounded-2xl border border-line bg-tint p-3">
                {item.imageUrl && /^https?:\/\//i.test(item.imageUrl) && (
                  <ImagePreview src={item.imageUrl} alt={suggested || item.fileName || ''} />
                )}
                <p className="text-[11px] font-bold text-muted">{item.label || `مورد ${index + 1}`}</p>
                {item.current && <p className="mt-1 break-words text-xs leading-6 text-muted">اکنون: {displayCurrent(item.current)}</p>}
                {suggested && (
                  <div className="mt-2 rounded-xl bg-surface px-3 py-2">
                    <p className="text-[11px] font-bold text-accent">پیشنهاد قابل استفاده</p>
                    <p className="mt-1 text-sm leading-7">{suggested}</p>
                  </div>
                )}
                {reason && <p className="mt-2 text-xs leading-6 text-muted">{reason}</p>}
                {item.code && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-bold text-accent">کد آماده</summary>
                    <pre className="mono mt-2 overflow-x-auto whitespace-pre-wrap rounded-xl bg-surface p-2 text-[11px] leading-6" dir="auto">{item.code}</pre>
                  </details>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggested && <CopyButton value={suggested} label="کپی پیشنهاد" />}
                  {item.code && <CopyButton value={item.code} label="کپی کد" />}
                </div>
              </article>
            );
          })}

          {diagnosis && (
            <div>
              <p className="text-xs font-extrabold">چرا این پیشنهاد</p>
              <p className="mt-1 text-xs leading-6">{diagnosis}</p>
              {importance && <p className="mt-1 text-xs leading-6 text-muted">{importance}</p>}
              {impact && <p className="mt-1 text-xs leading-6 text-muted">{impact}</p>}
            </div>
          )}

          {steps.length > 0 && (
            <div>
              <p className="text-xs font-extrabold">مراحل انجام</p>
              <ol className="mt-1 list-decimal space-y-1 pr-4 text-xs leading-6">
                {steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
          )}

          {verification.length > 0 && (
            <div>
              <p className="text-xs font-extrabold">بعد از اصلاح این را ببینید</p>
              <ul className="mt-1 space-y-1 text-xs leading-6">
                {verification.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function newerSolution(current: StoredSolution | undefined, incoming: StoredSolution): StoredSolution {
  if (!current?.created_at || !incoming.created_at) return incoming.result ? incoming : current ?? incoming;
  return incoming.created_at >= current.created_at ? incoming : current;
}

export function SolutionsTab({ result }: { result: AnalysisResult }) {
  const groups = useMemo(() => groupSolutionIssues(result), [result]);
  const [stored, setStored] = useState<Record<string, StoredSolution>>({});
  const [category, setCategory] = useState<'all' | Category>('all');
  const [severity, setSeverity] = useState<'all' | Severity>('all');

  useEffect(() => {
    let cancelled = false;
    const localKey = `weblens.solutions.${result.id}`;
    void chromeStorageGet(localKey).then((local) => {
      if (!cancelled && local) setStored(local);
    });
    if (!cloudConfig().ready) return () => { cancelled = true; };
    void ingestAnalysis(result, result.analyzedAt)
      .catch(() => undefined)
      .then(() => cloudPost('solutions', { analysisId: result.id }))
      .then((response) => {
      if (cancelled) return;
      const rows = Array.isArray(response.solutions) ? response.solutions as StoredSolution[] : [];
      setStored((current) => {
        const next = { ...current };
        for (const row of rows) {
          if (!usableResult(row.result)) continue;
          next[row.check_id] = newerSolution(next[row.check_id], row);
        }
        void chromeStorageSet(localKey, next);
        return next;
      });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [result]);

  function remember(solution: StoredSolution) {
    setStored((current) => {
      const next = { ...current, [solution.check_id]: solution };
      void chromeStorageSet(`weblens.solutions.${result.id}`, next);
      return next;
    });
  }

  const visible = groups.filter((group) => (category === 'all' || group.category === category) && (severity === 'all' || group.severity === severity));
  const done = groups.filter((group) => usableResult(stored[group.checkId]?.result)).length;

  if (!groups.length) {
    return <EmptyState title="مشکلی برای راهکار پیدا نشد" description="در این صفحه مورد قابل اقدامی ثبت نشده است." />;
  }

  return (
    <div className="space-y-3">
      <Card className="space-y-3">
        <div>
          <h2 className="text-sm font-extrabold">راهکار همین صفحه</h2>
          <p className="mt-1 text-xs leading-6 text-muted">هر پیشنهاد از موضوع، عنوان بخش و متن همین صفحه ساخته می‌شود. تا وقتی اجرا نکنید، درخواستی فرستاده نمی‌شود.</p>
          <p className="mt-2 break-words text-xs font-bold">{result.page.title || result.url}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-tint px-2 py-2">
            <p className="text-sm font-extrabold">{groups.length}</p>
            <p className="text-[11px] text-muted">مورد</p>
          </div>
          <div className="rounded-xl bg-tint px-2 py-2">
            <p className="text-sm font-extrabold">{done}</p>
            <p className="text-[11px] text-muted">آماده</p>
          </div>
          <div className="rounded-xl bg-tint px-2 py-2">
            <p className="text-sm font-extrabold">{groups.length - done}</p>
            <p className="text-[11px] text-muted">مانده</p>
          </div>
        </div>
        <ChipFilter
          label="دسته"
          value={category}
          onChange={(value) => setCategory(value as 'all' | Category)}
          options={[{ value: 'all', label: 'همه' }, ...Object.entries(CATEGORY_FA).map(([value, label]) => ({ value, label }))]}
        />
        <ChipFilter
          label="اهمیت"
          value={severity}
          onChange={(value) => setSeverity(value as 'all' | Severity)}
          options={SEVERITY_OPTIONS.map((value) => ({ value, label: value === 'all' ? 'همه' : SEVERITY_LABELS_FA[value] }))}
        />
      </Card>
      {!visible.length && <EmptyState title="کارتی با این فیلتر پیدا نشد" description="دسته یا اهمیت را تغییر دهید." />}
      {visible.map((group) => (
        <SolutionCard key={group.checkId} result={result} group={group} stored={stored[group.checkId]} onStored={remember} />
      ))}
    </div>
  );
}

async function chromeStorageGet(key: string): Promise<Record<string, StoredSolution> | null> {
  const { browser } = await import('wxt/browser');
  const stored = await browser.storage.local.get(key);
  const value = stored[key];
  return value && typeof value === 'object' ? value as Record<string, StoredSolution> : null;
}

async function chromeStorageSet(key: string, value: Record<string, StoredSolution>) {
  const { browser } = await import('wxt/browser');
  await browser.storage.local.set({ [key]: value });
}
