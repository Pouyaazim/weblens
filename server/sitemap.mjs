import { SaxesParser } from 'saxes';

const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';

export function scanSitemap(xml, pageUrl, { maxChildren = 3, maxUrls = 0 } = {}) {
  const page = new URL(pageUrl);
  page.hash = '';
  const parser = new SaxesParser({ xmlns: true });
  const nodes = [];
  const children = [];
  const urls = [];
  let kind = null;
  let entries = 0;
  let member = false;
  let location = null;
  parser.on('doctype', () => { throw new Error('sitemap-doctype-disallowed'); });
  parser.on('opentag', (node) => {
    nodes.push(node);
    if (nodes.length > 24) throw new Error('sitemap-too-deep');
    if (nodes.length === 1 && node.uri === namespace && ['urlset', 'sitemapindex'].includes(node.local)) kind = node.local;
    if (nodes.length === 3 && node.uri === namespace && node.local === 'loc' && nodes[1]?.uri === namespace
      && ((kind === 'urlset' && nodes[1].local === 'url') || (kind === 'sitemapindex' && nodes[1].local === 'sitemap'))) {
      location = '';
    }
  });
  const append = (text) => {
    if (location !== null && nodes.length === 3 && location.length < 4096) location += text.slice(0, 4096);
  };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => {
    if (nodes.length === 3 && location !== null) {
      try {
        const url = new URL(location.trim());
        if (['http:', 'https:'].includes(url.protocol) && !url.hash && !url.username && !url.password) {
          entries++;
          if (kind === 'urlset') member ||= url.href === page.href;
          if (url.origin === page.origin) {
            if (kind === 'sitemapindex' && children.length < maxChildren) children.push(url.href);
            if (kind === 'urlset' && urls.length < maxUrls) urls.push(url.href);
          }
        }
      } catch {
        // Invalid loc is excluded from the inspected URL list.
      }
      location = null;
    }
    nodes.pop();
  });
  parser.write(xml).close();
  return kind ? { kind, member, entries, children, urls } : null;
}

export async function auditSitemaps(candidate, page, fetchSitemap, deadline, {
  maxDepth = 1, maxFiles = 4, maxUrls = 0, stopOnMatch = true,
} = {}) {
  const roots = Array.isArray(candidate) ? candidate : [candidate];
  const queue = roots.map(({ href }) => ({ url: href, depth: 0 }));
  const visited = new Set();
  const checked = [];
  let found = false;
  let incomplete = false;
  const urls = new Set();
  while (queue.length && visited.size < maxFiles && !deadline.aborted) {
    const { url, depth } = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);
    try {
      const response = await fetchSitemap(url, { maxBytes: 512000, acceptGzip: true, deadline,
        allowTarget: (target) => target.origin === page.origin });
      const finalUrl = response.chain.at(-1)?.url ?? url;
      const result = response.body !== null && response.state === 'complete'
        ? scanSitemap(response.body, page.href, { maxChildren: maxFiles - 1, maxUrls }) : null;
      if (!result) {
        incomplete = true;
        continue;
      }
      checked.push({ url: finalUrl, kind: result.kind, entries: result.entries, member: result.member });
      found ||= result.member;
      if (found && stopOnMatch) break;
      for (const entry of result.urls) {
        if (urls.size < maxUrls) urls.add(entry);
        else if (!urls.has(entry)) incomplete = true;
      }
      if (maxUrls > 0 && result.kind === 'urlset' && result.entries > result.urls.length) incomplete = true;
      if (result.kind === 'sitemapindex') {
        incomplete ||= result.entries > result.children.length || depth >= maxDepth;
        if (depth < maxDepth) queue.push(...result.children.map((child) => ({ url: child, depth: depth + 1 })));
      }
    } catch {
      incomplete = true;
    }
  }
  return { checked, found, incomplete: (!found || !stopOnMatch) && (incomplete || queue.length > 0), urls: [...urls] };
}
