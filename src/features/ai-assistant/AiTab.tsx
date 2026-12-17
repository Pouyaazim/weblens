import { useRef, useState } from 'react';
import { useAnalysisStore } from '@/stores/analysis';
import { useSettingsStore } from '@/stores/settings';
import { runAiRequest, clearAiCache } from '@/services/ai/client';
import { buildPageContext } from '@/services/ai/context';
import { AiError, type AiTask, type AiResult } from '@/types/ai';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner, EmptyState, Notice } from '@/components/ui/States';
import { ensureServiceAccess } from '@/services/permissions';

const TASKS: Array<{ id: AiTask; label: string; description: string }> = [
  { id: 'meta-title', label: 'تولید Meta Title', description: 'پیشنهاد چند عنوان مناسب برای صفحه' },
  { id: 'meta-description', label: 'تولید Meta Description', description: 'پیشنهاد توضیحات متا برای صفحه' },
  { id: 'headings', label: 'پیشنهاد اصلاح هدینگ‌ها', description: 'بررسی و پیشنهاد ساختار بهتر هدینگ‌ها' },
  { id: 'faq', label: 'تولید FAQ', description: 'پرسش‌های متداول بر اساس محتوای صفحه' },
  { id: 'schema', label: 'پیشنهاد Schema.org', description: 'پیشنهاد داده ساختاریافته مناسب صفحه' },
  { id: 'deep-analysis', label: 'تحلیل عمیق محتوا', description: 'تحلیل جامع نقاط قوت و ضعف صفحه' },
  { id: 'geo-analysis', label: 'تحلیل GEO', description: 'بررسی آمادگی صفحه برای جست‌وجوی AI' },
  { id: 'content-structure', label: 'پیشنهاد ساختار محتوا', description: 'ساختار پیشنهادی برای بهبود محتوا' },
  { id: 'prioritized-suggestions', label: 'پیشنهادهای اولویت‌بندی‌شده', description: 'مرتب‌سازی پیشنهادها بر اساس اهمیت' },
];

