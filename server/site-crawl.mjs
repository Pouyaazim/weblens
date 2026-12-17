import { createHash } from 'node:crypto';
import { parse } from 'parse5';
import { inspectRobots } from '../src/shared/robots.mjs';
import { auditSitemaps } from './sitemap.mjs';
import { probeUrl, readTarget } from './seo-probe.mjs';

const ignored = new Set(['script', 'style', 'noscript', 'template', 'nav', 'aside', 'footer', 'form', 'svg', 'iframe']);

function* walk(root, skip = () => false) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (skip(node)) continue;
    yield node;
    for (let index = (node.childNodes?.length ?? 0) - 1; index >= 0; index--) stack.push(node.childNodes[index]);
  }
}

function attribute(node, name) {
  return node?.attrs?.find((attr) => attr.name === name)?.value;
}

function textOf(root, extraSkip = () => false) {
  return [...walk(root, (node) => ignored.has(node.tagName)
    || attribute(node, 'hidden') !== undefined || attribute(node, 'aria-hidden') === 'true' || extraSkip(node))]
    .filter((node) => node.nodeName === '#text').map((node) => node.value.trim()).filter(Boolean).join(' ').replace(/\s+/gu, ' ');
}

function auditFacts(root, main, base, url, text, destinations, linksCapped) {
  const document = [...walk(root)];
  const headNode = document.find((node) => node.tagName === 'head');
  const head = headNode ? [...walk(headNode)] : [];
  const content = [...walk(main, (node) => ignored.has(node.tagName)
    || attribute(node, 'hidden') !== undefined || attribute(node, 'aria-hidden') === 'true')];
  const meta = (name) => head.find((node) => node.tagName === 'meta'
    && (attribute(node, 'name') ?? attribute(node, 'property'))?.toLowerCase() === name);
  const value = (name) => (attribute(meta(name), 'content') ?? '').trim().slice(0, 300);
  const descriptions = head.filter((node) => node.tagName === 'meta' && attribute(node, 'name')?.toLowerCase() === 'description');
  const canonicals = head.filter((node) => node.tagName === 'link'
    && attribute(node, 'rel')?.toLowerCase().split(/\s+/).includes('canonical'));
  const images = content.filter((node) => node.tagName === 'img');
  const headings = content.filter((node) => /^h[1-6]$/.test(node.tagName ?? ''));
  const blocks = document.filter((node) => node.tagName === 'script'
    && attribute(node, 'type')?.trim().toLowerCase() === 'application/ld+json');
  let invalidJsonLd = 0;
  let schemaNodes = 0;
  let skippedJsonLd = blocks.length - Math.min(blocks.length, 30);
  for (const block of blocks.slice(0, 30)) {
    const raw = block.childNodes?.map((node) => node.value ?? '').join('') ?? '';
    if (raw.length > 60000) { skippedJsonLd++; continue; }
    try {
      const parsed = JSON.parse(raw);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      if (nodes.some((node) => !node || typeof node !== 'object' || Array.isArray(node))) {
        invalidJsonLd++;
        continue;
      }
      if ([parsed].flat().some((node) => node && typeof node === 'object'
        && (typeof node['@type'] === 'string' || Array.isArray(node['@type']) || Array.isArray(node['@graph'])))) schemaNodes++;
    } catch { invalidJsonLd++; }
  }
  const origin = new URL(url).origin;
  const citedHosts = new Set();
  for (const node of content) {
    if (node.tagName !== 'a' || !attribute(node, 'href') || !textOf(node)) continue;
    try {
      const link = new URL(attribute(node, 'href'), base);
      if (/^https?:$/.test(link.protocol) && !link.username && !link.password && link.origin !== origin && link.hostname.length <= 253) citedHosts.add(link.hostname);
    } catch { /* Non-addressable citation. */ }
  }
  const firstParagraphNode = content.find((node) => node.tagName === 'p' && textOf(node).length >= 20);
  const titleNode = head.find((node) => node.tagName === 'title');
  const bodyText = textOf(main, (node) => /^h[1-6]$/.test(node.tagName ?? ''));
  const questionHeadings = [];
  for (let index = 0; index < content.length && questionHeadings.length < 8; index++) {
    const heading = content[index];
    if (!/^h[1-6]$/.test(heading.tagName ?? '')) continue;
    const question = textOf(heading);
    if (!/[?؟]$/.test(question)) continue;
    let following = '';
    for (let next = index + 1; next < content.length; next++) {
      const node = content[next];
      if (/^h[1-6]$/.test(node.tagName ?? '')) break;
      if (node.tagName === 'p') { following = textOf(node); if (following) break; }
    }
    questionHeadings.push({ question: question.slice(0, 160), following: following.slice(0, 220) });
  }
  return {
    title: titleNode ? textOf(titleNode).slice(0, 300) : '',
    description: descriptions.map((node) => (attribute(node, 'content') ?? '').trim()).find(Boolean)?.slice(0, 300) ?? '',
    canonical: canonicals.slice(0, 8).map((node) => {
      const href = attribute(node, 'href')?.trim();
      if (!href) return { value: '', http: false };
      try {
        const resolved = new URL(href, base);
        return { value: resolved.href.slice(0, 300), http: /^https?:$/.test(resolved.protocol) && !resolved.username && !resolved.password && !resolved.hash };
      } catch { return { value: href.slice(0, 300), http: false }; }
    }),
    canonicalCount: canonicals.length,
    robots: head.filter((node) => node.tagName === 'meta' && ['robots', 'googlebot'].includes(attribute(node, 'name')?.toLowerCase()))
      .slice(0, 32).map((node) => (attribute(node, 'content') ?? '').slice(0, 500)),
    headingCount: headings.length,
    headings: headings.slice(0, 40).map((node) => ({ level: Number(node.tagName[1]), text: textOf(node).slice(0, 160) })),
    imageCount: images.length,
    missingAlt: images.filter((node) => attribute(node, 'alt') === undefined).length,
    viewport: head.some((node) => node.tagName === 'meta' && attribute(node, 'name')?.toLowerCase() === 'viewport'
      && Boolean(attribute(node, 'content')?.trim())),
    invalidJsonLd, skippedJsonLd, jsonLdCount: blocks.length, schemaNodes,
    otherMarkupCount: document.filter((node) => attribute(node, 'itemtype') || attribute(node, 'typeof')).length,
    internalLinks: [...destinations].filter((link) => new URL(link).origin === origin).length,
    linksCapped,
    mainText: text.slice(0, 4000),
    bodyText: bodyText.slice(0, 4000),
    bodyClipped: bodyText.length > 4000,
    textClipped: text.length > 4000,
    mainWords: text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0,
    firstParagraph: firstParagraphNode ? textOf(firstParagraphNode).slice(0, 450) : '',
    questionHeadings,
    paragraphCount: content.filter((node) => node.tagName === 'p').length,
    blockFormats: [...new Set(content.filter((node) => ['ul', 'ol', 'dl', 'table'].includes(node.tagName)).map((node) => node.tagName))],
    citedHosts: [...citedHosts].slice(0, 12),
    author: value('author'),
    published: value('article:published_time'),
    modified: value('article:modified_time'),
  };
}

