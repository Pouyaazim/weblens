import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRawFacts } from './collector.mjs';
import { agreement, comparePredictions, consensus, directVerdict } from './evaluation.mjs';
import { compareRuns, createReviewPacket, reviewDataset, validateVotes } from './reviewers.mjs';

test('raw evidence is independently parsed, and robots absence requires a terminal 404/410', () => {
  const facts = readRawFacts('<title>Fixture</title><meta name="robots" content="noindex"><script type="application/ld+json">{</script>');
  assert.equal(facts.title, 'Fixture');
  assert.deepEqual(facts.jsonLd, ['issue']);
  const sample = { direct: { htmlFacts: facts, http: { chain: [] }, robots: { state: 'complete', chain: [{ status: 404 }] } } };
  assert.equal(directVerdict({ id: 'crawlability.googlebot-rep' }, sample).verdict, 'clear');
  sample.direct.robots.chain[0].status = 429;
  assert.equal(directVerdict({ id: 'crawlability.googlebot-rep' }, sample), null);
});

test('reports disagreement and refuses to count identities from one family twice', () => {
  const vote = (family, verdict) => ({ family, verdict });
  assert.deepEqual(consensus([vote('m1', 'issue'), vote('m1', 'issue')]), {
    verdict: 'uncertain', disagreement: false, familyCount: 1,
  });
  assert.equal(consensus([vote('m1', 'issue'), vote('m2', 'issue'), vote('m3', 'clear')]).verdict, 'uncertain');
  assert.equal(consensus([vote('m1', 'issue'), vote('m2', 'issue'), vote('m3', 'uncertain')]).verdict, 'issue');
  assert.deepEqual(agreement(new Map([['a', 'clear'], ['b', 'issue']]), new Map([['a', 'issue'], ['b', 'clear']])), {
    paired: 2, agreementRate: 0, cohensKappa: -1,
  });
  assert.equal(comparePredictions([{ prediction: 'issue' }], () => 'uncertain').precision, null);
});

const sample = {
  id: 'fixture', page: { mainContent: { text: 'This email example person@domain.example must not leave the machine.' } },
  direct: { http: { chain: [{ status: 200 }] }, htmlFacts: { title: 'fixture', descriptions: [], jsonLd: [] } },
};
const finding = { id: 'technical.title', category: 'technical', prediction: 'clear', expected: 'A descriptive title.' };
const dataset = { datasetId: 'fixture-dataset', cases: [sample] };
const analysis = { datasetId: dataset.datasetId, engineFingerprint: 'fixture-engine', reports: [{ id: sample.id, findings: [finding] }] };

test('review packets are blind, sensitive excerpts are withheld, and invented quotes become uncertain', () => {
  const packet = createReviewPacket(sample, [finding]);
  assert.equal(packet.content, '');
  assert.equal(Object.hasOwn(packet.questions[0], 'prediction'), false);
  const [vote] = validateVotes({ votes: [{
    id: finding.id, verdict: 'clear', confidence: 'high', severity: 'info',
    reason: 'A fabricated observation.', fix: '', quote: 'Unobservable assertion.',
  }] }, packet, new Set([finding.id]));
  assert.equal(vote.verdict, 'uncertain');
  assert.equal(vote.quote, '');
});

test('missing credentials never dispatch a review and configured distinct roles produce auditable votes', async () => {
  const none = await reviewDataset(dataset, analysis, {}, () => assert.fail('Unexpected API request'));
  assert.equal(none.summary.readiness, 'NOT CONFIGURED');
  assert.equal(none.summary.reviewedFindings, 0);
  const result = await reviewDataset(dataset, analysis, {
    OPENAI_API_KEY: 'fixture-key-a', OPENROUTER_API_KEY: 'fixture-key-b',
    WEBLENS_REVIEW_TECHNICAL_MODEL: 'gpt-fixture', WEBLENS_REVIEW_CONTENT_MODEL: 'anthropic/fixture',
    WEBLENS_REVIEW_GEO_MODEL: 'google/fixture',
  }, async (profile) => ({
    state: 'COMPLETE', model: profile.model, raw: { votes: [{
      id: finding.id, verdict: 'clear', confidence: 'high', severity: 'info',
      reason: 'Fixture observation.', fix: '', quote: 'Title populated: true',
    }] },
  }));
  assert.equal(result.summary.attempts, 3);
  assert.equal(result.summary.metrics.tn, 1);
  assert.equal(result.summary.pairs[0].agreementRate, 1);
  assert.doesNotMatch(JSON.stringify(result), /fixture-key|person@domain/);
});

test('paired replay rejects changed dataset and measures previously unavailable observations', () => {
  const before = { ...analysis, pages: 1, reports: [{ id: sample.id, findings: [{
    ...finding, prediction: 'uncertain', direct: { verdict: 'clear' },
  }] }] };
  const after = { ...before, reports: [{ id: sample.id, findings: [{ ...finding, direct: { verdict: 'clear' } }] }] };
  assert.equal(compareRuns(before, after).before.compared, 0);
  assert.equal(compareRuns(before, after).after.compared, 1);
  assert.throws(() => compareRuns(before, { ...after, datasetId: 'other' }), /identical frozen dataset/);
});
