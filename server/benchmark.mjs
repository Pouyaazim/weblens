import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const verdict = z.enum(['issue', 'clear']);
const prediction = z.enum(['issue', 'clear', 'unavailable', 'not-applicable']);
const rowSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  snapshotId: z.string().trim().min(1).max(150),
  criterion: z.string().trim().min(1).max(150),
  predicted: prediction,
  reviewer: z.object({
    kind: z.literal('human'), id: z.string().trim().min(1).max(100), verdict,
    evidence: z.string().trim().min(1).max(4000),
  }),
});
const datasetSchema = z.object({
  criteriaVersion: z.string().trim().min(1),
  rows: z.array(rowSchema).max(50000),
});

function emptyCounts() {
  return { tp: 0, tn: 0, fp: 0, fn: 0, unavailable: 0, notApplicable: 0 };
}

function compute(counts) {
  const { tp, tn, fp, fn, unavailable, notApplicable } = counts;
  const divide = (a, b) => b > 0 ? a / b : null;
  return {
    ...counts,
    coverage: divide(tp + tn + fp + fn, tp + tn + fp + fn + unavailable + notApplicable),
    precision: divide(tp, tp + fp),
    recall: divide(tp, tp + fn),
    f1: divide(2 * tp, 2 * tp + fp + fn),
    falsePositiveRate: divide(fp, fp + tn),
    falseNegativeRate: divide(fn, fn + tp),
  };
}

export function evaluateBenchmark(source) {
  const dataset = datasetSchema.parse(source);
  const counts = new Map();
  const urls = new Set();
  const rows = new Set();
  const reviewers = new Set();
  const global = emptyCounts();
  for (const row of dataset.rows) {
    const url = new URL(row.url);
    url.hash = '';
    const key = JSON.stringify([url.href, row.snapshotId, row.criterion]);
    if (rows.has(key)) throw new Error('Expected one adjudicated label per page snapshot and criterion.');
    rows.add(key);
    urls.add(url.href);
    reviewers.add(row.reviewer.id);
    const bucket = counts.get(row.criterion) ?? emptyCounts();
    const field = row.predicted === 'unavailable' ? 'unavailable' : row.predicted === 'not-applicable' ? 'notApplicable'
      : row.predicted === 'issue' ? row.reviewer.verdict === 'issue' ? 'tp' : 'fp'
        : row.reviewer.verdict === 'clear' ? 'tn' : 'fn';
    bucket[field]++;
    global[field]++;
    counts.set(row.criterion, bucket);
  }
  return {
    criteriaVersion: dataset.criteriaVersion, adjudicatedRows: rows.size, uniqueLabeledPages: urls.size,
    reviewerCount: reviewers.size,
    sampleTargetMet: urls.size >= 200,
    caveat: 'Human provenance is declared by the input. Sample size alone does not establish validity or readiness.',
    overall: compute(global),
    criteria: [...counts].map(([id, count]) => ({ id, ...compute(count) })),
  };
}

export function prepareBenchmarkRows(reports) {
  let criteriaVersion;
  const rows = [];
  const seen = new Set();
  for (const report of reports) {
    const evidence = report.evidenceReport;
    if (!evidence || typeof evidence.criteriaVersion !== 'string' || !Array.isArray(evidence.observations)) {
      throw new Error('Expected an exported V2 evidence report.');
    }
    criteriaVersion ??= evidence.criteriaVersion;
    if (criteriaVersion !== evidence.criteriaVersion) throw new Error('Reports must use the same criteria version.');
    const url = new URL(report.url);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Benchmark requires public HTTP(S) page reports.');
    url.hash = '';
    const snapshotId = createHash('sha256').update(JSON.stringify(report.page)).digest('hex');
    for (const item of evidence.observations) {
      if (item.category === 'search' || item.category === 'citations' || item.id === 'indexability.google-index') continue;
      const rowId = JSON.stringify([url.href, snapshotId, item.id]);
      if (seen.has(rowId)) throw new Error('Duplicate metric or report snapshot.');
      seen.add(rowId);
      const predicted = prediction.parse(item.status === 'pass' ? 'clear'
        : item.status === 'warning' || item.status === 'fail' ? 'issue' : item.status);
      rows.push({ url: url.href, snapshotId, criterion: item.id, predicted,
        evidence: item.evidence, location: item.location, reviewer: null });
    }
  }
  if (!criteriaVersion) throw new Error('At least one exported report is required.');
  return { criteriaVersion, rows };
}

async function loadFile(path) {
  const contents = await readFile(path, { encoding: 'utf8' });
  if (contents.length > 20_000_000) throw new Error('Benchmark file is too large.');
  return JSON.parse(contents);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = process.argv[2];
  if (!input) {
    process.stderr.write('Usage: npm run bench:evaluate -- <adjudicated-benchmark.json>\n');
    process.exitCode = 2;
  } else if (input === '--prepare') {
    const reports = [];
    for (const path of process.argv.slice(3)) reports.push(await loadFile(path));
    console.log(JSON.stringify(prepareBenchmarkRows(reports), null, 2));
  } else {
    console.log(JSON.stringify(evaluateBenchmark(await loadFile(input)), null, 2));
  }
}
