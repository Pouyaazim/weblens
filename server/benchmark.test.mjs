import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateBenchmark, prepareBenchmarkRows } from './benchmark.mjs';

function row(index, predicted, verdict) {
  return { url: `https://example.test/${index}`, snapshotId: 'fixture', criterion: 'fixture.check', predicted,
    reviewer: { kind: 'human', id: 'synthetic-test-only', verdict, evidence: 'Synthetic test fixture' } };
}

test('computes a confusion matrix without treating unavailable predictions as errors', () => {
  const results = evaluateBenchmark({ criteriaVersion: 'test', rows: [
    row(1, 'issue', 'issue'), row(2, 'issue', 'clear'), row(3, 'clear', 'issue'),
    row(4, 'clear', 'clear'), row(5, 'unavailable', 'issue'),
  ] });
  assert.equal(results.sampleTargetMet, false);
  assert.deepEqual(results.overall, {
    tp: 1, tn: 1, fp: 1, fn: 1, unavailable: 1, notApplicable: 0,
    coverage: 0.8, precision: 0.5, recall: 0.5, f1: 0.5, falsePositiveRate: 0.5, falseNegativeRate: 0.5,
  });
});

test('rejects duplicate adjudications and leaves empty statistics undefined', () => {
  const fixture = row(1, 'issue', 'issue');
  assert.throws(() => evaluateBenchmark({ criteriaVersion: 'test', rows: [fixture, fixture] }), /one adjudicated label/);
  assert.equal(evaluateBenchmark({ criteriaVersion: 'test', rows: [] }).overall.precision, null);
});

test('prepares a review worksheet without manufacturing adjudications', () => {
  const prepared = prepareBenchmarkRows([{ url: 'https://example.test/page', page: { title: 'Fixture' },
    evidenceReport: { criteriaVersion: 'v2', observations: [
      { id: 'technical.title', category: 'technical', status: 'pass', evidence: 'Title observed' },
      { id: 'visibility.google-search', category: 'search', status: 'pass' },
    ] } }]);
  assert.equal(prepared.rows.length, 1);
  assert.equal(prepared.rows[0].reviewer, null);
  assert.throws(() => evaluateBenchmark(prepared));
});
