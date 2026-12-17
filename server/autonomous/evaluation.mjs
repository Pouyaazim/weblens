const verdicts = ['issue', 'clear', 'uncertain'];
const ratio = (a, b) => b ? a / b : null;

export function prediction(status) {
  return status === 'pass' ? 'clear' : ['fail', 'warning'].includes(status) ? 'issue' : 'uncertain';
}

export function scopedGoogleNoIndex(header) {
  let scope = '';
  for (const part of header.split(',')) {
    let item = part.trim().toLowerCase();
    const agent = /^([a-z][\w-]*)\s*:\s*(.*)$/.exec(item);
    if (agent && !['unavailable_after', 'max-snippet', 'max-image-preview', 'max-video-preview'].includes(agent[1])) {
      scope = agent[1];
      item = agent[2].trim();
    }
    if ((!scope || scope === 'googlebot') && /^(noindex|none)$/.test(item)) return true;
  }
  return false;
}

/** Independent raw checks are limited to observable assertions and do not infer intent or ranking. */
export function directVerdict(item, sample) {
  const facts = sample.direct.htmlFacts;
  const final = sample.direct.http.chain.at(-1);
  let verdict;
  let evidence;
  switch (item.id) {
    case 'technical.title':
      verdict = facts.title?.trim() ? 'clear' : 'issue';
      evidence = `Raw title present with non-whitespace text: ${verdict === 'clear'}`;
      break;
    case 'technical.description':
      verdict = facts.descriptions.some((value) => value.trim()) ? 'clear' : 'issue';
      evidence = `Raw meta name=description with non-whitespace text: ${verdict === 'clear'}`;
      break;
    case 'technical.json-ld-syntax':
      verdict = facts.jsonLd.includes('issue') ? 'issue'
        : facts.jsonLd.includes('unavailable') || !facts.jsonLd.length ? 'uncertain' : 'clear';
      evidence = `Raw syntax per block: ${facts.jsonLd.join(', ') || 'no blocks'}`;
      break;
    case 'indexability.googlebot-meta':
      verdict = facts.directives.some(({ value }) => /(?:^|,)\s*(?:noindex|none)\s*(?:,|$)/i.test(value)) ? 'issue' : 'clear';
      evidence = `Relevant meta directives: ${facts.directives.length}; exclusion token: ${verdict === 'issue'}`;
      break;
    case 'crawlability.http-probe':
      verdict = !final || sample.direct.http.state !== 'complete' ? 'uncertain'
        : final.status >= 200 && final.status < 300 ? 'clear' : 'issue';
      evidence = `Recorded chain status: ${sample.direct.http.chain.map(({ status }) => status).join(' → ')}`;
      break;
    case 'indexability.header-robots':
      if (!final || sample.direct.http.state !== 'complete') break;
      verdict = scopedGoogleNoIndex(final.robots ?? '') ? 'issue' : 'clear';
      evidence = `Final response X-Robots-Tag: ${final.robots || '(absent)'}`;
      break;
    case 'crawlability.googlebot-rep': {
      const robotsResponse = sample.direct.robots;
      const lastStatus = robotsResponse?.chain.at(-1)?.status;
      if (robotsResponse?.state === 'complete' && (lastStatus === 404 || lastStatus === 410)) {
        verdict = 'clear';
        evidence = `Observed /robots.txt HTTP ${lastStatus}; no robots policy was supplied by this response.`;
      }
      break;
    }
    default:
      break;
  }
  return verdict ? { verdict, evidence, confidence: verdict === 'uncertain' ? 'low' : 'high', reviewer: 'direct-raw-v1' } : null;
}

export function consensus(votes) {
  const independent = new Map();
  for (const vote of votes) if (!independent.has(vote.family)) independent.set(vote.family, vote);
  const valid = [...independent.values()];
  const issue = valid.filter((vote) => vote.verdict === 'issue').length;
  const clear = valid.filter((vote) => vote.verdict === 'clear').length;
  return {
    verdict: issue >= 2 && !clear ? 'issue' : clear >= 2 && !issue ? 'clear' : 'uncertain',
    disagreement: issue > 0 && clear > 0,
    familyCount: valid.length,
  };
}

export function agreement(first, second) {
  const keys = [...first.keys()].filter((key) => second.has(key));
  const paired = keys.length;
  const observed = ratio(keys.filter((key) => first.get(key) === second.get(key)).length, paired);
  const expected = paired ? verdicts.reduce((total, value) => total +
    keys.filter((key) => first.get(key) === value).length * keys.filter((key) => second.get(key) === value).length / paired ** 2, 0) : null;
  return { paired, agreementRate: observed,
    cohensKappa: paired > 1 && expected < 1 ? (observed - expected) / (1 - expected) : null };
}

export function comparePredictions(rows, reference) {
  const counts = { tp: 0, tn: 0, fp: 0, fn: 0, uncertain: 0 };
  for (const row of rows) {
    const actual = reference(row);
    if (!actual || actual === 'uncertain' || row.prediction === 'uncertain') counts.uncertain++;
    else if (row.prediction === 'issue') counts[actual === 'issue' ? 'tp' : 'fp']++;
    else counts[actual === 'issue' ? 'fn' : 'tn']++;
  }
  const { tp, tn, fp, fn, uncertain } = counts;
  return { ...counts, compared: tp + tn + fp + fn, uncertainRate: ratio(uncertain, rows.length),
    precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), f1: ratio(2 * tp, 2 * tp + fp + fn),
    falsePositiveRate: ratio(fp, fp + tn), falseNegativeRate: ratio(fn, fn + tp) };
}
