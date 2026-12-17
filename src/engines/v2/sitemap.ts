const sitemapNamespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';

export function inspectSitemap(xml: string, pageUrl: string) {
  // Use an inert XML document and reject DTDs before parsing.
  if (new TextEncoder().encode(xml).length > 1_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) return null;
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  if (root.namespaceURI !== sitemapNamespace) return null;
  if (root.localName === 'sitemapindex') return { kind: 'index' as const };
  if (root.localName !== 'urlset') return null;

  const target = new URL(pageUrl);
  target.hash = '';
  let entries = 0;
  let member = false;
  for (const entry of root.children) {
    if (entry.localName !== 'url' || entry.namespaceURI !== sitemapNamespace) continue;
    const loc = Array.from(entry.children).find((child) => child.localName === 'loc' && child.namespaceURI === sitemapNamespace);
    try {
      const url = new URL(loc?.textContent?.trim() ?? '');
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) continue;
      entries++;
      member ||= url.href === target.href;
    } catch {
      continue;
    }
  }
  return { kind: 'urlset' as const, member, entries };
}
