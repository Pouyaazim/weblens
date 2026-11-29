import { useAnalysisStore } from '@/stores/analysis';
import { IssueCard } from '@/components/shared/IssueCard';
import { EmptyState } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { ScoreBar } from '@/components/charts/ScoreGauge';
import { Chip } from '@/components/shared/Badges';

export function GeoTab() {
  const { result } = useAnalysisStore();
  if (!result) return null;
  const checks = result.checks.filter((c) => c.category === 'geo');
  const geo = result.insight.geo;

  return (
    <div className="wl-rise space-y-4">
      <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20">
        <p className="text-sm leading-7">
          ⚠️ GEO مفهومی در حال تحول است. امتیاز WebLens یک معیار داخلی و شفاف است، نه معیار رسمی هیچ موتور جست‌وجو یا مدل AI؛
          هیچ تضمینی برای Citation در ChatGPT، Gemini، Claude یا Perplexity ارائه نمی‌شود.
        </p>
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-extrabold">آمادگی GEO</h3>
          <span className="text-lg font-black">{geo.readiness}<span className="text-xs font-normal text-muted"> / ۱۰۰</span></span>
        </div>
        <div className="space-y-2.5">
          {geo.dimensions.map((d) => (
            <div key={d.key}>
              <ScoreBar score={d.score} label={d.label} />
              <p className="mt-1 text-[11px] leading-5 text-muted">{d.evidence.filter((e) => e.startsWith('✗')).slice(0, 2).join(' · ') || 'همهٔ سیگنال‌ها برقرار است.'}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {geo.strengths.map((s) => <Chip key={s} tone="good">{s}</Chip>)}
          {geo.weaknesses.map((s) => <Chip key={s} tone="warn">{s}</Chip>)}
        </div>
      </Card>

      <Card>
        <h3 className="mb-1 text-sm font-extrabold">روش محاسبه</h3>
        <p className="text-xs leading-6 text-muted">{geo.method}</p>
        <h4 className="mt-2 text-xs font-extrabold">محدودیت‌ها</h4>
        <ul className="list-disc space-y-1 pr-4 text-xs leading-6 text-muted">
          {geo.limitations.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </Card>

      {checks.length === 0 ? <EmptyState title="بررسی‌ای وجود ندارد" /> : (
        <div className="space-y-2">
          {checks.map((c) => <IssueCard key={c.id} check={c} />)}
        </div>
      )}
    </div>
  );
}