export function inspectCrawlHtml(html, url, includeAudit = false) {
  const root = parse(html);
  let main;
  let article;
  let body;
  let base = url;
  let foundBase = false;
  const links = [];
  for (const node of walk(root)) {
    const tag = node.tagName;
    if (!main && (tag === 'main' || attribute(node, 'role') === 'main')) main = node;
    if (!article && tag === 'article') article = node;
    if (tag === 'body') body = node;
    if (!foundBase && tag === 'base' && attribute(node, 'href')) {
      foundBase = true;
      try { base = new URL(attribute(node, 'href'), url).href; } catch { /* Ignore a malformed base URL. */ }
    }
    if (tag === 'a' && attribute(node, 'href') && links.length < 1000
      && !attribute(node, 'rel')?.split(/\s+/).some((item) => item.toLowerCase() === 'nofollow')) {
      links.push(attribute(node, 'href'));
    }
  }
  const destinations = new Set();
  for (const href of links) {
    try { destinations.add(readTarget(new URL(href, base)).href); } catch { /* The link is not an HTTP crawl target. */ }
  }
  const mainNode = main ?? article ?? body ?? root;
  const text = textOf(mainNode);
  return {
    links: [...destinations], linksCapped: links.length === 1000,
    fingerprint: text.length >= 80 ? createHash('sha256').update(text.normalize('NFKC')).digest('hex') : null,
    ...(includeAudit ? { facts: auditFacts(root, mainNode, base, url, text, destinations, links.length === 1000) } : {}),
  };
}

