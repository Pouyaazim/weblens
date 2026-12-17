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
  if (check.status === 'fail') return 'var(--lens-danger)';
  if (check.status === 'warning') return 'var(--lens-brass)';
  return 'var(--lens-teal)';
}

/** کارت نمایش یک بررسی با شواهد، محل دقیق، اطمینان و پیشنهاد اصلاح. */
export function IssueCard({ check, onExplain }: { check: CheckResult; onExplain?: (check: CheckResult) => void }) {
  const [open, setOpen] = useState(check.status === 'fail');

  return (
    <div
      className="rounded-[16px] border border-[var(--lens-line)] bg-[rgba(255,255,255,0.03)]"
      style={{ borderInlineStartWidth: 3, borderInlineStartStyle: 'solid', borderInlineStartColor: edgeColor(check) }}
    >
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
          <span className="text-[var(--lens-muted)]">{open ? '▴' : '▾'}</span>
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-[var(--lens-line)] p-3.5">
          <div className="flex flex-wrap gap-1.5">
            <FindingTypeBadge type={findingTypeOf(check)} />
            <AnalysisKindBadge kind={check.analysisKind ?? 'deterministic'} />
            {check.location && <span className="mono ltr rounded-lg bg-white/5 px-2 py-0.5 text-[11px]">{check.location}</span>}
          </div>
          <p className="text-sm leading-7 text-[var(--lens-muted)]">{check.description}</p>
          {check.whyItMatters && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-[var(--lens-brass)]">چرا مهم است</h4>
              <p className="text-sm leading-7">{check.whyItMatters}</p>
            </div>
          )}
          {check.evidence.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-extrabold text-[var(--lens-muted)]">شواهد</h4>
              <ul className="space-y-1 rounded-xl bg-white/5 p-2.5">
                {check.evidence.map((e, i) => (
                  <li key={i} className="mono ltr break-all text-left text-xs leading-5 text-[var(--lens-muted)]">{e}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-xl border border-[rgba(62,224,200,0.2)] bg-[rgba(62,224,200,0.06)] p-3">
            <h4 className="mb-1 text-xs font-extrabold text-[var(--lens-teal)]">پیشنهاد اصلاح</h4>
            <p className="text-sm leading-7">{check.recommendation}</p>
          </div>
          {check.impact && <p className="text-xs leading-6 text-[var(--lens-muted)]">تأثیر احتمالی: {check.impact}</p>}
          {check.docs && check.docs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {check.docs.map((doc) => (
                <a
                  key={doc}
                  href={doc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-medium text-[var(--lens-teal)] underline-offset-2 hover:underline"
                >
                  مستندات رسمی
                </a>
              ))}
            </div>
          )}
          {typeof check.priority === 'number' && (
            <p className="text-[11px] text-[var(--lens-muted)]">اولویت محاسبه‌شده: {check.priority} از ۱۰۰</p>
          )}
          {onExplain && check.status !== 'pass' && (
            <Button variant="ghost" className="text-xs" onClick={() => onExplain(check)}>توضیح با هوش مصنوعی</Button>
          )}
        </div>
      )}
    </div>
  );
}
