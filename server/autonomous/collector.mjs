import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { parse } from 'parse5';
import { crawlSite, inspectCrawlHtml } from '../site-crawl.mjs';
import { probeUrl, readTarget } from '../seo-probe.mjs';

export const hash = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');

function publicPath(target) {
  return target.protocol === 'https:' && !target.search && !/\/(?:login|log-in|sign-in|signin|account|admin|checkout|cart|password|auth|oauth|session)(?:\/|$)/i.test(target.pathname);
}

function normalizeMarkup(html) {
  return html.replace(/\s+/gu, ' ').trim();
}

export function readRawFacts(html) {
  const stack = [parse(html)];
  const facts = { title: null, descriptions: [], directives: [], jsonLd: [] };
  for (let node = stack.pop(); node; node = stack.pop()) {
    for (const child of [...(node.childNodes ?? [])].reverse()) stack.push(child);
    if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
    const attrs = new Map(node.attrs?.map(({ name, value }) => [name, value]));
    const content = node.childNodes?.map((child) => child.value ?? '').join('') ?? '';
    if (facts.title === null && node.tagName === 'title') facts.title = content;
    if (node.tagName === 'meta') {
      const name = attrs.get('name')?.toLowerCase().trim();
      const value = attrs.get('content') ?? '';
      if (name === 'description') facts.descriptions.push(value.slice(0, 1000));
      if (name === 'robots' || name === 'googlebot') facts.directives.push({ name, value: value.slice(0, 1000) });
    }
    if (node.tagName === 'script' && attrs.get('type') === 'application/ld+json') {
      if (facts.jsonLd.length >= 50 || content.length > 100000) {
        if (!facts.jsonLd.includes('unavailable')) facts.jsonLd.push('unavailable');
        continue;
      }
      try { JSON.parse(content); facts.jsonLd.push('clear'); } catch { facts.jsonLd.push('issue'); }
    }
  }
  return facts;
}

export async function collectPublicDataset(sources, snapshot, limit = 100, fetchPage = probeUrl) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || sources.length > 24) throw new Error('Invalid dataset budget.');
  const groups = [];
  const origins = new Set();
  for (const source of sources) {
    const seed = readTarget(source.url);
    if (!publicPath(seed) || origins.has(seed.origin)) continue;
    origins.add(seed.origin);
    groups.push({ ...source, seed });
  }
  const outcomes = [];
  const captured = [];
  const perSite = Math.min(18, Math.max(8, Math.ceil(limit / Math.max(1, groups.length)) * 2));
  // Separate origins can run concurrently. Requests to each origin are paced and retain the crawler's robots and DNS policy.
  let cursor = 0;
  async function worker() {
    while (cursor < groups.length && captured.length < limit + perSite) {
      const source = groups[cursor++];
      const { seed } = source;
      const candidates = [];
      let robots = null;
      let requests = 0;
      let policySkipped = 0;
      let status;
      try {
        const site = await crawlSite(seed.href, { maxPages: perSite, maxDepth: 2 }, async (url, options) => {
          const target = new URL(url);
          if (!publicPath(target)) {
            policySkipped++;
            return { chain: [], state: 'out-of-scope', body: null };
          }
          if (requests++) await wait(180);
          const result = await fetchPage(url, {
            ...options, allowTarget: (redirect) => publicPath(redirect) && (options.allowTarget?.(redirect) ?? true),
          });
          const final = result.chain.at(-1);
          if (target.pathname === '/robots.txt') robots = result;
          if (options.maxBytes === 300000 && result.state === 'complete' && final?.status === 200
            && result.body && /^text\/html\b/i.test(final.contentType ?? '')) {
            candidates.push({ html: result.body, url: final.url, result, capturedAt: new Date().toISOString() });
          }
          return result;
        });
        status = site.stop;
      } catch {
        status = 'collection-unavailable';
      }
      outcomes.push({ origin: seed.origin, kind: source.kind, industry: source.industry, requested: requests,
        policySkipped, captured: candidates.length, state: status });
      for (const candidate of candidates) captured.push({ ...candidate, source, robots });
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, groups.length) }, worker));
  const distinct = new Set();
  const urls = new Set();
  const cases = [];
  // Round-robin by origin so faster hosts do not dominate the fixed sample.
  const queues = groups.map(({ seed }) => captured.filter((item) => item.source.seed.origin === seed.origin));
  let duplicates = 0;
  let failedSnapshots = 0;
  while (cases.length < limit && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      const candidate = queue.shift();
      if (!candidate || cases.length >= limit) continue;
      const { html, source, url, result, robots, capturedAt } = candidate;
      const fingerprint = inspectCrawlHtml(html, url).fingerprint ?? hash(normalizeMarkup(html));
      if (distinct.has(fingerprint) || urls.has(url)) { duplicates++; continue; }
      try {
        const page = snapshot(html, url, capturedAt);
        distinct.add(fingerprint);
        urls.add(url);
        cases.push({
          id: hash({ url, html }), url, industry: source.industry, kind: source.kind,
          structure: page.mainContent?.root ?? 'unknown', capturedAt, fingerprint, page,
          // Store structured local snapshots, never raw HTML or provider credentials.
          direct: { http: { chain: result.chain, state: result.state, body: null },
            robots: robots && { ...robots }, htmlFacts: readRawFacts(html) },
        });
      } catch {
        failedSnapshots++;
      }
    }
  }
  return { version: 1, datasetId: hash(cases.map(({ id }) => id)), requested: limit, duplicates, failedSnapshots,
    sources: outcomes.sort((a, b) => a.origin.localeCompare(b.origin)), cases };
}
