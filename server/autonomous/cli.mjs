import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { collectPublicDataset, hash } from './collector.mjs';
import { comparePredictions, directVerdict, prediction } from './evaluation.mjs';
import { safeExcerpt } from './reviewers.mjs';

async function read(path) {
  const info = await stat(path);
  if (info.size > 64_000_000) throw new Error('Artifact is outside the replay size limit.');
  return JSON.parse(await readFile(path, 'utf8'));
}

async function write(path, item) {
  const absolute = resolve(path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, JSON.stringify(item, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
}

async function withSource(operation) {
  const runtime = await createServer({ configFile: false, resolve: { alias: { '@': resolve('src') } },
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, watch: null } });
  try { return await operation(runtime); } finally { await runtime.close(); }
}

const [command, ...args] = process.argv.slice(2);
if (command === 'collect') {
  const [output, max = '100', sourcePath = 'server/autonomous/sources.json'] = args;
  if (!output) throw new Error('collect <new-dataset.json> [max] [sources.json]');
  const dataset = await withSource(async (runtime) => {
    const { extractPageSnapshot } = await runtime.ssrLoadModule('/src/services/extraction/snapshot.ts');
    const { PageDataSchema } = await runtime.ssrLoadModule('/src/services/extraction/validator.ts');
    return collectPublicDataset(await read(sourcePath), (html, url, capturedAt) => {
      const dom = new JSDOM(html, { url });
      try {
        const page = extractPageSnapshot(dom.window.document, new URL(url), { getEntriesByType: () => [] });
        return PageDataSchema.parse({ ...page, extractedAt: capturedAt });
      } finally {
        dom.window.close();
      }
    }, Number(max));
  });
  await write(output, dataset);
  console.log(JSON.stringify({
    datasetId: dataset.datasetId, requested: dataset.requested, captured: dataset.cases.length,
    duplicates: dataset.duplicates, failedSnapshots: dataset.failedSnapshots, sources: dataset.sources,
  }));
  if (!dataset.cases.length) process.exitCode = 2;
} else if (command === 'analyze') {
  const [datasetPath, output] = args;
  if (!datasetPath || !output) throw new Error('analyze <dataset.json> <new-results.json>');
  const dataset = await read(datasetPath);
  const reports = await withSource(async (runtime) => {
    const { analyzePage } = await runtime.ssrLoadModule('/src/services/analysis-service.ts');
    const { attachProbeEvidence } = await runtime.ssrLoadModule('/src/services/extraction/local-probe.ts');
    const model = process.env.WEBLENS_BENCH_SEMANTIC_MODEL?.trim();
    const key = process.env.OPENROUTER_API_KEY?.trim();
    const semanticEnabled = Boolean(model && key);
    const semanticApi = semanticEnabled ? await runtime.ssrLoadModule('/src/services/ai/evidence-analysis.ts') : null;
    const semanticEvidence = semanticEnabled ? await runtime.ssrLoadModule('/src/engines/v2/semantic-evidence.ts') : null;
    let semanticAttempts = 0;
    const output = [];
    for (const sample of dataset.cases) {
      const analysis = analyzePage(sample.page);
      let evidence = attachProbeEvidence(analysis.evidenceReport, {
        page: sample.direct.http, robots: sample.direct.robots, checkedAt: sample.capturedAt, agent: 'WebLensSEOProbe/2.0',
      }, sample.url);
      const excerpt = sample.page.mainContent?.text.slice(0, 1600) ?? '';
      let semanticState = semanticEnabled ? 'NOT ATTEMPTED' : 'NOT CONFIGURED';
      if (semanticApi && semanticEvidence && semanticAttempts < 10 && excerpt.length >= 18 && safeExcerpt(excerpt) === excerpt) {
        semanticAttempts++;
        try {
          const semantic = await semanticApi.evaluatePageSemantics(sample.page, {
            enabled: true, apiKey: key, model, fallbackModel: '', language: 'en',
          }, 1600);
          evidence = semanticEvidence.attachSemanticEvidence(evidence, semantic);
          semanticState = 'OBSERVED';
        } catch {
          semanticState = 'NOT VERIFIED';
        }
      }
      output.push({
        id: sample.id, url: sample.url, version: evidence.criteriaVersion, coverage: evidence.coverage, semanticState,
        findings: evidence.observations.map((observation) => ({
          ...observation, prediction: prediction(observation.status), direct: directVerdict(observation, sample),
          ...(observation.dataSource === 'ai-model' && evidence.evaluator ? { originModel: evidence.evaluator.model } : {}),
        })),
      });
    }
    return output;
  });
  const rows = reports.flatMap((report) => report.findings);
  const direct = comparePredictions(rows.filter((row) => row.direct), (row) => row.direct.verdict);
  const result = {
    datasetId: dataset.datasetId, recordedAt: new Date().toISOString(), engineFingerprint: hash(reports.map(({ id, findings }) =>
      [id, findings.map(({ id: criterion, status, evidence }) => [criterion, status, evidence])])),
    pages: reports.length, totalFindings: rows.length, measuredFindings: rows.filter((row) => row.prediction !== 'uncertain').length,
    peakRssKiB: process.resourceUsage().maxRSS,
    directChecks: rows.filter((row) => row.direct).length, direct, reports,
  };
  await write(output, result);
  console.log(JSON.stringify({ pages: result.pages, totalFindings: result.totalFindings, measuredFindings: result.measuredFindings,
    directChecks: result.directChecks, direct }));
} else if (command === 'review') {
  const [datasetPath, resultsPath, output] = args;
  if (!datasetPath || !resultsPath || !output) throw new Error('review <dataset.json> <results.json> <new-review.json>');
  const { reviewDataset } = await import('./reviewers.mjs');
  const review = await reviewDataset(await read(datasetPath), await read(resultsPath), process.env);
  await write(output, review);
  console.log(JSON.stringify(review.summary));
} else if (command === 'compare') {
  const [before, after, output] = args;
  if (!before || !after || !output) throw new Error('compare <before.json> <after.json> <new-comparison.json>');
  const { compareRuns } = await import('./reviewers.mjs');
  const comparison = compareRuns(await read(before), await read(after));
  await write(output, comparison);
  console.log(JSON.stringify(comparison));
} else if (command === 'diagnose') {
  const [output] = args;
  if (!output) throw new Error('diagnose <new-integration-results.json>');
  const env = process.env;
  const jobs = [
    ['google', env.WEBLENS_GOOGLE_TOKEN, env.WEBLENS_GOOGLE_PROPERTY],
    ['google-inspection', env.WEBLENS_GOOGLE_TOKEN, env.WEBLENS_GOOGLE_PROPERTY],
    ['bing', env.WEBLENS_BING_API_KEY, env.WEBLENS_BING_PROPERTY],
    ['crux', env.WEBLENS_CRUX_API_KEY],
    ['openai', env.OPENAI_API_KEY, undefined, env.WEBLENS_REVIEW_TECHNICAL_MODEL],
    ['openrouter', env.OPENROUTER_API_KEY, undefined, env.WEBLENS_REVIEW_CONTENT_MODEL],
  ];
  const results = await withSource(async (runtime) => {
    const { runDiagnostic } = await runtime.ssrLoadModule('/src/services/visibility/diagnostics.ts');
    const result = [];
    for (const [service, key, property, model] of jobs) {
      const page = env.WEBLENS_DIAGNOSTIC_PAGE ?? '';
      const missing = !key ? 'credential' : (['google', 'google-inspection', 'bing'].includes(service) && (!property || !page))
        ? 'authorized property or page' : service === 'crux' && !page ? 'public test page'
          : ['openai', 'openrouter'].includes(service) && !model ? 'model' : null;
      result.push(missing ? { service, state: 'NOT CONFIGURED', missing }
        : { service, state: 'ATTEMPTED', result: await runDiagnostic(service, {
          credential: key, property: property ?? '', model: model ?? '', page, region: 'US',
        }) });
    }
    return result;
  });
  await write(output, { mode: 'real-account-only', checkedAt: new Date().toISOString(), results });
  console.log(JSON.stringify(results));
} else if (command === 'gate') {
  const [results, review, integrations, comparison, output] = args;
  if (!results || !review || !integrations || !comparison || !output) throw new Error('gate <results.json> <review.json> <integrations.json> <comparison.json> <new-gate.json>');
  const { assessRelease } = await import('./gate.mjs');
  const gate = assessRelease(await read(results), await read(review), await read(integrations), await read(comparison));
  await write(output, gate);
  console.log(JSON.stringify(gate));
} else {
  throw new Error('Expected collect, analyze, review, compare, diagnose or gate.');
}