export async function crawlSite(url, options, fetchPage = probeUrl) {
  const seed = readTarget(url);
  const { maxPages, maxDepth } = options;
  const includeAudit = options.includeAudit === true;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 30 || !Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 4) {
    throw new Error('invalid-crawl-budget');
  }
  const deadline = AbortSignal.timeout(45_000);
  const withinOrigin = (target) => target.origin === seed.origin;
  let robots;
  try {
    robots = await fetchPage(new URL('/robots.txt', seed).href, { maxBytes: 512000, deadline, allowTarget: withinOrigin });
  } catch { /* Unknown rules stop the crawler. */ }
  const status = robots?.chain.at(-1)?.status;
  const noPolicy = robots?.state === 'complete' && (status === 404 || status === 410);
  const robotsText = robots?.state === 'complete' && status === 200 ? robots.body : null;
  const rules = (target) => robotsText == null ? null : inspectRobots(robotsText, target.href, 'weblensseoprobe');
  const allowed = (target) => withinOrigin(target) && (noPolicy || rules(target)?.allowed === true);
  function googleAccess(target) {
    const google = robotsText == null ? null : inspectRobots(robotsText, target, 'googlebot');
    return { decision: noPolicy ? 'no-policy' : google ? google.allowed ? 'allowed' : 'blocked' : 'missing',
      rule: google?.rule?.pattern.slice(0, 300) ?? '' };
  }
  if (!noPolicy && robotsText == null) {
    return { pages: [], externalLinks: [], sitemap: null, duplicates: [], stop: 'robots-unavailable', pending: 1 };
  }
  const declared = rules(seed)?.sitemaps ?? [];
  const sitemapRoots = declared.flatMap((href) => {
    try { const root = readTarget(href); return withinOrigin(root) ? [root] : []; } catch { return []; }
  });
  const sitemap = await auditSitemaps(sitemapRoots.length ? sitemapRoots : [new URL('/sitemap.xml', seed)],
    seed, (target, args) => fetchPage(target, { ...args, allowTarget: allowed }),
    AbortSignal.any([deadline, AbortSignal.timeout(10000)]), { maxDepth: 4, maxFiles: 12, maxUrls: 90, stopOnMatch: false });

  const queue = [{ url: seed.href, depth: 0 }];
  const queued = new Set([seed.href]);
  const visited = new Set();
  const pages = [];
  const external = new Set();
  const fingerprints = new Map();
  let omitted = false;
  function enqueue(href, depth) {
    if (queued.has(href)) return;
    if (depth > maxDepth || queued.size >= maxPages * 4) {
      omitted = true;
      return;
    }
    queued.add(href);
    queue.push({ url: href, depth });
  }
  for (const href of sitemap.urls) enqueue(href, 1);

  while (queue.length && pages.length < maxPages && !deadline.aborted) {
    const item = queue.shift();
    if (visited.has(item.url)) continue;
    visited.add(item.url);
    const target = new URL(item.url);
    if (!allowed(target)) {
      pages.push({ ...item, state: 'robots-blocked', chain: [], ...(includeAudit ? { googleAccess: googleAccess(item.url) } : {}) });
      continue;
    }
    try {
      const result = await fetchPage(item.url, { maxBytes: 300000, deadline, allowTarget: allowed });
      const record = { ...item, state: result.state, chain: result.chain, ...(includeAudit ? { googleAccess: googleAccess(item.url) } : {}) };
      pages.push(record);
      const final = result.chain.at(-1);
      if (!final || final.status !== 200 || !result.body || !/^text\/html\b/i.test(final.contentType ?? '')) continue;
      const prior = visited.has(final.url) && final.url !== item.url;
      const html = inspectCrawlHtml(result.body, final.url, includeAudit && !prior);
      let destination = record;
      if (includeAudit && final.url !== item.url) {
        if (!prior && pages.length < maxPages) {
          destination = { url: final.url, depth: item.depth, state: 'complete', chain: [final], googleAccess: googleAccess(final.url) };
          pages.push(destination);
        } else {
          if (!prior) { enqueue(final.url, item.depth); omitted = true; }
          destination = null;
        }
      }
      if (!includeAudit || destination || prior) visited.add(final.url);
      if (includeAudit && destination && html.facts) {
        destination.facts = {
          ...html.facts,
          sitemapMembership: sitemap.urls.includes(final.url) ? 'listed'
            : !sitemap.incomplete && sitemap.checked.some(({ kind }) => kind === 'urlset') ? 'not-listed' : 'missing',
        };
        // Retain only same-origin edges for site importance, separately from evidence snippets.
        destination.internalTargets = html.links.filter((link) => link.length <= 512 && withinOrigin(new URL(link))).slice(0, 100);
      }
      omitted ||= html.linksCapped;
      if (html.fingerprint) {
        const urls = fingerprints.get(html.fingerprint) ?? new Set();
        urls.add(final.url);
        fingerprints.set(html.fingerprint, urls);
      }
      for (const link of html.links) {
        if (withinOrigin(new URL(link))) enqueue(link, item.depth + 1);
        else if (external.size < 100) external.add(link);
        else omitted = true;
      }
    } catch {
      if (!pages.some((page) => page.url === item.url)) pages.push({ ...item, state: 'unavailable', chain: [],
        ...(includeAudit ? { googleAccess: googleAccess(item.url) } : {}) });
    }
  }
  return {
    pages, externalLinks: [...external], sitemap,
    duplicates: [...fingerprints.values()].filter((urls) => urls.size > 1).map((urls) => [...urls]),
    stop: deadline.aborted ? 'time-budget' : queue.length || omitted ? 'scope-budget' : 'complete',
    pending: queue.length,
  };
}
