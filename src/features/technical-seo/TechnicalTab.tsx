import { useMemo, useState } from 'react';
import { useAnalysisStore } from '@/stores/analysis';
import { IssueCard } from '@/components/shared/IssueCard';
import { EmptyState } from '@/components/ui/States';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/shared/Badges';
import type { CheckResult, Severity } from '@/types/analysis';

type SectionId = 'all' | 'metadata' | 'headings' | 'links' | 'images' | 'schema' | 'performance' | 'crawl';

const SECTIONS: Array<{ id: SectionId; label: string; prefixes: string[] }> = [
  { id: 'all', label: 'همه', prefixes: [] },
  { id: 'metadata', label: 'متادیتا', prefixes: ['metadata.', 'seo.title', 'seo.meta.', 'seo.canonical', 'seo.robots', 'seo.open-graph', 'seo.twitter-card'] },
  { id: 'headings', label: 'هدینگ', prefixes: ['seo.heading', 'headings.'] },
  { id: 'links', label: 'لینک', prefixes: ['seo.links', 'links.', 'crawl.discoverability'] },
  { id: 'images', label: 'تصویر', prefixes: ['seo.images', 'images.'] },
  { id: 'schema', label: 'داده ساختاریافته', prefixes: ['seo.schema', 'schema.'] },
  { id: 'performance', label: 'عملکرد', prefixes: ['performance.'] },
  { id: 'crawl', label: 'خزش', prefixes: ['crawl.'] },
];

const SEVERITY_FILTERS: Array<Severity | 'all'> = ['all', 'critical', 'high', 'medium', 'low', 'info'];
const SEVERITY_FA = { all: 'همه', critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'پایین', info: 'اطلاع‌رسانی' } as const;

function matchesSection(check: CheckResult, section: SectionId): boolean {
  if (section === 'all') return true;
  if (section === 'metadata') return check.category === 'metadata';
  const config = SECTIONS.find((s) => s.id === section);
  if (!config) return true;
  return config.prefixes.some((p) => check.id.startsWith(p));
}

export function TechnicalTab({ onExplain }: { onExplain?: (c: CheckResult) => void }) {
  const { result } = useAnalysisStore();
  const [section, setSection] = useState<SectionId>('all');
  const [severity, setSeverity] = useState<Severity | 'all'>('all');

  const checks = useMemo(() => {
    if (!result) return [];
    return result.checks
      .filter((c) => c.category === 'technical-seo' || c.category === 'metadata')
      .filter((c) => matchesSection(c, section))
      .filter((c) => severity === 'all' || c.severity === severity)
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }, [result, section, severity]);

  if (!result) return null;
  const { insight } = result;
  const allTechnical = result.checks.filter((c) => c.category === 'technical-seo' || c.category === 'metadata');
  const failing = allTechnical.filter((c) => c.status === 'fail' || c.status === 'warning').length;

  return (
    <div className="wl-rise space-y-4">
      <Card>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold">سئوی فنی و متادیتا</h3>
          <span className="text-xs text-muted">{allTechnical.length} بررسی · {failing} نیازمند بررسی</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors ${
                section === s.id ? 'bg-ink text-white dark:bg-teal' : 'bg-black/5 text-ink-soft hover:bg-black/10 dark:bg-white/10 dark:text-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SEVERITY_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => setSeverity(s)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                severity === s ? 'bg-teal/20 text-teal-deep dark:text-sea' : 'text-muted hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {SEVERITY_FA[s]}
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <h4 className="mb-2 text-sm font-extrabold">نمای دادهٔ واقعی</h4>
        <div className="flex flex-wrap gap-1.5">
          <Chip>عنوان: {insight.metadata.titleLength} نویسه</Chip>
          <Chip>توضیحات: {insight.metadata.descriptionLength} نویسه</Chip>
          <Chip>H1: {insight.headings.h1Count} | H2: {insight.headings.levelCounts[2]}</Chip>
          <Chip>لینک داخلی: {insight.links.internal} | خارجی: {insight.links.external}</Chip>
          <Chip>تصاویر بدون Alt: {insight.images.missingAlt}</Chip>
          <Chip>Schema: {insight.structuredData.types.length} نوع</Chip>
          {insight.performance.available
            ? <Chip>DOM: {insight.performance.domNodeCount} · blocking: {insight.performance.blockingResources}</Chip>
            : <Chip tone="warn">داده عملکرد در دسترس نیست</Chip>}
        </div>
        <p className="mt-2 text-[11px] leading-6 text-muted">{insight.crawlability.limitations[0]}</p>
      </Card>

      {checks.length === 0 ? (
        <EmptyState title="بررسی‌ای با این فیلترها نیست" description="فیلتر بخش یا Severity را تغییر دهید." />
      ) : (
        <div className="space-y-2">
          {checks.map((c) => <IssueCard key={c.id} check={c} onExplain={onExplain} />)}
        </div>
      )}
    </div>
  );
}
