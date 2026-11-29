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
  pass: 'bg-teal/15 text-teal-deep dark:bg-teal/20 dark:text-sea',
  fail: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
  warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  'not-applicable': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: 'bg-red-600 text-white',
  high: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  low: 'bg-teal/15 text-teal-deep dark:bg-teal/20 dark:text-sea',
  info: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export const CONFIDENCE_FA: Record<ConfidenceLevel, string> = {
  high: 'اطمینان بالا',
  medium: 'اطمینان متوسط',
  low: 'اطمینان کم',
};

const CONFIDENCE_COLORS: Record<ConfidenceLevel, string> = {
  high: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  low: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export const FINDING_TYPE_FA: Record<FindingType, string> = {
  verified: 'اثبات‌شده',
  risk: 'ریسک',
  opportunity: 'فرصت',
  heuristic: 'استنباطی',
  informational: 'اطلاعاتی',
};

const FINDING_TYPE_COLORS: Record<FindingType, string> = {
  verified: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
  risk: 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
  opportunity: 'bg-teal/15 text-teal-deep dark:bg-teal/20 dark:text-sea',
  heuristic: 'bg-violet-100 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300',
  informational: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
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
  return <span className="inline-block rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{ANALYSIS_KIND_FA[kind]}</span>;
}

export function Chip({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const tones = {
    neutral: 'bg-black/5 text-ink-soft dark:bg-white/10 dark:text-slate-200',
    good: 'bg-teal/10 text-teal-deep dark:bg-teal/20 dark:text-sea',
    warn: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    bad: 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  };
  return <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}
