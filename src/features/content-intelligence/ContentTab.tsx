import { useState } from 'react';
import { useAnalysisStore } from '@/stores/analysis';
import { useSettingsStore } from '@/stores/settings';
import { runAiRequest } from '@/services/ai/client';
import { buildPageContext } from '@/services/ai/context';
import { AiError } from '@/types/ai';
import type { AiResult } from '@/types/ai';
import { IssueCard } from '@/components/shared/IssueCard';
import { EmptyState } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Chip, ConfidenceBadge } from '@/components/shared/Badges';
import { formatNumberFa } from '@/utils/format';
import { INTENT_FA } from '@/engines/content/intelligence';
import { ensureServiceAccess } from '@/services/permissions';

function Metric({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-xl bg-paper/80 p-2.5 text-center dark:bg-slate-800/50">
      <div className="text-lg font-black tabular-nums">{value}</div>
      <div className="mt-0.5 text-[11px] text-muted">{label}</div>
    </div>
  );
}

export function ContentTab() {
  const { result } = useAnalysisStore();
  const { settings } = useSettingsStore();
  const [aiResult, setAiResult] = useState<AiResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  if (!result) return null;
  const checks = result.checks.filter((c) => c.category === 'content');
  const page = result.page;
  const content = result.insight.content;
  const metrics = content.metrics;
  const canUseAi = settings.ai.enabled && Boolean(settings.ai.apiKey);

  async function refineIntent() {
    setAiLoading(true);
    setAiError(null);
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setAiError(access.error);
        return;
      }
      const context = buildPageContext(result!, {
        limit: settings.aiContextLimit,
        includePageText: true,
      });
      const res = await runAiRequest(
        settings.ai,
        { task: 'analyze-intent', payload: context.fields, meta: { truncated: context.truncated, approxInputTokens: context.approxTokens } },
        settings.aiContextLimit,
      );
      setAiResult(res);
    } catch (e) {
      setAiError(e instanceof AiError ? e.message : 'خطا در ارتباط با AI');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="wl-rise space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-extrabold">Intent صفحه</h3>
            <p className="mt-1 text-sm">
              <span className="font-bold">{INTENT_FA[content.intent.primary]}</span>
              {content.intent.secondary.length > 0 && (
                <span className="text-muted"> · ثانویه: {content.intent.secondary.map((i) => INTENT_FA[i]).join('، ')}</span>
              )}
            </p>
          </div>
          <ConfidenceBadge confidence={content.intent.confidence} />
        </div>
        <ul className="mt-2 space-y-1 rounded-xl bg-paper/70 p-2.5 text-xs leading-6 dark:bg-slate-800/40">
          {content.intent.evidence.map((e) => <li key={e}>• {e}</li>)}
        </ul>
        <p className="mt-2 text-[11px] leading-6 text-muted">{content.intent.limitations[0]}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" className="text-xs" disabled={!canUseAi || aiLoading} onClick={() => void refineIntent()}>
            {aiLoading ? 'در حال تحلیل...' : 'بازبینی Intent با AI'}
          </Button>
          {!canUseAi && <span className="self-center text-[11px] text-muted">برای این قابلیت، AI را در تنظیمات فعال کنید.</span>}
        </div>
        {aiError && <p className="mt-2 text-xs text-red-600" role="alert">{aiError}</p>}
        {aiResult?.truncated && (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
            متن صفحه به‌دلیل محدودیت Context بریده شد؛ این بازبینی بخشی از محتوا را پوشش نمی‌دهد.
          </p>
        )}
        {aiResult?.validationError && (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800 dark:bg-amber-900/20 dark:text-amber-300" role="status">
            {aiResult.validationError}
          </p>
        )}
        {aiResult && (
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-6 dark:bg-slate-800/50" dir="auto">
            {aiResult.structured ? JSON.stringify(aiResult.structured, null, 2) : aiResult.content}
          </pre>
        )}
      </Card>

      <Card>
        <h3 className="mb-2 font-bold">آمار محتوایی صفحه</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric value={formatNumberFa(page.wordCount)} label="کلمه" />
          <Metric value={formatNumberFa(page.paragraphs.length)} label="پاراگراف" />
          <Metric value={formatNumberFa(page.headings.length)} label="هدینگ" />
          <Metric value={formatNumberFa(metrics.questionCount)} label="پرسش" />
          <Metric value={`${Math.round(metrics.uniqueWordRatio * 100)}٪`} label="تنوع واژگان" />
          <Metric value={`${Math.round(metrics.specificSentenceRatio * 100)}٪`} label="جملهٔ مشخص" />
          <Metric value={`${Math.round(metrics.redundancyRatio * 100)}٪`} label="تکرار جمله" />
          <Metric value={`${metrics.averageSentenceWords}`} label="میانگین کلمه/جمله" />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Chip tone={metrics.hasAuthor ? 'good' : 'warn'}>نویسنده: {metrics.hasAuthor ? 'مشخص' : 'نامشخص'}</Chip>
          <Chip tone={metrics.hasDates ? 'good' : 'warn'}>تاریخ: {metrics.hasDates ? 'مشخص' : 'نامشخص'}</Chip>
          <Chip>ارجاع خارجی: {metrics.externalReferenceCount}</Chip>
          <Chip>لینک داخلی: {metrics.internalReferenceCount}</Chip>
          <Chip>{metrics.hasTables ? 'جدول دارد' : 'بدون جدول'} · {metrics.hasLists ? 'لیست دارد' : 'بدون لیست'}</Chip>
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 font-bold">موجودیت‌ها</h3>
        {content.entities.length === 0 ? (
          <p className="text-sm text-muted">موجودیت مشخصی شناسایی نشد.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {content.entities.map((e) => (
              <span key={`${e.name}-${e.source}`} className="rounded-xl bg-paper/80 px-2.5 py-1 text-xs dark:bg-slate-800/50">
                <span className="font-bold">{e.name}</span>
                <span className="text-muted"> · {e.kind} · {e.mentions} اشاره · {e.source === 'schema' ? 'Schema' : e.source === 'heading' ? 'هدینگ' : 'متن'}</span>
              </span>
            ))}
          </div>
        )}
      </Card>

      {(content.strengths.length > 0 || content.gaps.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {content.strengths.length > 0 && (
            <Card>
              <h3 className="mb-1 font-bold text-teal-deep dark:text-sea">نقاط قوت</h3>
              <ul className="list-disc space-y-1 pr-4 text-xs leading-6">
                {content.strengths.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </Card>
          )}
          {content.gaps.length > 0 && (
            <Card>
              <h3 className="mb-1 font-bold text-amber-700 dark:text-amber-300">شکاف‌های محتوایی</h3>
              <ul className="list-disc space-y-1 pr-4 text-xs leading-6">
                {content.gaps.map((g) => <li key={g}>{g}</li>)}
              </ul>
            </Card>
          )}
        </div>
      )}

      {checks.length === 0 ? <EmptyState title="بررسی‌ای وجود ندارد" /> : (
        <div className="space-y-2">
          {checks.map((c) => <IssueCard key={c.id} check={c} />)}
        </div>
      )}
    </div>
  );
}
