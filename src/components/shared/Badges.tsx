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
  pass: 'bg-[rgba(62,224,200,0.12)] text-[var(--lens-teal)]',
  fail: 'bg-[rgba(232,160,144,0.14)] text-[var(--lens-danger)]',
  warning: 'bg-[rgba(224,179,106,0.14)] text-[var(--lens-brass)]',
  'not-applicable': 'bg-white/5 text-[var(--lens-muted)]',
};

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: 'bg-[var(--lens-danger)] text-[#1c140b]',
  high: 'bg-[rgba(232,160,144,0.16)] text-[var(--lens-danger)]',
  medium: 'bg-[rgba(224,179,106,0.16)] text-[var(--lens-brass)]',
  low: 'bg-[rgba(62,224,200,0.12)] text-[var(--lens-teal)]',
  info: 'bg-white/5 text-[var(--lens-muted)]',
};

export const CONFIDENCE_FA: Record<ConfidenceLevel, string> = {
  high: 'اطمینان بالا',
  medium: 'اطمینان متوسط',
  low: 'اطمینان کم',
};

const CONFIDENCE_COLORS: Record<ConfidenceLevel, string> = {
  high: 'bg-[rgba(62,224,200,0.12)] text-[var(--lens-teal)]',
  medium: 'bg-[rgba(224,179,106,0.14)] text-[var(--lens-brass)]',
  low: 'bg-white/5 text-[var(--lens-muted)]',
};

export const FINDING_TYPE_FA: Record<FindingType, string> = {
  verified: 'اثبات‌شده',
  risk: 'ریسک',
  opportunity: 'فرصت',
  heuristic: 'استنباطی',
  informational: 'اطلاعاتی',
};

const FINDING_TYPE_COLORS: Record<FindingType, string> = {
  verified: 'bg-[rgba(232,160,144,0.14)] text-[var(--lens-danger)]',
  risk: 'bg-[rgba(224,179,106,0.14)] text-[var(--lens-brass)]',
  opportunity: 'bg-[rgba(62,224,200,0.12)] text-[var(--lens-teal)]',
  heuristic: 'bg-white/5 text-[var(--lens-muted)]',
  informational: 'bg-white/5 text-[var(--lens-muted)]',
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
  return <span className="inline-block rounded-lg bg-white/5 px-2 py-0.5 text-[11px] font-medium text-[var(--lens-muted)]">{ANALYSIS_KIND_FA[kind]}</span>;
}

export function Chip({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const tones = {
    neutral: 'bg-white/5 text-[var(--lens-muted)]',
    good: 'bg-[rgba(62,224,200,0.12)] text-[var(--lens-teal)]',
    warn: 'bg-[rgba(224,179,106,0.14)] text-[var(--lens-brass)]',
    bad: 'bg-[rgba(232,160,144,0.14)] text-[var(--lens-danger)]',
  };
  return <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}
