import { useState } from 'react';
import type { CheckResult } from '@/types/analysis';
import { StatusBadge, SeverityBadge, ConfidenceBadge, FindingTypeBadge, AnalysisKindBadge } from './Badges';
import { Button } from '../ui/Button';

function findingTypeOf(check: CheckResult) {
  return check.findingType ?? (check.status === 'fail' ? 'verified' : check.status === 'warning' ? 'risk' : 'informational');
}

function confidenceOf(check: CheckResult) {
  return check.confidence ?? ((check.analysisKind ?? 'deterministic') === 'deterministic' ? 'high' : 'medium');
}

/** کارت نمایش یک بررسی با شواهد، محل دقیق، اطمینان و پیشنهاد اصلاح. */
export function IssueCard({ check, onExplain }: { check: CheckResult; onExplain?: (check: CheckResult) => void }) {
  const [open, setOpen] = useState(check.status === 'fail');
  return (
    <div className="rounded-2xl border border-line/80 bg-white/90 dark:border-slate-700/80 dark:bg-slate-900/70">
      <button
        className="flex w-full items-center justify-between gap-2 p-3.5 text-right"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-2">
          <StatusBadge status={check.status} />
          <span className="truncate font-bold">{check.title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <ConfidenceBadge confidence={confidenceOf(check)} />
          <SeverityBadge severity={check.severity} />
          <span className="text-muted">{open ? '▴' : '▾'}</span>
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line/70 p-3.5 dark:border-slate-700/70">
          <div className="flex flex-wrap gap-1.5">
            <FindingTypeBadge type={findingTypeOf(check)} />
            <AnalysisKindBadge kind={check.analysisKind ?? 'deterministic'} />
            {check.location && <span className="mono ltr rounded-lg bg-black/5 px-2 py-0.5 text-[11px] dark:bg-white/10">{check.location}</span>}
          </div>
          <p className="text-sm leading-7 text-ink-soft dark:text-slate-300">{check.description}</p>
          {check.whyItMatters && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-muted">چرا مهم است</h4>
              <p className="text-sm leading-7">{check.whyItMatters}</p>
            </div>
          )}
          {check.evidence.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-muted">شواهد</h4>
              <ul className="space-y-1 rounded-xl bg-paper/80 p-2.5 dark:bg-slate-800/50">
                {check.evidence.map((e, i) => (
                  <li key={i} className="mono ltr break-all text-left text-xs leading-5 text-ink-soft dark:text-slate-300">{e}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-xl border border-teal/20 bg-teal/5 p-3 dark:bg-teal/10">
            <h4 className="mb-1 text-xs font-extrabold text-teal-deep dark:text-sea">پیشنهاد اصلاح</h4>
            <p className="text-sm leading-7">{check.recommendation}</p>
          </div>
          {check.impact && <p className="text-xs leading-6 text-muted">تأثیر احتمالی: {check.impact}</p>}
          {check.docs && check.docs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {check.docs.map((doc) => (
                <a
                  key={doc}
                  href={doc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-medium text-teal-deep underline-offset-2 hover:underline dark:text-sea"
                >
                  مستندات رسمی
                </a>
              ))}
            </div>
          )}
          {typeof check.priority === 'number' && (
            <p className="text-[11px] text-muted">اولویت محاسبه‌شده: {check.priority} از ۱۰۰</p>
          )}
          {onExplain && check.status !== 'pass' && (
            <Button variant="ghost" className="text-xs" onClick={() => onExplain(check)}>توضیح با هوش مصنوعی</Button>
          )}
        </div>
      )}
    </div>
  );
}
