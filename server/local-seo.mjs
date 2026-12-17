import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { auditPage } from './seo-probe.mjs';
import { crawlSite } from './site-crawl.mjs';

const host = '127.0.0.1';
const port = 47238;
function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

export function createProbeServer(token, audit = auditPage, authority = `${host}:${port}`, crawl = crawlSite) {
  if (token.length < 32) throw new Error('WEBLENS_LOCAL_PROBE_TOKEN must have at least 32 characters.');
  const expected = Buffer.from(`Bearer ${token}`);
  let active = 0;
  let nextAllowed = 0;
  return createServer({ requestTimeout: 6000, headersTimeout: 5000, maxHeaderSize: 8192 }, async (request, response) => {
    if (request.method !== 'POST' || !['/seo/probe', '/seo/crawl'].includes(request.url) || request.headers.host !== authority) {
      send(response, 404, { error: 'not-found' });
      return;
    }
    const provided = Buffer.from(request.headers.authorization ?? '');
    if (provided.length !== expected.length || !timingSafeEqual(expected, provided)) {
      send(response, 401, { error: 'unauthorized' });
      return;
    }
    if (active >= 2 || Date.now() < nextAllowed) {
      send(response, 429, { error: 'busy' });
      return;
    }
    active++;
    nextAllowed = Date.now() + 1500;
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > 16384) {
          send(response, 413, { error: 'body-too-large' });
          return;
        }
        chunks.push(chunk);
      }
      const { url, links = [], maxPages, maxDepth, includeAudit } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (typeof url !== 'string') throw new Error('invalid-input');
      if (request.url === '/seo/crawl') {
        send(response, 200, await crawl(url, { maxPages, maxDepth, includeAudit: includeAudit === true }));
        return;
      }
      if (!Array.isArray(links) || links.length > 12 || links.some((link) => typeof link !== 'string' || link.length > 1024)) {
        throw new Error('invalid-links');
      }
      send(response, 200, await audit(url, links));
    } catch {
      if (!response.headersSent) send(response, 422, { error: 'probe-unavailable' });
    } finally {
      active--;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const configuredToken = process.env.WEBLENS_LOCAL_PROBE_TOKEN;
  const token = configuredToken || randomBytes(24).toString('hex');
  createProbeServer(token).listen(port, host, () => {
    process.stdout.write(`WebLens local SEO probe listening at http://${host}:${port}\n`);
    if (!configuredToken) process.stdout.write(`Session token: ${token}\n`);
  });
}
