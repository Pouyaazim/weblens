import { useMemo, useState } from 'react';
import { useAnalysisStore } from '@/stores/analysis';
import type { ConfidenceLevel, FindingType, Severity } from '@/types/analysis';
import { IssueCard } from '@/components/shared/IssueCard';
import { ConfidenceBadge, FindingTypeBadge, SeverityBadge, Chip } from '@/components/shared/Badges';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import { formatNumberFa } from '@/utils/format';
import { INTENT_FA } from '@/engines/content/intelligence';

const CATEGORY_FA = {
  'technical-seo': 'فنی',
  content: 'محتوا',
  geo: 'GEO',
  metadata: 'متادیتا',
} as const;

const SEVERITY_OPTIONS: Array<Severity | 'all'> = ['all', 'critical', 'high', 'medium', 'low', 'info'];
const SEVERITY_FA = { all: 'همه', critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'پایین', info: 'اطلاع‌رسانی' } as const;
const TYPE_FA: Record<FindingType | 'all', string> = {
  all: 'همه',
  verified: 'اثبات‌شده',
  risk: 'ریسک',
  opportunity: 'فرصت',
  heuristic: 'استنباطی',
  informational: 'اطلاعاتی',
};
const CONFIDENCE_LABELS: Record<ConfidenceLevel | 'all', string> = { all: 'همه', high: 'بالا', medium: 'متوسط', low: 'کم' };

function Select({ value, onChange, options, label }: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  label: string;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted">
      <span className="whitespace-nowrap">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-line bg-white px-2 py-1.5 text-xs text-ink dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function Detail({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="rounded-2xl border border-line/80 bg-white/90 dark:border-slate-700/80 dark:bg-slate-900/70">
      <summary className="cursor-pointer list-none px-3.5 py-3 font-bold">{title}</summary>
      <div className="space-y-2 border-t border-line/70 p-3.5 text-sm dark:border-slate-700/70">{children}</div>
    </details>
  );
}

function StatsLine({ items }: { items: Array<[string, string | number]> }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-paper/80 p-2.5 dark:bg-slate-800/50">
          <div className="text-[11px] text-muted">{label}</div>
          <div className="truncate font-bold">{value}</div>
        </div>
      ))}
    </div>
  );
}

