const fraction = (count, total) => total ? { count, total, ratio: count / total } : { count, total, ratio: null };

export function assessRelease(analysis, review, integrations, comparison) {
  if (analysis.datasetId !== review.datasetId || analysis.datasetId !== comparison.datasetId
    || analysis.engineFingerprint !== review.engineFingerprint) throw new Error('Release evidence artifacts disagree on the dataset or engine.');
  const rows = analysis.reports.flatMap(({ findings }) => findings);
  const byCategory = Object.fromEntries(['technical', 'crawlability', 'indexability', 'content', 'geo'].map((category) => {
    const eligible = rows.filter((item) => item.category === category && item.status !== 'not-applicable');
    return [category, fraction(eligible.filter((item) => item.prediction !== 'uncertain').length, eligible.length)];
  }));
  const tested = ['google', 'google-inspection', 'bing', 'crux', 'openai', 'openrouter'].map((service) =>
    integrations.results.find((result) => result.service === service));
  const integration = fraction(tested.filter((item) => item?.result?.response === 'PASS' && item.state === 'ATTEMPTED').length, tested.length);
  const dimensions = {
    technicalReliability: { state: 'MEASURED_SUBSET', realPages: analysis.pages },
    seoEvaluationReliability: { state: comparison.after.compared ? 'DETERMINISTIC_AGREEMENT_ONLY' : 'NOT VERIFIED',
      coverage: fraction(comparison.after.compared, comparison.pairedFindings) },
    contentEvaluationReliability: { state: 'NOT CERTIFIED', coverage: byCategory.content },
    geoEvaluationReliability: { state: 'NOT CERTIFIED', coverage: byCategory.geo },
    integrationReliability: { state: integration.count === integration.total ? 'OBSERVED' : 'NOT VERIFIED', coverage: integration },
    security: { state: 'REQUIRES TEST AND DEPLOYMENT EVIDENCE' },
    performance: { state: 'REQUIRES TIMED REPLAY AND PRODUCTION MEASUREMENT' },
    evidenceCoverage: { state: 'MEASURED_SUBSET', byCategory, aiReviewed: fraction(review.summary.reviewedFindings, review.summary.candidateFindings) },
  };
  const blockers = [
    ...(analysis.pages < 100 ? ['Public snapshot target not met.'] : []),
    ...(!review.summary.metrics.compared ? ['No independently corroborated AI classifications.'] : []),
    ...(integration.count < integration.total ? ['Required integrations were not all verified with real credentials.'] : []),
    'This artifact does not certify independent security, production performance, or evaluation accuracy.',
  ];
  return { decision: 'NOT PRODUCTION READY', datasetId: analysis.datasetId, dimensions, blockers };
}
