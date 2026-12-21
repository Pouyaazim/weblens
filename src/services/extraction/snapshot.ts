/** Self-contained DOM reader shared by active-tab extraction and inert replay. */
export function extractPageSnapshot(doc = document, pageLocation: Location | URL = location, timing: Pick<Performance, 'getEntriesByType'> = performance) {
  // این تابع در صفحه اجرا می‌شود؛ فقط DOM خوانده می‌شود و هیچ کد صفحه‌ای اجرا نمی‌شود.
  const mainSelectors = ['main', '[role="main"]', 'article', 'body'];
  const mainSelector = mainSelectors.find((selector) => doc.querySelector(`${selector}:not([hidden]):not([aria-hidden="true"])`)) ?? 'body';
  const mainElement = doc.querySelector(`${mainSelector}:not([hidden]):not([aria-hidden="true"])`);
  const baseNoise = 'script,style,noscript,template,iframe,form,input,textarea,select,button,svg,[hidden],[aria-hidden="true"]';
  function sampleText(root: Element | null, excluded: string, limit: number) {
    if (!root) return { text: '', truncated: false };
    let node: Node | null = root;
    const parts: string[] = [];
    let size = 0;
    let visits = 0;
    while (node && size < limit && visits++ < 50000) {
      const element = node.nodeType === 1 ? node as HTMLElement : null;
      const hidden = element?.matches(excluded) || element?.style?.display === 'none'
        || element?.style?.visibility === 'hidden';
      if (!hidden && node.nodeType === 3) {
        const value = node.nodeValue ?? '';
        const part = value.slice(0, limit - size);
        parts.push(part);
        size += part.length;
      }
      if (!hidden && node.firstChild) {
        node = node.firstChild;
      } else {
        while (node !== root && node && !node.nextSibling) {
          const parent: Node | null = node.parentNode;
          if (parent?.nodeType === 1 && /^(P|H[1-6]|LI|DIV|SECTION|ARTICLE)$/.test((parent as Element).tagName)) parts.push(' ');
          node = parent;
        }
        node = node === root ? null : node?.nextSibling ?? null;
      }
    }
    return { text: parts.join('').replace(/\s+/g, ' ').trim(), truncated: !!node || size >= limit };
  }
  const mainSample = sampleText(mainElement, `${baseNoise},nav,aside,footer,[role="navigation"],[role="complementary"]`, 40000);
  const canonicalElements = doc.head?.querySelectorAll('link[rel~="canonical" i][href]');
  const navigation = timing.getEntriesByType('navigation')[0] as
    (PerformanceNavigationTiming & { responseStatus?: number }) | undefined;
  // A same-document URL change can make timing describe a different URL.
  const navigationMatches = navigation?.name.split('#')[0] === pageLocation.href.split('#')[0];
  const responseStatus = navigation?.responseStatus;
  const get = (sel: string) => doc.querySelector(sel);
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const metas = [...doc.querySelectorAll('meta')].map((m) => ({
    name: m.getAttribute('name') ?? '',
    property: m.getAttribute('property') ?? '',
    content: m.getAttribute('content') ?? '',
  }));
  const metaVal = (key: string) => metas.find((m) => m.name.toLowerCase() === key || m.property.toLowerCase() === key)?.content ?? '';
  const og: Record<string, string> = {};
  const tw: Record<string, string> = {};
  for (const m of metas) {
    if (m.property.startsWith('og:')) og[m.property] = m.content;
    if (m.name.startsWith('twitter:')) tw[m.name] = m.content;
  }
  const bodySample = sampleText(doc.body, baseNoise, 200000);
  const visibleText = bodySample.text;
  const pageHost = pageLocation.hostname;
  const links = [...doc.querySelectorAll('a[href]')].slice(0, 1000).map((a) => {
    const href = a.getAttribute('href') ?? '';
    let internal = true;
    try { internal = new URL(href, pageLocation.href).hostname === pageHost; } catch { internal = false; }
    return { href, text: text(a).slice(0, 200), isInternal: internal, rel: a.getAttribute('rel') ?? '', target: a.getAttribute('target') };
  }).filter((l) => l.href && !l.href.startsWith('#') && !l.href.startsWith('javascript:') && !l.href.startsWith('mailto:') && !l.href.startsWith('tel:'));
  const jsonLdNodes = doc.querySelectorAll('script[type="application/ld+json"]');
  const jsonLd = Array.from(jsonLdNodes).slice(0, 50).map((s) => {
    const raw = (s.textContent ?? '').trim();
    if (raw.length > 100000) return { raw: raw.slice(0, 20000), parsed: null, parseError: null, types: [], skipped: true };
    let parsed: unknown = null; let parseError: string | null = null;
    try { parsed = JSON.parse(raw); } catch (e) { parseError = e instanceof Error ? e.message : 'خطا'; }
    const types: string[] = [];
    const collect = (o: unknown, depth = 0) => {
      if (depth > 24 || types.length >= 100) return;
      if (Array.isArray(o)) { o.slice(0, 100).forEach((item) => collect(item, depth + 1)); return; }
      if (o && typeof o === 'object') {
        const r = o as Record<string, unknown>;
        if (typeof r['@type'] === 'string') types.push(r['@type']);
        else if (Array.isArray(r['@type'])) r['@type'].forEach((t) => { if (typeof t === 'string') types.push(t); });
        if (r['@graph']) collect(r['@graph'], depth + 1);
      }
    };
    if (parsed) collect(parsed);
    return { raw: raw.slice(0, 20000), parsed, parseError, types };
  });
  if (jsonLdNodes.length > 50) jsonLd.push({ raw: '', parsed: null, parseError: null, types: [], skipped: true });
  const paragraphs = [...doc.querySelectorAll('p,li,blockquote')].slice(0, 500).map((el) => {
    const t = text(el);
    return { text: t, wordCount: t ? t.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0 };
  }).filter((p) => p.text.length >= 10);
  return {
    mainContent: { ...mainSample, root: mainSelector },
    technicalSnapshot: {
      microdataTypes: Array.from(doc.querySelectorAll('[itemscope][itemtype]')).slice(0, 50)
        .map((element) => (element.getAttribute('itemtype') ?? '').slice(0, 250)),
      rdfaTypes: Array.from(doc.querySelectorAll('[typeof]')).slice(0, 50)
        .map((element) => (element.getAttribute('typeof') ?? '').slice(0, 250)),
      baseUrl: doc.baseURI,
      canonicalHrefs: Array.from(canonicalElements ?? []).slice(0, 32).map((link) => link.getAttribute('href') ?? ''),
      canonicalTruncated: (canonicalElements?.length ?? 0) > 32,
      navigation: navigation && navigationMatches ? {
        status: responseStatus && responseStatus >= 100 && responseStatus <= 599 ? responseStatus : null,
        redirects: navigation.redirectCount,
        ttfbMs: navigation.responseStart > 0 ? navigation.responseStart : null,
      } : null,
    },
    url: pageLocation.href,
    protocol: pageLocation.protocol === 'http:' || pageLocation.protocol === 'https:' ? pageLocation.protocol : 'other',
    title: doc.title.replace(/\s+/g, ' ').trim(),
    lang: doc.documentElement.getAttribute('lang') ?? '',
    metaDescription: metaVal('description'),
    canonical: get('link[rel="canonical"]')?.getAttribute('href') ?? null,
    robotsMeta: metaVal('robots'),
    viewport: metaVal('viewport') || null,
    headings: [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')].slice(0, 300).map((h) => ({ level: Number(h.tagName[1]) as 1|2|3|4|5|6, text: text(h) })),
    images: [...doc.querySelectorAll('img')].slice(0, 500).map((img) => ({
      src: img.getAttribute('src') ?? img.getAttribute('data-src') ?? '',
      alt: img.hasAttribute('alt') ? (img.getAttribute('alt') ?? '') : null,
      width: (img as HTMLImageElement).naturalWidth || (img as HTMLImageElement).width || null,
      height: (img as HTMLImageElement).naturalHeight || (img as HTMLImageElement).height || null,
      loading: img.getAttribute('loading'),
      hasSrcset: img.hasAttribute('srcset') || img.hasAttribute('data-srcset'),
      dynamicSource: !img.getAttribute('src') && Boolean(img.getAttribute('data-src')),
      nearbyText: (img.closest('figure, p, li, article, section')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 280),
      sectionHeading: (() => {
        let node: Element | null = img.parentElement;
        while (node && node !== doc.body) {
          let sibling = node.previousElementSibling;
          while (sibling) {
            if (/^H[1-6]$/.test(sibling.tagName)) return (sibling.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
            const nested = [...sibling.querySelectorAll('h1,h2,h3,h4,h5,h6')].pop();
            if (nested) return (nested.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
            sibling = sibling.previousElementSibling;
          }
          const own = node.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6');
          if (own) return (own.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
          node = node.parentElement;
        }
        return '';
      })(),
    })).filter((i) => i.src),
    links,
    metas,
    openGraph: og,
    twitterCard: tw,
    jsonLd,
    paragraphs,
    visibleText,
    wordCount: visibleText ? visibleText.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0,
    author: metaVal('author') || null,
    publishedTime: og['article:published_time'] ?? null,
    modifiedTime: og['article:modified_time'] ?? null,
    extractedAt: new Date().toISOString(),
    truncated: bodySample.truncated,
    charset: doc.characterSet || doc.querySelector('meta[charset]')?.getAttribute('charset') || null,
    performance: (() => {
      try {
        const resources = timing.getEntriesByType('resource') as PerformanceResourceTiming[];
        let transferBytes = 0; let blockingResources = 0; let slowResources = 0;
        let scripts = 0; let stylesheets = 0; let images = 0;
        for (const r of resources) {
          transferBytes += Number.isFinite(r.transferSize) ? r.transferSize : 0;
          if (r.duration > 500) slowResources++;
          const blocking = (r as PerformanceResourceTiming & { renderBlockingStatus?: string }).renderBlockingStatus === 'blocking';
          if (r.initiatorType === 'script') { scripts++; if (blocking) blockingResources++; }
          else if (r.initiatorType === 'link' || r.initiatorType === 'css') { stylesheets++; if (blocking) blockingResources++; }
          else if (r.initiatorType === 'img') images++;
        }
        const nav = navigationMatches ? navigation : undefined;
        return {
          source: 'performance-api' as const,
          domNodeCount: doc.getElementsByTagName('*').length,
          resourceCount: resources.length,
          transferBytes,
          blockingResources,
          slowResources,
          scripts,
          stylesheets,
          images,
          ttfbMs: nav ? Math.round(nav.responseStart) : null,
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
          loadMs: nav ? Math.round(nav.loadEventEnd) : null,
          measuredAt: new Date().toISOString(),
        };
      } catch { return null; }
    })(),
    semantics: {
      main: Boolean(doc.querySelector('main, [role="main"]')),
      nav: Boolean(doc.querySelector('nav, [role="navigation"]')),
      article: Boolean(doc.querySelector('article, [role="article"]')),
      section: doc.querySelectorAll('section').length,
      tables: doc.querySelectorAll('table').length,
      lists: doc.querySelectorAll('ul, ol').length,
      blockquotes: doc.querySelectorAll('blockquote').length,
      time: doc.querySelectorAll('time').length,
      ariaRoles: doc.querySelectorAll('[role]').length,
    },
    itemData: (() => {
      const microdataTypes: string[] = [];
      Array.from(doc.querySelectorAll('[itemtype]')).slice(0, 50).forEach((el) => { const v = el.getAttribute('itemtype') ?? ''; if (v) microdataTypes.push(v); });
      const rdfaTypes: string[] = [];
      Array.from(doc.querySelectorAll('[typeof]')).slice(0, 50).forEach((el) => { const v = el.getAttribute('typeof') ?? ''; if (v) rdfaTypes.push(v); });
      return {
        microdataTypes: [...new Set(microdataTypes)],
        microdataItems: doc.querySelectorAll('[itemscope]').length,
        rdfaTypes: [...new Set(rdfaTypes)],
      };
    })(),
  };
}
