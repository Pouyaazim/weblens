import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeProbeBody, isPublicIPv4, probeUrl } from './seo-probe.mjs';
import { createProbeServer } from './local-seo.mjs';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { auditSitemaps, scanSitemap } from './sitemap.mjs';
import { crawlSite } from './site-crawl.mjs';
import { gzipSync } from 'node:zlib';

test('rejects special IPv4, IPv6, nondefault ports, and credential-bearing URLs', async () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '100.64.2.3', '168.63.129.16', '169.254.1.1', '192.168.0.1', '198.18.0.1', '::1']) {
    assert.equal(isPublicIPv4(address), false);
  }
  for (const url of ['http://[::1]/', 'http://example.test:8000/', 'https://user@example.test/']) {
    await assert.rejects(probeUrl(url), /target-disallowed/);
  }
});

test('rejects private DNS results before transport and rechecks a redirected host', async () => {
  let calls = 0;
  const request = async (_target, ip) => {
    calls++;
    assert.equal(ip, '93.184.215.14');
    return { status: 302, location: 'https://other.example/path', robots: null, body: null };
  };
  await assert.rejects(probeUrl('https://public.example', {
    resolve: async () => ['93.184.215.14', '127.0.0.1'], request,
  }), /address-disallowed/);
  assert.equal(calls, 0);
  await assert.rejects(probeUrl('https://public.example', {
    resolve: async (host) => [host === 'public.example' ? '93.184.215.14' : '127.0.0.1'], request,
  }), /address-disallowed/);
  assert.equal(calls, 1);
});

test('reports loop before repeating an HTTP request', async () => {
  const result = await probeUrl('https://public.example/first', {
    resolve: async () => ['93.184.215.14'],
    request: async (target) => ({
      status: 302, robots: null, body: null, location: target.pathname === '/first' ? '/next' : '/first',
    }),
  });
  assert.equal(result.state, 'redirect-loop');
  assert.equal(result.chain.length, 2);
});

test('follows at most one Sitemap Index level and rejects external declarations and doctypes', async () => {
  const ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  const page = new URL('https://example.com/landing');
  const urls = [];
  const report = await auditSitemaps(new URL('https://example.com/index.xml'), page, async (url) => {
    urls.push(url);
    return {
      state: 'complete', chain: [{ url }],
      body: url.endsWith('index.xml') ? `<sitemapindex ${ns}>
      <sitemap><loc>https://other.example/sitemap.xml</loc></sitemap>
      <sitemap><loc>https://example.com/child.xml</loc></sitemap></sitemapindex>`
        : `<urlset ${ns}><url><loc>https://example.com/landing</loc></url></urlset>`,
    };
  }, AbortSignal.timeout(2000));
  assert.equal(report.found, true);
  assert.deepEqual(urls, ['https://example.com/index.xml', 'https://example.com/child.xml']);
  assert.throws(() => scanSitemap(`<!DOCTYPE urlset><urlset ${ns}/>`, page), /doctype-disallowed/);
});

test('decodes gzip Sitemap bodies within the same decompressed size budget', () => {
  const compressed = gzipSync('<urlset>' + ' '.repeat(2000) + '</urlset>');
  assert.match(decodeProbeBody(compressed, undefined, 3000, true), /^<urlset>/);
  assert.throws(() => decodeProbeBody(compressed, undefined, 512, true));
  assert.throws(() => decodeProbeBody(compressed, 'gzip', 3000, false), /unsupported-response-encoding/);
});