export function AuditTab() {
  const { result } = useAnalysisStore();
  const [severity, setSeverity] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [findingType, setFindingType] = useState<string>('all');
  const [confidence, setConfidence] = useState<string>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!result) return [];
    const q = query.trim().toLowerCase();
    return result.issues.filter((issue) => {
      if (severity !== 'all' && issue.severity !== severity) return false;
      if (category !== 'all' && issue.category !== category) return false;
      if (findingType !== 'all' && issue.findingType !== findingType) return false;
      if (confidence !== 'all' && issue.confidence !== confidence) return false;
      if (q && !`${issue.title} ${issue.description} ${issue.recommendation}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [result, severity, category, findingType, confidence, query]);

  if (!result) return null;
  const { insight, coverage, actionPlan, limitations, issues } = result;

  return (
    <div className="wl-rise space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">بازبینی یافته‌ها</h3>
          <span className="mono ltr text-[11px] text-muted">engine v{result.engineVersion}</span>
        </div>
        <p className="mt-1 text-xs leading-6 text-muted">
          هر یافته با شواهد واقعی، محل دقیق، سطح اطمینان و ماهیت تحلیل (قطعی/استنباطی) نمایش داده می‌شود.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div className="rounded-xl bg-paper/80 p-2 dark:bg-slate-800/50"><div className="text-xl font-black">{formatNumberFa(coverage.measured)}</div><div className="text-[11px] text-muted">بررسی قطعی</div></div>
          <div className="rounded-xl bg-paper/80 p-2 dark:bg-slate-800/50"><div className="text-xl font-black">{formatNumberFa(coverage.inferential)}</div><div className="text-[11px] text-muted">استنباطی</div></div>
          <div className="rounded-xl bg-paper/80 p-2 dark:bg-slate-800/50"><div className="text-xl font-black">{formatNumberFa(coverage.byFindingType.verified)}</div><div className="text-[11px] text-muted">اثبات‌شده</div></div>
          <div className="rounded-xl bg-paper/80 p-2 dark:bg-slate-800/50"><div className="text-xl font-black">{formatNumberFa(issues.length)}</div><div className="text-[11px] text-muted">یافتهٔ قابل اقدام</div></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Chip tone="good">Intent: {INTENT_FA[insight.content.intent.primary]}</Chip>
          <Chip>GEO: {insight.geo.readiness}/100</Chip>
          <Chip tone={insight.metadata.robots.noindex ? 'bad' : 'good'}>
            {insight.metadata.robots.noindex ? 'noindex فعال' : 'ایندکس‌پذیر'}
          </Chip>
          <Chip>{insight.structuredData.types.length} نوع Schema</Chip>
          <Chip>{insight.content.entities.length} موجودیت</Chip>
        </div>
      </Card>

      {actionPlan.length > 0 && (
        <Card>
          <h3 className="mb-2 text-base font-extrabold">برنامهٔ اقدام</h3>
          <div className="space-y-3">
            {actionPlan.map((group) => (
              <div key={group.key}>
                <div className="mb-1 flex items-center gap-2">
                  <h4 className="text-sm font-extrabold">{group.title}</h4>
                  <Chip>{group.items.length} مورد</Chip>
                </div>
                <p className="mb-2 text-xs leading-6 text-muted">{group.description}</p>
                <ol className="space-y-1.5">
                  {group.items.slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-start gap-2 rounded-xl bg-paper/80 p-2.5 dark:bg-slate-800/50">
                      <SeverityBadge severity={item.severity} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold">{item.title}</div>
                        <div className="text-xs leading-6 text-muted">{item.action}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap gap-2">
          <input
            className="min-w-[140px] flex-1 rounded-lg border border-line bg-transparent px-2.5 py-1.5 text-sm dark:border-slate-600"
            placeholder="جست‌وجو در یافته‌ها..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select label="Severity" value={severity} onChange={setSeverity} options={SEVERITY_OPTIONS.map((s) => ({ value: s, label: SEVERITY_FA[s] }))} />
          <Select label="دسته" value={category} onChange={setCategory} options={[{ value: 'all', label: 'همه' }, ...Object.entries(CATEGORY_FA).map(([value, label]) => ({ value, label }))]} />
          <Select label="نوع" value={findingType} onChange={setFindingType} options={Object.entries(TYPE_FA).map(([value, label]) => ({ value, label }))} />
          <Select label="اطمینان" value={confidence} onChange={setConfidence} options={Object.entries(CONFIDENCE_LABELS).map(([value, label]) => ({ value, label }))} />
        </div>
        <p className="mt-2 text-xs text-muted">{formatNumberFa(filtered.length)} یافته از {formatNumberFa(issues.length)} یافته نمایش داده می‌شود.</p>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState title="یافته‌ای با این فیلترها نیست" description="فیلترها را تغییر دهید یا صفحات دیگری را تحلیل کنید." />
      ) : (
        <div className="space-y-2">
          {filtered.map((issue) => (
            <IssueCard
              key={issue.id}
              check={{
                id: issue.checkId,
                category: issue.category,
                title: issue.title,
                description: issue.description,
                status: issue.status,
                severity: issue.severity,
                evidence: issue.evidence,
                recommendation: issue.recommendation,
                weight: 1,
                findingType: issue.findingType,
                confidence: issue.confidence,
                analysisKind: issue.analysisKind,
                location: issue.location,
                whyItMatters: issue.whyItMatters,
                impact: issue.impact,
                docs: issue.docs,
                priority: issue.priority,
              }}
            />
          ))}
        </div>
      )}

      <Card>
        <h3 className="mb-2 text-base font-extrabold">داده‌های تفصیلی صفحه</h3>
        <div className="space-y-2">
          <Detail title="متادیتا و Canonical">
            <StatsLine items={[
              ['طول عنوان', insight.metadata.titleLength],
              ['طول توضیحات', insight.metadata.descriptionLength],
              ['Canonical', insight.metadata.canonical.value ?? 'ندارد'],
              ['خودارجاع', insight.metadata.canonical.selfReferencing === null ? 'نامشخص' : insight.metadata.canonical.selfReferencing ? 'بله' : 'خیر'],
              ['robots', insight.metadata.robots.raw || 'ندارد'],
              ['charset', insight.metadata.charset ?? 'نامشخص'],
              ['OG', `${insight.metadata.openGraph.count} تگ`],
              ['Twitter', `${insight.metadata.twitter.count} تگ`],
              ['هم‌خوانی عنوان/متن', insight.metadata.alignment ? `${Math.round(insight.metadata.alignment.ratio * 100)}٪` : 'نامشخص'],
              ['Tracking در URL', insight.metadata.url.hasTrackingParams ? 'دارد' : 'ندارد'],
            ]} />
          </Detail>
          <Detail title="ساختار هدینگ‌ها">
            <StatsLine items={[
              ['H1', insight.headings.h1Count],
              ['H2', insight.headings.levelCounts[2]],
              ['H3', insight.headings.levelCounts[3]],
              ['عمیق‌ترین سطح', `H${insight.headings.deepestLevel || 0}`],
              ['خالی', insight.headings.emptyCount],
              ['تکراری', insight.headings.duplicateTexts.length],
            ]} />
            <ol className="space-y-1 rounded-xl bg-paper/70 p-2.5 text-xs dark:bg-slate-800/40">
              {insight.headings.outline.map((h) => (
                <li key={h.index} style={{ paddingRight: `${(h.level - 1) * 12}px` }} className="truncate">
                  <span className="mono ltr text-muted">H{h.level}</span> {h.text || '—'}
                </li>
              ))}
            </ol>
          </Detail>
          <Detail title="لینک‌ها">
            <StatsLine items={[
              ['کل', insight.links.total],
              ['داخلی', insight.links.internal],
              ['خارجی', insight.links.external],
              ['بدون متن', insight.links.emptyAnchor],
              ['nofollow', insight.links.relCounts.nofollow],
              ['_blank بدون rel', insight.links.targetBlankWithoutRel],
            ]} />
            <p className="text-xs leading-6 text-muted">{insight.links.statusLimitation}</p>
          </Detail>
          <Detail title="تصاویر">
            <StatsLine items={[
              ['کل', insight.images.total],
              ['بدون Alt', insight.images.missingAlt],
              ['Alt خالی', insight.images.emptyAlt],
              ['Alt عمومی', insight.images.genericAlt],
              ['Alt نام فایل', insight.images.filenameAlt],
              ['Lazy', insight.images.lazyLoaded],
              ['srcset', insight.images.withSrcset],
              ['فرمت‌ها', Object.keys(insight.images.formats).join('، ') || '—'],
            ]} />
          </Detail>
          <Detail title="داده ساختاریافته">
            <StatsLine items={[
              ['بلوک JSON-LD', insight.structuredData.blocks],
              ['معتبر', insight.structuredData.valid],
              ['نامعتبر', insight.structuredData.invalid],
              ['Microdata', insight.structuredData.microdata.items],
              ['RDFa', insight.structuredData.rdfa.length],
              ['نوع‌ها', insight.structuredData.types.join('، ') || 'ندارد'],
            ]} />
            {insight.structuredData.missingProperties.map((m) => (
              <p key={m.type} className="text-xs leading-6 text-muted">{m.type}: {m.missing.join('، ')}</p>
            ))}
          </Detail>
          <Detail title="عملکرد اندازه‌گیری‌شده">
            {insight.performance.available ? (
              <StatsLine items={[
                ['گره‌های DOM', insight.performance.domNodeCount ?? '—'],
                ['منابع', insight.performance.resourceCount ?? '—'],
                ['حجم انتقال', `${Math.round((insight.performance.transferBytes ?? 0) / 1024)} KB`],
                ['blocking', insight.performance.blockingResources ?? '—'],
                ['منابع کند', insight.performance.slowResources ?? '—'],
                ['TTFB', `${insight.performance.ttfbMs ?? '—'} ms`],
              ]} />
            ) : <p className="text-sm text-muted">Performance API در دسترس نبود.</p>}
            <ul className="space-y-1 text-xs leading-6 text-muted">
              {insight.performance.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          </Detail>
          <Detail title="سیگنال‌های جست‌وجو">
            <div className="space-y-2">
              {insight.searchSignals.signals.map((s) => (
                <div key={s.id} className="rounded-xl bg-paper/70 p-2.5 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">{s.label}</span>
                    <Chip tone={s.status === 'strong' ? 'good' : s.status === 'weak' ? 'bad' : s.status === 'fair' ? 'warn' : 'neutral'}>
                      {s.status === 'strong' ? 'قوی' : s.status === 'fair' ? 'متوسط' : s.status === 'weak' ? 'ضعیف' : 'نامشخص'}
                    </Chip>
                  </div>
                  <ul className="mt-1 space-y-0.5 text-xs leading-5 text-muted">
                    {s.evidence.map((e) => <li key={e}>{e}</li>)}
                    {s.limitation && <li>محدودیت: {s.limitation}</li>}
                  </ul>
                </div>
              ))}
            </div>
            <p className="text-xs leading-6 text-muted">{insight.searchSignals.disclaimer}</p>
          </Detail>
          <Detail title="محدودیت‌های تحلیل">
            <ul className="list-disc space-y-1 pr-4 text-xs leading-6 text-muted">
              {limitations.map((l) => <li key={l}>{l}</li>)}
            </ul>
          </Detail>
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 text-base font-extrabold">توزیع یافته‌ها</h3>
        <div className="flex flex-wrap gap-1.5">
          {(['verified', 'risk', 'opportunity', 'heuristic', 'informational'] as FindingType[]).map((t) => (
            <span key={t} className="inline-flex items-center gap-1">
              <FindingTypeBadge type={t} />
              <span className="text-xs text-muted">{formatNumberFa(coverage.byFindingType[t])}</span>
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(['high', 'medium', 'low'] as ConfidenceLevel[]).map((c) => (
            <span key={c} className="inline-flex items-center gap-1">
              <ConfidenceBadge confidence={c} />
              <span className="text-xs text-muted">{formatNumberFa(coverage.byConfidence[c])}</span>
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}
