import type { ReactNode } from 'react';
import type { AnalysisKind, CheckStatus, ConfidenceLevel, FindingType, Severity } from '@/types/analysis';
import { SEVERITY_LABELS_FA } from '@/constants/severities';

const STATUS_FA: Record<CheckStatus, string> = {
  pass: 'موفق',
  fail: 'مشکل',
  warning: 'بررسی',
  'not-applicable': 'نامرتبط',
};

const STATUS_COLORS: Record<CheckStatus, string> = {
  pass: 'bg-ok-soft text-ok',
  fail: 'bg-bad-soft text-bad',
  warning: 'bg-warn-soft text-warn',
  'not-applicable': 'bg-tint text-muted',
};

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: 'bg-[var(--lens-gauge-bad)] text-white',
  high: 'bg-bad-soft text-bad',
  medium: 'bg-warn-soft text-warn',
  low: 'bg-soft text-accent',
  info: 'bg-tint text-muted',
};

export const CONFIDENCE_FA: Record<ConfidenceLevel, string> = {
  high: 'اطمینان بالا',
  medium: 'اطمینان متوسط',
  low: 'اطمینان کم',
};

const CONFIDENCE_COLORS: Record<ConfidenceLevel, string> = {
  high: 'bg-soft text-accent',
  medium: 'bg-warn-soft text-warn',
  low: 'bg-tint text-muted',
};

export const FINDING_TYPE_FA: Record<FindingType, string> = {
  verified: 'اثبات‌شده',
  risk: 'ریسک',
  opportunity: 'فرصت',
  heuristic: 'استنباطی',
  informational: 'اطلاعاتی',
};

const FINDING_TYPE_COLORS: Record<FindingType, string> = {
  verified: 'bg-bad-soft text-bad',
  risk: 'bg-warn-soft text-warn',
  opportunity: 'bg-soft text-accent',
  heuristic: 'bg-tint text-muted',
  informational: 'bg-tint text-muted',
};

const ANALYSIS_KIND_FA: Record<AnalysisKind, string> = {
  deterministic: 'اندازه‌گیری قطعی',
  inferential: 'استنباط قاعده‌محور',
  ai: 'تحلیل AI',
};

export function StatusBadge({ status }: { status: CheckStatus }) {
  return <span className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${STATUS_COLORS[status]}`}>{STATUS_FA[status]}</span>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${SEVERITY_COLORS[severity]}`}>{SEVERITY_LABELS_FA[severity]}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: ConfidenceLevel }) {
  return <span className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${CONFIDENCE_COLORS[confidence]}`}>{CONFIDENCE_FA[confidence]}</span>;
}

export function FindingTypeBadge({ type }: { type: FindingType }) {
  return <span className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${FINDING_TYPE_COLORS[type]}`}>{FINDING_TYPE_FA[type]}</span>;
}

export function AnalysisKindBadge({ kind }: { kind: AnalysisKind }) {
  return <span className="inline-block rounded-lg bg-tint px-2 py-0.5 text-[11px] font-medium text-muted">{ANALYSIS_KIND_FA[kind]}</span>;
}

export function Chip({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const tones = {
    neutral: 'bg-tint text-muted',
    good: 'bg-ok-soft text-ok',
    warn: 'bg-warn-soft text-warn',
    bad: 'bg-bad-soft text-bad',
  };
  return <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}