test('the loopback endpoint requires a secret and applies the request budget', async () => {
  const token = 'test-token-with-at-least-32-characters';
  let calls = 0;
  const server = createProbeServer(token, async (url, links) => ({ url, links, calls: ++calls }), 'probe.test');
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const endpoint = `http://127.0.0.1:${server.address().port}/seo/probe`;
    const submit = (credential) => new Promise((resolve, reject) => {
      const request = httpRequest(endpoint, {
        method: 'POST', headers: { Host: 'probe.test', Authorization: `Bearer ${credential}` },
      }, async (response) => {
        try {
          const chunks = [];
          for await (const chunk of response) chunks.push(chunk);
          resolve({ status: response.statusCode, json: JSON.parse(Buffer.concat(chunks).toString()) });
        } catch (error) {
          reject(error);
        }
      });
      request.once('error', reject);
      request.end(JSON.stringify({ url: 'https://example.com/', links: [] }));
    });
    const bad = await submit('wrong');
    assert.equal(bad.status, 401);
    const good = await submit(token);
    assert.equal(good.status, 200);
    assert.deepEqual(good.json, { url: 'https://example.com/', links: [], calls: 1 });
    const limited = await submit(token);
    assert.equal(limited.status, 429);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('bounded site crawl respects robots, keeps external links passive and groups duplicate text', async () => {
  const calls = [];
  const text = '<main>Independent evidence text repeated on two pages. This fixture is intentionally long enough to hash.</main>';
  const site = await crawlSite('https://example.test/', { maxPages: 4, maxDepth: 1 }, async (url, options) => {
    calls.push(url);
    assert.equal(options.allowTarget(new URL('https://other.test/secret')), false);
    const path = new URL(url).pathname;
    assert.notEqual(path, '/secret');
    const status = path === '/sitemap.xml' ? 404 : 200;
    return {
      state: 'complete', chain: [{ url, status, robots: null, contentType: 'text/html' }],
      body: path === '/robots.txt' ? 'User-agent: WebLensSEOProbe\nDisallow: /secret'
        : status === 404 ? null : text + (path === '/' ? '<a href="/copy">Copy</a><a href="/secret">Secret</a><a href="https://other.test/">Elsewhere</a>' : ''),
    };
  });
  assert.deepEqual(site.duplicates, [['https://example.test/', 'https://example.test/copy']]);
  assert.deepEqual(site.externalLinks, ['https://other.test/']);
  assert.equal(site.pages.find((page) => page.url.endsWith('/secret')).state, 'robots-blocked');
  assert.equal(calls.length, 4);
});

test('does not fetch a private or policy-blocked redirect and keeps the chain evidence', async () => {
  const result = await probeUrl('https://example.test/', {
    resolve: async () => ['93.184.215.14'], allowTarget: (target) => target.origin === 'https://example.test',
    request: async () => ({ status: 301, location: 'https://other.test/path', robots: null }),
  });
  assert.equal(result.state, 'out-of-scope');
  assert.equal(result.chain.length, 1);
});

test('audit crawl associates final HTML evidence with its own URL and keeps blocked targets observable', async () => {
  const origin = 'https://example.test';
  const html = '<title>Example guide</title><meta name="description" content="Example explanation">'
    + '<main><h1>Example guide</h1><h2>How does this example work?</h2><p>Independent evidence for the guide.</p>'
    + '<img src="/photo"><a href="/private">Private</a><a href="https://outside.test/ref">Reference</a></main>';
  const result = await crawlSite(`${origin}/old`, { maxPages: 3, maxDepth: 1, includeAudit: true }, async (url, options) => {
    assert.equal(options.allowTarget(new URL('https://outside.test/ref')), false);
    const path = new URL(url).pathname;
    assert.notEqual(path, '/private');
    const response = (target, status) => ({ url: target, status, robots: null, contentType: 'text/html' });
    if (path === '/robots.txt') return { state: 'complete', chain: [response(url, 200)], body: 'User-agent: *\nDisallow: /private' };
    if (path === '/sitemap.xml') return { state: 'complete', chain: [response(url, 404)] };
    return { state: 'complete', chain: [response(url, 301), response(`${origin}/guide`, 200)], body: html };
  });
  assert.deepEqual(result.pages.map(({ url }) => url), [`${origin}/old`, `${origin}/guide`, `${origin}/private`]);
  assert.equal(result.pages[0].facts, undefined);
  const { facts, internalTargets } = result.pages[1];
  assert.equal(facts.title, 'Example guide');
  assert.equal(facts.missingAlt, 1);
  assert.deepEqual(facts.questionHeadings, [{ question: 'How does this example work?', following: 'Independent evidence for the guide.' }]);
  assert.deepEqual(facts.citedHosts, ['outside.test']);
  assert.deepEqual(internalTargets, [`${origin}/private`]);
  assert.equal(result.pages[2].state, 'robots-blocked');
  assert.deepEqual(result.pages[2].googleAccess, { decision: 'blocked', rule: '/private' });
});
