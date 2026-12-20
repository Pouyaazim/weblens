import { useState } from 'react';
import type { CheckResult } from '@/types/analysis';
import { hasPersian } from '@/services/reporting/plain';
import { StatusBadge, SeverityBadge } from './Badges';
import { Button } from '../ui/Button';

function edgeColor(check: CheckResult): string {
  if (check.status === 'fail') return 'var(--lens-gauge-bad)';
  if (check.status === 'warning') return 'var(--lens-gauge-warn)';
  if (check.status === 'pass') return 'var(--lens-gauge-ok)';
  return 'var(--lens-line-strong)';
}

/** کارت یک بررسی: مشکل چیست، چطور اصلاح شود، و در صفحه چه دیدیم. */
export function IssueCard({ check, onExplain }: { check: CheckResult; onExplain?: (check: CheckResult) => void }) {
  const [open, setOpen] = useState(check.status === 'fail');
  const needsFix = check.status === 'fail' || check.status === 'warning';
  const sample = check.evidence.find(Boolean);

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
            {needsFix ? <SeverityBadge severity={check.severity} /> : <StatusBadge status={check.status} />}
          </span>
          {!open && <span className="lens-clamp-2 block text-xs leading-6 text-muted">{check.description}</span>}
        </span>
        <span className={`mt-1 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>▾</span>
      </button>
      {open && (
        <div className="space-y-2.5 border-t border-line p-3.5">
          <div className="lens-fact">
            <h4>{needsFix ? 'مشکل' : 'نتیجه'}</h4>
            <p>{check.description}</p>
          </div>
          {needsFix && check.recommendation && (
            <div className="lens-fact lens-fact-fix">
              <h4>راه‌حل</h4>
              <p>{check.recommendation}</p>
            </div>
          )}
          {sample && (
            <p className="text-[11.5px] leading-6 text-muted">
              در صفحه:{' '}
              <span dir="auto" className={`${hasPersian(sample) ? '' : 'mono '}lens-auto-dir break-all text-ink`}>{sample}</span>
            </p>
          )}
          {(onExplain && needsFix) || check.docs?.length ? (
            <div className="flex flex-wrap items-center gap-3">
              {onExplain && needsFix && (
                <Button variant="ghost" className="text-xs" onClick={() => onExplain(check)}>توضیح ساده‌تر با هوش مصنوعی</Button>
              )}
              {check.docs?.[0] && (
                <a href={check.docs[0]} target="_blank" rel="noopener noreferrer" className="text-[11px] font-medium text-accent underline-offset-2 hover:underline">
                  راهنمای رسمی
                </a>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
