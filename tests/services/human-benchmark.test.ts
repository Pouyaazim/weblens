import { webcrypto } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { analyzePage } from '@/services/analysis-service';
import { benchmarkCsv, captureBenchmark, pairedRows, recordReview, summarizeBenchmark } from '@/services/storage/human-benchmark';
import { makePage } from '../helpers';

it('freezes the report and records independent append-only fixture votes with conflict detection', async () => {
  vi.stubGlobal('crypto', webcrypto);
  try {
    const report = analyzePage(makePage());
    const captured = await captureBenchmark(report, 'fixture-a', 'fixture-b');
    expect(captured.id).toMatch(/^[a-f\d]{64}$/);
    await expect(captureBenchmark(report, 'fixture-a', 'fixture-b')).rejects.toThrow();
    report.title = 'mutated after capture';
    expect(captured.report.title).not.toBe(report.title);
    const first = { reviewer: 'fixture-a', criterion: 'technical.title', verdict: 'issue' as const,
      evidence: '=fixture evidence', reason: 'Synthetic storage test only' };
    let entry = await recordReview(captured.id, first, 0);
    expect(pairedRows(entry).find(({ finding }) => finding.id === first.criterion)?.outcome).toBe('Uncertain');
    await expect(recordReview(captured.id, first, 1)).rejects.toThrow();
    await expect(recordReview(captured.id, { ...first, verdict: 'clear' }, 0)).rejects.toThrow();
    entry = await recordReview(captured.id, { ...first, reviewer: 'fixture-b', verdict: 'clear' }, 0);
    expect(summarizeBenchmark([entry])[0]).toMatchObject({ agreement: 0, paired: 1, recall: null });
    entry = await recordReview(captured.id, { ...first, reviewer: 'fixture-b', reason: 'Synthetic revision test' }, 1);
    expect(entry.reviews).toHaveLength(3);
    expect(summarizeBenchmark([entry])[0]).toMatchObject({ agreement: 1, paired: 1, fn: 1, recall: 0 });
    expect(benchmarkCsv([entry])).toContain("'=fixture evidence");
  } finally {
    vi.unstubAllGlobals();
  }
});
