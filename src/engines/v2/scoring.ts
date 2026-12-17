import type { Observation } from './report';

export type ReadinessWeights = Record<string, { value: number; basis: string }>;
const equivalentSignals = new Map([
  ['crawlability.navigation-status', 'navigation-response'],
  ['crawlability.navigation-redirects', 'navigation-response'],
  ['crawlability.http-probe', 'navigation-response'],
]);

/** Weight configuration belongs to a specific criteria version and requires a recorded basis. */
export function scoreEvidence(
  observations: readonly Observation[],
  weights: ReadonlyMap<string, { value: number; basis: string }>,
) {
  const seen = new Set<string>();
  let total = 0;
  let earned = 0;
  const missing: string[] = [];
  const identities = new Set<string>();
  let missingWeight = 0;
  let excluded = 0;
  const confidence = { high: 0, medium: 0, low: 0, unreported: 0 };
  const breakdown: Array<{ id: string; weight: number; earned: number }> = [];

  for (const item of observations) {
    if (seen.has(item.id)) throw new Error(`Duplicate metric: ${item.id}`);
    seen.add(item.id);
    const weight = weights.get(item.id);
    if (!weight) continue;
    if (item.category === 'search' || item.category === 'citations' || item.id === 'indexability.google-index') {
      throw new Error('Visibility and observed index state cannot be included in readiness.');
    }
    if (!Number.isFinite(weight.value) || weight.value <= 0 || !weight.basis.trim()) {
      throw new Error(`Invalid weight configuration: ${item.id}`);
    }
    const identity = equivalentSignals.get(item.id) ?? item.id;
    if (identities.has(identity)) throw new Error(`Overlapping observations: ${identity}`);
    identities.add(identity);
    if (item.status === 'not-applicable') {
      excluded++;
      continue;
    }
    if (item.status === 'unavailable') {
      missing.push(item.id);
      missingWeight += weight.value;
      continue;
    }
    const points = weight.value * (item.status === 'pass' ? 1 : item.status === 'warning' ? 0.5 : 0);
    total += weight.value;
    earned += points;
    confidence[item.confidence ?? 'unreported']++;
    breakdown.push({ id: item.id, weight: weight.value, earned: points });
  }
  return {
    score: total > 0 && missing.length === 0 ? (earned / total) * 100 : null,
    weightedCoverage: total + missingWeight > 0 ? total / (total + missingWeight) : null,
    total, earned, missing, excluded, breakdown, confidence,
  };
}
