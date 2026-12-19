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

function edgeColor(check: CheckResult): string {
  if (check.status === 'fail') return 'var(--lens-gauge-bad)';
  if (check.status === 'warning') return 'var(--lens-gauge-warn)';
  return 'var(--lens-btn)';
}

/** کارت نمایش یک بررسی با شواهد، محل دقیق، اطمینان و پیشنهاد اصلاح. */
export function IssueCard({ check, onExplain }: { check: CheckResult; onExplain?: (check: CheckResult) => void }) {
  const [open, setOpen] = useState(check.status === 'fail');

  return (
    <div
      className="rounded-[16px] border border-line bg-surface"
      style={{ borderInlineStartWidth: 3, borderInlineStartStyle: 'solid', borderInlineStartColor: edgeColor(check) }}
    >
      <button
        className="flex w-full items-start justify-between gap-2 p-3.5 text-right"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="min-w-0 space-y-1.5">
          <span className="block text-sm font-bold leading-6">{check.title}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={check.status} />
            <SeverityBadge severity={check.severity} />
            <ConfidenceBadge confidence={confidenceOf(check)} />
          </span>
        </span>
        <span className={`mt-1 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>▾</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-3.5">
          <div className="flex flex-wrap gap-1.5">
            <FindingTypeBadge type={findingTypeOf(check)} />
            <AnalysisKindBadge kind={check.analysisKind ?? 'deterministic'} />
            {check.location && <span className="mono ltr rounded-lg bg-tint px-2 py-0.5 text-[11px]">{check.location}</span>}
          </div>
          <p className="text-sm leading-7 text-muted">{check.description}</p>
          {check.whyItMatters && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-warn">چرا مهم است</h4>
              <p className="text-sm leading-7">{check.whyItMatters}</p>
            </div>
          )}
          {check.evidence.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-muted">شواهد</h4>
              <ul className="space-y-1 rounded-xl bg-tint p-2.5">
                {check.evidence.map((e, i) => (
                  <li key={i} className="mono ltr break-all text-left text-xs leading-5 text-muted">{e}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-xl border border-line-strong bg-soft p-3">
            <h4 className="mb-1 text-xs font-extrabold text-accent">پیشنهاد اصلاح</h4>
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
                  className="text-[11px] font-medium text-accent underline-offset-2 hover:underline"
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