export function AiTab() {
  const { result } = useAnalysisStore();
  const { settings } = useSettingsStore();
  const [loading, setLoading] = useState<AiTask | null>(null);
  const [results, setResults] = useState<Partial<Record<AiTask, AiResult>>>({});
  const [error, setError] = useState<string | null>(null);
  const [customText, setCustomText] = useState('');
  const [decisions, setDecisions] = useState<Record<string, 'approved' | 'rejected'>>({});
  const abortRef = useRef<AbortController | null>(null);

  if (!result) return <EmptyState title="هنوز تحلیلی انجام نشده است" description="ابتدا صفحه را تحلیل کنید." />;

  const ai = settings.ai;
  const canUse = ai.enabled && Boolean(ai.apiKey);

  async function runTask(task: AiTask) {
    if (loading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(task);
    setError(null);
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setError(access.error);
        return;
      }
      const context = buildPageContext(result!, {
        limit: settings.aiContextLimit,
        includePageText: true,
        extra: task === 'improve-text' && customText.trim() ? { 'متن انتخاب‌شده': customText.trim() } : undefined,
      });
      const res = await runAiRequest(
        ai,
        { task, payload: context.fields, meta: { truncated: context.truncated, approxInputTokens: context.approxTokens } },
        settings.aiContextLimit,
        controller.signal,
      );
      setResults((r) => ({ ...r, [task]: res }));
    } catch (e) {
      if (e instanceof AiError && e.code === 'aborted') {
        setError('درخواست لغو شد.');
      } else {
        setError(e instanceof AiError ? e.message : 'خطای نامشخص در ارتباط با AI');
      }
    } finally {
      abortRef.current = null;
      setLoading(null);
    }
  }

  function retry(task: AiTask) {
    clearAiCache();
    void runTask(task);
  }

  return (
    <div className="space-y-4">
      {!canUse && (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20">
          <Notice tone="warn">دستیار هوشمند خاموش است. تحلیل صفحه بدون آن کامل کار می‌کند. کلید را در تنظیمات وارد کنید.</Notice>
        </Card>
      )}

      <Card>
        <h3 className="mb-2 font-bold">بهبود متن انتخاب‌شده</h3>
        <textarea
          className="w-full rounded-lg border border-slate-300 bg-transparent p-2 text-sm dark:border-slate-600"
          rows={3}
          value={customText}
          onChange={(e) => setCustomText(e.target.value)}
          placeholder="متن موردنظر برای بهبود را اینجا وارد کنید..."
        />
        <Button className="mt-2" disabled={!canUse || loading !== null || !customText.trim()} onClick={() => void runTask('improve-text')}>
          {loading === 'improve-text' ? 'در حال پردازش...' : 'بهبود متن'}
        </Button>
      </Card>

      <div className="grid gap-2 sm:grid-cols-2">
        {TASKS.map((t) => (
          <Card key={t.id}>
            <h4 className="font-medium">{t.label}</h4>
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">{t.description}</p>
            <Button variant="secondary" className="text-xs" disabled={!canUse || loading !== null} onClick={() => void runTask(t.id)}>
              {loading === t.id ? 'در حال پردازش...' : 'اجرا'}
            </Button>
          </Card>
        ))}
      </div>

      {loading && (
        <div className="space-y-2">
          <Spinner label="در حال ارتباط با مدل AI..." />
          <Button variant="ghost" className="text-xs" onClick={() => abortRef.current?.abort()}>
            لغو درخواست
          </Button>
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300" role="alert">{error}</div>
      )}

      {(Object.values(results) as AiResult[]).map((r) => (
        <Card key={`${r.task}-${r.createdAt}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <h4 className="font-bold">{TASKS.find((t) => t.id === r.task)?.label ?? r.task}</h4>
            <span className="mono ltr text-[11px] text-slate-400">
              {r.model}
              {r.model !== r.requestedModel ? ` (جایگزین ${r.requestedModel})` : ''} · {r.latencyMs}ms
              {r.cached ? ' · cache' : ''} · ~{r.approxInputTokens} tok
            </span>
          </div>
          {r.truncated && (
            <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              متن صفحه به‌دلیل محدودیت Context بریده شد؛ این تحلیل بخشی از محتوا را پوشش نمی‌دهد. برای پوشش کامل، «حداکثر طول متن ارسالی به AI» را افزایش دهید.
            </p>
          )}
          {r.validationError && (
            <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300" role="status">
              {r.validationError}
            </p>
          )}
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-700/40" dir="auto">
            {r.structured ? JSON.stringify(r.structured, null, 2) : r.content}
          </pre>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" className="text-xs" onClick={() => navigator.clipboard.writeText(r.structured ? JSON.stringify(r.structured, null, 2) : r.content)}>
              کپی نتیجه
            </Button>
            <Button variant="ghost" className="text-xs" onClick={() => retry(r.task)}>تلاش دوباره</Button>
            <Button variant="ghost" className="text-xs text-green-600" onClick={() => setDecisions((d) => ({ ...d, [r.task]: 'approved' }))}>
              {decisions[r.task] === 'approved' ? '✓ تأیید شد' : 'تأیید پیشنهاد'}
            </Button>
            <Button variant="ghost" className="text-xs text-red-600" onClick={() => setDecisions((d) => ({ ...d, [r.task]: 'rejected' }))}>
              {decisions[r.task] === 'rejected' ? '✗ رد شد' : 'رد پیشنهاد'}
            </Button>
          </div>
          <p className="mt-1 text-xs text-slate-400">پیشنهادهای AI بدون تأیید شما روی وب‌سایت اعمال نمی‌شوند و به‌تنهایی یافتهٔ قطعی نیستند.</p>
        </Card>
      ))}
    </div>
  );
}
