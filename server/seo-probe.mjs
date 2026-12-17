import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Resolver } from 'node:dns/promises';
import { isIPv4 } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { auditSitemaps } from './sitemap.mjs';

const redirects = new Set([301, 302, 303, 307, 308]);
const userAgent = 'WebLensSEOProbe/2.0';

export function isPublicIPv4(ip) {
  if (!isIPv4(ip)) return false;
  const [a, b, c] = ip.split('.').map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127
    && !(a === 100 && b >= 64 && b <= 127)
    && !(a === 169 && b === 254)
    && ip !== '168.63.129.16'
    && !(a === 172 && b >= 16 && b <= 31)
    && !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
    && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    && !(a === 203 && b === 0 && c === 113);
}

export function readTarget(input) {
  const target = new URL(input);
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.port
    || target.hostname.startsWith('[') || target.href.length > 4096) throw new Error('target-disallowed');
  if (!isIPv4(target.hostname) && (!target.hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal)\.?$/i.test(target.hostname))) {
    throw new Error('target-disallowed');
  }
  target.hash = '';
  return target;
}

async function resolvePublic(hostname) {
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  return isIPv4(hostname) ? [hostname] : resolver.resolve4(hostname);
}

export function decodeProbeBody(buffer, encoding, maxBytes, acceptGzip) {
  const hasGzipHeader = buffer[0] === 0x1f && buffer[1] === 0x8b;
  if (encoding && encoding !== 'identity' && !(acceptGzip && encoding === 'gzip')) throw new Error('unsupported-response-encoding');
  if (encoding === 'gzip' || (hasGzipHeader && acceptGzip)) {
    return gunzipSync(buffer, { maxOutputLength: maxBytes }).toString('utf8');
  }
  return buffer.toString('utf8');
}

function requestPinned(target, ip, maxBytes, signal, acceptGzip) {
  return new Promise((resolve, reject) => {
    const request = (target.protocol === 'https:' ? httpsRequest : httpRequest)({
      hostname: target.hostname,
      port: target.protocol === 'https:' ? 443 : 80,
      path: target.pathname + target.search,
      agent: false,
      family: 4,
      autoSelectFamily: false,
      lookup: (_host, _options, callback) => callback(null, ip, 4),
      headers: { 'User-Agent': userAgent, Accept: '*/*', 'Accept-Encoding': 'identity' },
      signal, maxHeaderSize: 16384,
    }, (response) => {
      const status = response.statusCode;
      const location = response.headers.location;
      const robots = response.headers['x-robots-tag'];
      const result = { status, location, robots: typeof robots === 'string' ? robots : null,
        contentType: response.headers['content-type'] ?? null, body: null };
      if (maxBytes === 0 || redirects.has(status) || status !== 200) {
        resolve(result);
        response.destroy();
        return;
      }
      const encoding = response.headers['content-encoding'];
      if (encoding && encoding !== 'identity' && !(acceptGzip && encoding === 'gzip')) {
        response.destroy(new Error('unsupported-response-encoding'));
        response.once('error', reject);
        return;
      }
      const chunks = [];
      let bytes = 0;
      response.on('error', reject);
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > maxBytes) response.destroy(new Error('response-too-large'));
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          resolve({ ...result, body: decodeProbeBody(Buffer.concat(chunks), encoding, maxBytes, acceptGzip) });
        } catch (error) {
          reject(error);
        }
      });
    });
    request.once('error', reject);
    request.end();
  });
}

export async function probeUrl(input, {
  maxBytes = 0, resolve = resolvePublic, request = requestPinned, deadline, allowTarget, acceptGzip = false,
} = {}) {
  const chain = [];
  const visited = new Set();
  const timeout = AbortSignal.timeout(10_000);
  const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  let target = readTarget(input);
  while (chain.length <= 5) {
    signal.throwIfAborted();
    if (visited.has(target.href)) return { chain, state: 'redirect-loop', body: null };
    if (allowTarget && !allowTarget(target)) return { chain, state: 'out-of-scope', body: null };
    visited.add(target.href);
    const addresses = await resolve(target.hostname);
    if (!addresses.length || !addresses.every(isPublicIPv4)) throw new Error('address-disallowed');
    const result = await request(target, addresses[0], maxBytes, signal, acceptGzip);
    chain.push({ url: target.href, status: result.status, robots: result.robots, contentType: result.contentType });
    if (!redirects.has(result.status)) return { chain, state: 'complete', body: result.body };
    if (!result.location) return { chain, state: 'missing-location', body: null };
    target = readTarget(new URL(result.location, target));
  }
  return { chain, state: 'redirect-limit', body: null };
}

export async function auditPage(url, links = [], check = probeUrl) {
  const target = readTarget(url);
  const deadline = AbortSignal.timeout(23_000);
  const page = await check(target.href, { deadline });
  let robots = null;
  let robotsError = null;
  try {
    robots = await check(new URL('/robots.txt', target).href, { maxBytes: 512000, deadline });
  } catch {
    robotsError = 'unavailable';
  }
  let sitemap = null;
  if (!deadline.aborted) {
    try {
      const declaration = (robots?.body ?? '').match(/^sitemap\s*:\s*(\S+)/im)?.[1];
      const candidate = declaration ? readTarget(declaration) : new URL('/sitemap.xml', target);
      if (candidate.origin === target.origin) sitemap = await auditSitemaps(candidate, target, check, deadline);
    } catch {
      // Coverage stays unavailable when the Sitemap candidate cannot be fetched safely.
    }
  }
  const linkChecks = [];
  for (const link of [...new Set(links)].slice(0, 12)) {
    if (deadline.aborted) {
      linkChecks.push({ url: link, result: null, reason: 'time-budget' });
      continue;
    }
    try {
      const result = await check(link, { deadline });
      linkChecks.push({ url: link, result });
    } catch (error) {
      const reason = deadline.aborted || ['TimeoutError', 'AbortError'].includes(error?.name) ? 'timeout'
        : ['address-disallowed', 'target-disallowed'].includes(error?.message) ? 'policy-blocked' : 'unavailable';
      linkChecks.push({ url: link, result: null, reason });
    }
  }
  return { page, robots, robotsError, sitemap, linkChecks, checkedAt: new Date().toISOString(), agent: userAgent };
}
