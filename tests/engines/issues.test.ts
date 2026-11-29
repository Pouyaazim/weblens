import { describe, it, expect } from 'vitest';
import { makeCheck } from '@/engines/shared/check';
import { buildIssues, buildActionPlan, computeCoverage } from '@/engines/issues/engine';

describe('Issue Engine', () => {
  it('بررسی‌های تکراری را ادغام می‌کند و شواهد را از دست نمی‌دهد', () => {
    const a = makeCheck({
      id: 'dup.check',
      title: 'یافتهٔ تکراری',
      status: 'fail',
      severity: 'high',
      category: 'technical-seo',
      evidence: ['شاهد اول'],
      recommendation: 'اصلاح کنید',
    });
    const b = { ...a, evidence: ['شاهد دوم'], priority: 30 };
    const issues = buildIssues([a, b]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.evidence).toEqual(['شاهد اول', 'شاهد دوم']);
    expect(issues[0]?.priority).toBeGreaterThanOrEqual(80);
  });

  it('یافته‌های موفق را وارد فهرست مشکلات نمی‌کند', () => {
    const pass = makeCheck({ id: 'ok', title: 'موفق', status: 'pass', severity: 'info' });
    const fail = makeCheck({ id: 'bad', title: 'مشکل', status: 'fail', severity: 'critical' });
    const issues = buildIssues([pass, fail]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.id).toBe('bad');
    expect(issues[0]?.findingType).toBe('verified');
  });

  it('یافته‌ها را بر اساس اولویت نزولی مرتب می‌کند', () => {
    const high = makeCheck({ id: 'h', title: 'بالا', status: 'fail', severity: 'high' });
    const low = makeCheck({ id: 'l', title: 'پایین', status: 'warning', severity: 'low' });
    const issues = buildIssues([low, high]);
    expect(issues[0]?.id).toBe('h');
    expect(issues[0]!.priority).toBeGreaterThan(issues[1]!.priority);
  });

  it('Action Plan را در سه مرحلهٔ درست دسته‌بندی می‌کند', () => {
    const issues = buildIssues([
      makeCheck({ id: 'c', title: 'بحرانی', status: 'fail', severity: 'critical', recommendation: 'فوری' }),
      makeCheck({ id: 'm', title: 'متوسط', status: 'warning', severity: 'medium', recommendation: 'کوتاه‌مدت' }),
      makeCheck({ id: 'l', title: 'کم', status: 'warning', severity: 'low', recommendation: 'تدریجی' }),
    ]);
    const plan = buildActionPlan(issues);
    expect(plan.map((g) => g.key)).toEqual(['immediate', 'short-term', 'long-term']);
    expect(plan[0]?.items[0]?.id).toBe('c');
    expect(plan[2]?.items[0]?.id).toBe('l');
  });

  it('پوشش تحلیل را بر اساس ماهیت و اطمینان محاسبه می‌کند', () => {
    const coverage = computeCoverage([
      makeCheck({ id: 'a', title: 'قطعی', status: 'fail', severity: 'high' }),
      makeCheck({ id: 'b', title: 'استنباطی', status: 'warning', severity: 'low', analysisKind: 'inferential', confidence: 'medium', findingType: 'heuristic' }),
      makeCheck({ id: 'c', title: 'AI', status: 'warning', severity: 'low', analysisKind: 'ai', confidence: 'low' }),
    ]);
    expect(coverage.total).toBe(3);
    expect(coverage.measured).toBe(1);
    expect(coverage.inferential).toBe(1);
    expect(coverage.ai).toBe(1);
    expect(coverage.byConfidence.low).toBe(1);
    expect(coverage.byFindingType.heuristic).toBe(1);
  });
});
