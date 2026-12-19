import { useAnalysisStore } from '@/stores/analysis';
import { Card } from '@/components/ui/Card';
import { ScoreGauge, ScoreBar } from '@/components/charts/ScoreGauge';
import { SeverityBadge, Chip, ConfidenceBadge } from '@/components/shared/Badges';
import { formatDateFa, formatNumberFa } from '@/utils/format';
import type { Severity } from '@/types/analysis';
import { EvidenceReport } from './EvidenceReport';
import type { ReadinessWeights } from '@/engines/v2/scoring';
import { INTENT_FA } from '@/engines/content/intelligence';

export function OverviewTab({ onSaveWeights, showDetails = false }: { onSaveWeights?: (weights: ReadinessWeights) => Promise<void>; showDetails?: boolean }) {
  const { result } = useAnalysisStore();
  if (!result) return null;
  const { scores, summary, recommendations, actionPlan, coverage, insight, limitations } = result;
  const topRecs = recommendations.slice(0, 5);
  const severities: Severity[] = ['critical', 'high', 'medium', 'low'];
  const immediate = actionPlan.find((g) => g.key === 'immediate');

  return (
    <div className="wl-rise space-y-4">
      <Card className="overflow-hidden">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[var(--lens-teal)]">امتیاز کلی</p>
            <p className="mt-1 text-5xl font-black leading-none tracking-tight text-[var(--lens-teal)]">{scores.overall}</p>
          </div>
          <p className="text-xs leading-6 text-[var(--lens-muted)]">{formatDateFa(result.analyzedAt)}</p>
        </div>
        <ul className="lens-meter-list mt-5">
          <li>
            <span>سئوی فنی</span>
            <span className="lens-meter-track"><b className="lens-meter-fill" style={{ width: `${scores.technicalSeo}%` }} /></span>
            <strong className="tabular-nums text-[var(--lens-ink)]">{scores.technicalSeo}</strong>
          </li>
          <li>
            <span>محتوا</span>
            <span className="lens-meter-track"><b className="lens-meter-fill" style={{ width: `${scores.contentQuality}%` }} /></span>
            <strong className="tabular-nums text-[var(--lens-ink)]">{scores.contentQuality}</strong>
          </li>
          <li>
            <span>GEO</span>
            <span className="lens-meter-track"><b className="lens-meter-fill" style={{ width: `${scores.geoReadiness}%` }} /></span>
            <strong className="tabular-nums text-[var(--lens-ink)]">{scores.geoReadiness}</strong>
          </li>
        </ul>
      </Card>

      {immediate && immediate.items.length > 0 && (
        <Card>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold">اقدام فوری</h3>
            <Chip tone="bad">{immediate.items.length} مورد</Chip>
          </div>
          <ul className="space-y-1.5">
            {immediate.items.slice(0, 3).map((item) => (
              <li key={item.id} className="flex items-start gap-2 rounded-xl bg-white/5 p-2.5">
                <SeverityBadge severity={item.severity} />
                <div className="min-w-0">
                  <div className="text-sm font-bold">{item.title}</div>
                  <div className="text-xs leading-6 text-[var(--lens-muted)]">{item.action}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h3 className="mb-3 text-base font-extrabold tracking-tight">اولویت‌های اصلاح</h3>
        {topRecs.length === 0 ? (
          <p className="text-sm leading-7 text-[var(--lens-muted)]">پیشنهاد فعالی نیست؛ وضعیت صفحه خوب به نظر می‌رسد.</p>
        ) : (
          <ul className="space-y-2">
            {topRecs.map((r) => (
              <li key={r.id} className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                <SeverityBadge severity={r.severity} />
                <div className="min-w-0">
                  <div className="text-sm font-bold">{r.title}</div>
                  <div className="mt-0.5 text-xs leading-6 text-[var(--lens-muted)]">{r.action}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {showDetails && (
        <>
          {result.evidenceReport && <EvidenceReport key={result.id} report={result.evidenceReport} onSaveWeights={onSaveWeights}
            weights={result.readinessProfile?.criteriaVersion === result.evidenceReport.criteriaVersion ? result.readinessProfile?.weights : undefined} />}
          <Card className="overflow-hidden">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:justify-between">
              <ScoreGauge score={scores.overall} label="امتیاز کلی" size={148} />
              <div className="w-full flex-1 space-y-3 pt-1">
                <ScoreBar score={scores.technicalSeo} label="سئوی فنی" />
                <ScoreBar score={scores.contentQuality} label="کیفیت محتوا" />
                <ScoreBar score={scores.geoReadiness} label="آمادگی GEO" />
                <ScoreBar score={scores.metadata} label="متادیتا" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <Chip>Intent: {INTENT_FA[insight.content.intent.primary]}</Chip>
              <Chip>GEO: {insight.geo.readiness}/100</Chip>
              <Chip>{insight.content.entities.length} موجودیت</Chip>
              <Chip>{coverage.measured} بررسی قطعی · {coverage.inferential} استنباطی</Chip>
              <Chip>{limitations.length} محدودیت ثبت‌شده</Chip>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-2">
            <Stat tone="bad" value={summary.failed} label="مشکل" />
            <Stat tone="warn" value={summary.warnings} label="نیازمند بررسی" />
            <Stat tone="good" value={summary.passed} label="موفق" />
            <Stat tone="neutral" value={summary.notApplicable} label="غیرقابل ارزیابی" />
          </div>

          <div className="flex flex-wrap gap-2 px-0.5">
            {severities.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5 text-xs text-[var(--lens-muted)]">
                <SeverityBadge severity={s} />
                {formatNumberFa(summary[s])}
              </span>
            ))}
          </div>

          <Card>
            <h3 className="mb-3 text-base font-extrabold tracking-tight">شناسنامه صفحه</h3>
            <dl className="space-y-2.5 text-sm">
              <Row label="آدرس" value={result.url} mono />
              <Row label="عنوان" value={result.title || '—'} />
              <Row label="کلمات" value={formatNumberFa(result.page.wordCount)} />
              <Row label="هدینگ" value={formatNumberFa(result.page.headings.length)} />
              <Row label="لینک" value={formatNumberFa(result.page.links.length)} />
              <Row label="تصویر" value={formatNumberFa(result.page.images.length)} />
              <Row label="داده ساختاریافته" value={insight.structuredData.types.join('، ') || 'ندارد'} />
              <Row label="Canonical" value={insight.metadata.canonical.selfReferencing === null ? 'نامشخص' : insight.metadata.canonical.selfReferencing ? 'خودارجاع' : 'غیرخودارجاع'} />
            </dl>
          </Card>

          <Card>
            <h3 className="mb-2 text-base font-extrabold tracking-tight">اطمینان تحلیل</h3>
            <div className="flex flex-wrap gap-2">
              <ConfidenceBadge confidence="high" />
              <span className="text-xs text-[var(--lens-muted)]">{formatNumberFa(coverage.byConfidence.high)}</span>
              <ConfidenceBadge confidence="medium" />
              <span className="text-xs text-[var(--lens-muted)]">{formatNumberFa(coverage.byConfidence.medium)}</span>
              <ConfidenceBadge confidence="low" />
              <span className="text-xs text-[var(--lens-muted)]">{formatNumberFa(coverage.byConfidence.low)}</span>
            </div>
            <p className="mt-2 text-xs leading-6 text-[var(--lens-muted)]">
              موارد قطعی از داده اندازه‌گیری‌شدهٔ صفحه می‌آیند؛ موارد استنباطی با confidence پایین‌تر نمایش داده می‌شوند.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ value, label, tone }: { value: number; label: string; tone: 'bad' | 'warn' | 'good' | 'neutral' }) {
  const tones = {
    bad: 'border-[rgba(232,160,144,0.35)] text-[var(--lens-danger)]',
    warn: 'border-[rgba(224,179,106,0.35)] text-[var(--lens-brass)]',
    good: 'border-[rgba(74,168,255,0.3)] text-[var(--lens-teal)]',
    neutral: 'border-[var(--lens-line)] text-[var(--lens-muted)]',
  };
  return (
    <div className={`rounded-2xl border bg-white/[0.03] px-3 py-3 text-center ${tones[tone]}`}>
      <div className="text-2xl font-black tabular-nums">{formatNumberFa(value)}</div>
      <div className="mt-0.5 text-[11px] font-medium opacity-80">{label}</div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[var(--lens-line)] pb-2 last:border-0 last:pb-0">
      <dt className="shrink-0 text-[var(--lens-muted)]">{label}</dt>
      <dd className={`min-w-0 max-w-[68%] truncate font-medium ${mono ? 'mono ltr text-left' : ''}`}>{value}</dd>
    </div>
  );
}
