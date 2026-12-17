import { useAnalysisStore } from '@/stores/analysis';
import { IssueCard } from '@/components/shared/IssueCard';
import { EmptyState } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { Chip, ConfidenceBadge } from '@/components/shared/Badges';
import { formatNumberFa } from '@/utils/format';
import { INTENT_FA } from '@/engines/content/intelligence';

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

  if (!result) return null;
  const checks = result.checks.filter((c) => c.category === 'content');
  const page = result.page;
  const content = result.insight.content;
  const metrics = content.metrics;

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
