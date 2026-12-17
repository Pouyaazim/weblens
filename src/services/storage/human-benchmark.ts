import { openDB } from 'idb';
import type { AnalysisResult } from '@/types/analysis';

export type Verdict = 'issue' | 'clear' | 'uncertain';
export type Review = {
  criterion: string; reviewer: string; verdict: Verdict; evidence: string; reason: string;
  revision: number; at: string;
};

export interface BenchmarkCase {
  id: string;
  reviewers: [string, string];
  report: AnalysisResult;
  reviews: Review[];
  capturedAt: string;
}

function database() {
  return openDB<{ cases: { key: string; value: BenchmarkCase } }>('weblens-human-benchmark', 1, {
    upgrade(db) { db.createObjectStore('cases', { keyPath: 'id' }); },
  });
}

export async function captureBenchmark(report: AnalysisResult, first: string, second: string) {
  const reviewers: BenchmarkCase['reviewers'] = [first.trim().normalize('NFKC'), second.trim().normalize('NFKC')];
  if (reviewers.some((name) => !name || name.length > 80) || reviewers[0].toLowerCase() === reviewers[1].toLowerCase()) {
    throw new Error('دو شناسهٔ متفاوت برای ارزیابان لازم است.');
  }
  const url = new URL(report.url);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !report.evidenceReport?.observations.length) {
    throw new Error('یک گزارش V2 از صفحهٔ HTTP یا HTTPS لازم است.');
  }
  const copy = structuredClone(report);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(copy)));
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const entry: BenchmarkCase = { id, report: copy, reviewers, reviews: [], capturedAt: new Date().toISOString() };
  const db = await database();
  try {
    await db.add('cases', entry);
    return entry;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'ConstraintError') throw new Error('این گزارش دقیقاً یک‌بار وارد شده است.');
    throw error;
  } finally {
    db.close();
  }
}

export async function listBenchmark() {
  const db = await database();
  try { return (await db.getAll('cases')).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)); }
  finally { db.close(); }
}

export async function recordReview(id: string, input: Omit<Review, 'at' | 'revision'>, previousRevision: number) {
  const { reviewer, criterion, verdict } = input;
  const evidence = input.evidence.trim();
  const reason = input.reason.trim();
  if (!['issue', 'clear', 'uncertain'].includes(verdict) || !evidence || !reason || evidence.length > 4000 || reason.length > 2000) {
    throw new Error('شاهد و دلیل معتبر برای ثبت رأی لازم‌اند.');
  }
  const db = await database();
  try {
    const tx = db.transaction('cases', 'readwrite');
    const entry = await tx.store.get(id);
    if (!entry?.reviewers.includes(reviewer) || !entry.report.evidenceReport?.observations.some((finding) => finding.id === criterion)) {
      throw new Error('داور یا معیار در پرونده معتبر نیست.');
    }
    const last = [...entry.reviews].reverse().find((review) => review.criterion === criterion && review.reviewer === reviewer);
    if ((last?.revision ?? 0) !== previousRevision) throw new Error('رأی تغییر کرده است. پرونده را دوباره باز کنید.');
    if (last?.evidence === evidence && last.reason === reason && last.verdict === verdict) throw new Error('این رأی قبلاً ثبت شده است.');
    entry.reviews.push({ criterion, reviewer, verdict, evidence, reason, revision: previousRevision + 1, at: new Date().toISOString() });
    await tx.store.put(entry);
    await tx.done;
    return entry;
  } finally {
    db.close();
  }
}

export function pairedRows(entry: BenchmarkCase) {
  const latest = new Map(entry.reviews.map((review) => [JSON.stringify([review.criterion, review.reviewer]), review]));
  return (entry.report.evidenceReport?.observations ?? []).map((finding) => {
    const reviews = entry.reviewers.map((reviewer) => latest.get(JSON.stringify([finding.id, reviewer])));
    const [first, second] = reviews;
    const agreement = first && second ? first.verdict === second.verdict : null;
    const human = agreement && first?.verdict !== 'uncertain' ? first?.verdict : null;
    const predicted = finding.status === 'pass' ? 'clear' : finding.status === 'warning' || finding.status === 'fail' ? 'issue' : null;
    const eligible = finding.category !== 'search' && finding.category !== 'citations' && finding.id !== 'indexability.google-index';
    const outcome = !eligible || !human || !predicted ? 'Uncertain'
      : human === 'issue' ? predicted === 'issue' ? 'True Positive' : 'False Negative'
        : predicted === 'issue' ? 'False Positive' : 'True Negative';
    return { finding, reviews, agreement, outcome, eligible };
  });
}

export function summarizeBenchmark(entries: BenchmarkCase[]) {
  const groups = new Map<string, ReturnType<typeof pairedRows>>();
  for (const entry of entries) {
    const version = entry.report.evidenceReport?.criteriaVersion;
    if (!version) continue;
    const rows = groups.get(version) ?? [];
    rows.push(...pairedRows(entry).filter((row) => row.eligible));
    groups.set(version, rows);
  }
  const ratio = (numerator: number, denominator: number) => denominator ? numerator / denominator : null;
  return [...groups].map(([version, rows]) => {
    const count = (outcome: string) => rows.filter((row) => row.outcome === outcome).length;
    const tp = count('True Positive'), fp = count('False Positive'), fn = count('False Negative'), tn = count('True Negative');
    const paired = rows.filter((row) => row.agreement !== null).length;
    return { version, tp, fp, fn, tn, uncertain: count('Uncertain'), paired,
      precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), f1: ratio(2 * tp, 2 * tp + fp + fn),
      falsePositiveRate: ratio(fp, fp + tn), agreement: ratio(rows.filter((row) => row.agreement === true).length, paired) };
  });
}

export function benchmarkCsv(entries: BenchmarkCase[]) {
  function cell(value: string) {
    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  const lines = [['snapshot', 'url', 'criteria_version', 'criterion', 'algorithm_status', 'outcome', 'agreement',
    'reviewer', 'verdict', 'revision', 'timestamp', 'evidence', 'reason']];
  for (const entry of entries) {
    for (const row of pairedRows(entry)) {
      const base = [entry.id, entry.report.url, entry.report.evidenceReport?.criteriaVersion ?? '', row.finding.id,
        row.finding.status, row.outcome, row.agreement === null ? '' : String(row.agreement)];
      const history = entry.reviews.filter((review) => review.criterion === row.finding.id);
      if (!history.length) lines.push([...base, '', '', '', '', '', '']);
      for (const review of history) lines.push([...base, review.reviewer, review.verdict, String(review.revision), review.at, review.evidence, review.reason]);
    }
  }
  return lines.map((line) => line.map(cell).join(',')).join('\r\n');
}
