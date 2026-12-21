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

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

function FilterSelect({ value, onChange, options, label }: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  label: string;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted">
      <span className="whitespace-nowrap">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink"
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      className="text-xs"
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
  const [open, setOpen] = useState(Boolean(stored?.result));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(stored?.result ? 'تکمیل‌شده' : 'آماده اجرا');
  const [error, setError] = useState('');

  useEffect(() => {
    if (stored?.result) {
      setOpen(true);
      setStatus('تکمیل‌شده');
    }
  }, [stored?.created_at, stored?.result]);

  async function run(force: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('در حال جمع‌آوری اطلاعات');
    try {
      await ingestAnalysis(result, result.analyzedAt);
      setStatus('در حال تحلیل');
      const response = await cloudPost('run', {
        analysisId: result.id,
        checkId: group.checkId,
        context: solutionContext(result, group),
        force,
      });
      setStatus('در حال آماده‌سازی نتیجه');
      const solution = response.solution as StoredSolution;
      onStored(solution);
      setOpen(true);
      setStatus('تکمیل‌شده');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'اجرای راهکار انجام نشد.';
      setError(message);
      setStatus(message.includes('ظرفیت رایگان') ? 'ظرفیت موقتاً تکمیل شده' : 'خطا');
    } finally {
      setBusy(false);
    }
  }

  const items = stored?.result?.items ?? [];
  const details = stored?.result;

  return (
    <Card>
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">{group.title}</h3>
            <p className="mt-1 text-xs leading-6 text-muted">{group.description}</p>
          </div>
          <SeverityBadge severity={group.severity} />
        </div>
        <p className="text-[11px] text-muted">{CATEGORY_FA[group.category]} · {group.count} مورد · {status}</p>
        {group.current && <p className="break-words text-xs leading-6"><b>مقدار فعلی: </b>{group.current}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !cloudConfig().ready} onClick={() => void run(Boolean(stored?.result))}>
            {busy ? 'در حال اجرا...' : stored?.result ? 'اجرای دوباره' : 'اجرا'}
          </Button>
          {error && !busy && (
            <Button variant="secondary" disabled={!cloudConfig().ready} onClick={() => void run(Boolean(stored?.result))}>تلاش مجدد</Button>
          )}
          {stored?.result && (
            <Button variant="secondary" onClick={() => setOpen((value) => !value)}>{open ? 'بستن جزئیات' : 'نمایش جزئیات'}</Button>
          )}
        </div>
        {!cloudConfig().ready && <p className="text-xs text-muted">برای اجرای راهکار، اتصال سرور وب‌لنز باید تنظیم شود.</p>}
        {error && <p role="alert" className="text-xs text-bad">{error}</p>}
        {stored?.created_at && <p className="text-[11px] text-muted">آخرین اجرا: {new Date(stored.created_at).toLocaleString('fa-IR')}</p>}
        {open && details && (
          <div className="space-y-2 border-t border-line pt-2">
            {details.diagnosis && <p className="text-xs leading-6"><b>تشخیص: </b>{details.diagnosis}</p>}
            {details.importance && <p className="text-xs leading-6"><b>اهمیت: </b>{details.importance}</p>}
            {details.impact && <p className="text-xs leading-6"><b>تأثیر: </b>{details.impact}</p>}
            {details.summary && <p className="text-xs leading-6">{details.summary}</p>}
            {items.map((item, index) => (
              <div key={`${item.label}-${index}`} className="rounded-xl bg-tint p-2.5 text-xs leading-6">
                {item.imageUrl && /^https?:\/\//i.test(item.imageUrl) && (
                  <img src={item.imageUrl} alt="" className="mb-2 max-h-28 rounded-lg object-contain" referrerPolicy="no-referrer" />
                )}
                {item.imageUrl && <p className="break-all text-muted" dir="ltr">{item.fileName || item.imageUrl}</p>}
                {item.pageUrl && <p className="break-all" dir="ltr">{item.pageUrl}</p>}
                {item.current && <p><b>مقدار فعلی: </b>{item.current}</p>}
                {item.unavailable ? <p>{item.reason || 'این مورد قابل تحلیل نبود.'}</p> : item.suggested && <p><b>پیشنهاد: </b>{item.suggested}</p>}
                {!item.unavailable && item.reason && <p className="text-muted">{item.reason}</p>}
                {item.code && <pre className="mono mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface p-2 text-[11px]" dir="ltr">{item.code}</pre>}
                <div className="mt-1 flex flex-wrap gap-2">
                  {item.suggested && <CopyButton value={item.suggested} label="کپی پیشنهاد" />}
                  {item.code && <CopyButton value={item.code} label="کپی کد" />}
                </div>
              </div>
            ))}
            {details.steps?.map((step) => <p key={step} className="text-xs leading-6">{step}</p>)}
            {details.verification?.length ? (
              <div className="space-y-1">
                <p className="text-xs font-bold">بررسی صحت اصلاح</p>
                {details.verification.map((item) => <p key={item} className="text-xs leading-6">{item}</p>)}
              </div>
            ) : null}
            {details.limits?.map((limit) => <p key={limit} className="text-xs text-muted">{limit}</p>)}
          </div>
        )}
      </div>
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
          if (!row.result) continue;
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
  const done = groups.filter((group) => stored[group.checkId]?.result).length;

  if (!groups.length) {
    return <EmptyState title="مشکلی برای راهکار پیدا نشد" description="موتور تحلیل مورد قابل اقدامی در این صفحه ثبت نکرده است." />;
  }

  return (
    <div className="space-y-3">
      <Card>
        <h2 className="text-sm font-extrabold">راهکارهای هوشمند</h2>
        <p className="mt-1 text-xs leading-6 text-muted">راهکار هر کارت از عنوان، هدینگ و متن اصلی همین صفحه ساخته می‌شود.</p>
        <p className="mt-1 break-words text-[11px] text-muted">{result.page.title || result.url}</p>
        <p className="mt-2 text-[11px] text-muted">{groups.length} قابل تحلیل · {done} تحلیل‌شده · {groups.length - done} در انتظار</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <FilterSelect
            label="دسته"
            value={category}
            onChange={(value) => setCategory(value as 'all' | Category)}
            options={[{ value: 'all', label: 'همه' }, ...Object.entries(CATEGORY_FA).map(([value, label]) => ({ value, label }))]}
          />
          <FilterSelect
            label="اهمیت"
            value={severity}
            onChange={(value) => setSeverity(value as 'all' | Severity)}
            options={SEVERITY_OPTIONS.map((value) => ({ value, label: value === 'all' ? 'همه' : SEVERITY_LABELS_FA[value] }))}
          />
        </div>
      </Card>
      {!visible.length && <EmptyState title="کارتی با این فیلتر پیدا نشد" description="دسته‌بندی یا میزان اهمیت را تغییر دهید." />}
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
