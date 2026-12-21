const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal', 'metadata']);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return ((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!;
}

function isPrivateIpv4(ip: string): boolean {
  const value = ipv4ToInt(ip);
  if (value === null) return false;
  const ranges: Array<[number, number]> = [
    [ipv4ToInt('0.0.0.0')!, ipv4ToInt('0.255.255.255')!],
    [ipv4ToInt('10.0.0.0')!, ipv4ToInt('10.255.255.255')!],
    [ipv4ToInt('127.0.0.0')!, ipv4ToInt('127.255.255.255')!],
    [ipv4ToInt('169.254.0.0')!, ipv4ToInt('169.254.255.255')!],
    [ipv4ToInt('172.16.0.0')!, ipv4ToInt('172.31.255.255')!],
    [ipv4ToInt('192.168.0.0')!, ipv4ToInt('192.168.255.255')!],
    [ipv4ToInt('100.64.0.0')!, ipv4ToInt('100.127.255.255')!],
  ];
  return ranges.some(([start, end]) => value >= start && value <= end);
}

export function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('invalid-url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('blocked-protocol');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('blocked-host');
  }
  if (isBlockedIp(host)) throw new Error('blocked-host');
  if (url.username || url.password) throw new Error('blocked-host');
  return url;
}

function isBlockedIp(host: string): boolean {
  const value = host.toLowerCase();
  if (value === '::1' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80') || value.startsWith('::ffff:')) return true;
  return isPrivateIpv4(value);
}

async function lookupHostIps(host: string): Promise<string[]> {
  const runtime = globalThis as { Deno?: { resolveDns?: (hostname: string, type: string) => Promise<string[]> } };
  const fromDeno = runtime.Deno?.resolveDns
    ? [
      ...(await runtime.Deno.resolveDns(host, 'A').catch(() => [])),
      ...(await runtime.Deno.resolveDns(host, 'AAAA').catch(() => [])),
    ]
    : [];
  if (fromDeno.length) return fromDeno;

  const answers: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { accept: 'application/dns-json' },
    }).catch(() => null);
    if (!response?.ok) continue;
    const body = await response.json().catch(() => ({})) as { Answer?: Array<{ type?: number; data?: string }> };
    for (const row of body.Answer ?? []) {
      if ((row.type === 1 || row.type === 28) && row.data) answers.push(row.data);
    }
  }
  return answers;
}

export async function assertResolvedPublicHost(host: string): Promise<void> {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (BLOCKED_HOSTS.has(clean) || isBlockedIp(clean)) throw new Error('blocked-host');
  if (ipv4ToInt(clean) !== null) return;
  const records = await lookupHostIps(clean);
  if (!records.length) throw new Error('dns-failed');
  if (records.some((ip) => isBlockedIp(ip))) throw new Error('blocked-host');
}

export async function fetchPublicImage(raw: string, timeoutMs: number): Promise<{ bytes: Uint8Array; mime: string }> {
  let current = assertPublicHttpUrl(raw);
  for (let hop = 0; hop < 3; hop++) {
    await assertResolvedPublicHost(current.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'WebLens/0.3 (+https://weblens.ir)', Accept: 'image/jpeg,image/png,image/webp,image/gif' },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('bad-redirect');
        current = assertPublicHttpUrl(new URL(location, current).toString());
        continue;
      }
      if (response.status === 401 || response.status === 403 || response.status === 407 || response.status === 429) {
        throw new Error('host-rejected');
      }
      if (!response.ok) throw new Error('fetch-failed');
      const mime = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)) throw new Error('bad-type');
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength === 0 || buffer.byteLength > 1_500_000) throw new Error('bad-size');
      return { bytes: buffer, mime };
    } catch (error) {
      if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) throw new Error('timeout');
      if (error instanceof Error && /^(host-rejected|fetch-failed|bad-type|bad-size|bad-redirect|blocked-host|blocked-protocol|invalid-url|dns-failed|timeout)$/.test(error.message)) {
        throw error;
      }
      throw new Error('host-rejected');
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('too-many-redirects');
}

export function imageFailureMessage(code: string): string {
  if (code === 'host-rejected') return 'میزبان تصویر دریافت را رد کرد.';
  if (code === 'timeout') return 'زمان دریافت تصویر تمام شد.';
  if (code === 'blocked-host' || code === 'blocked-protocol' || code === 'invalid-url') return 'دریافت این تصویر مجاز نیست.';
  if (code === 'dns-failed') return 'نشانی تصویر پیدا نشد.';
  if (code === 'bad-type' || code === 'bad-size') return 'فایل دریافت‌شده تصویر قابل تحلیل نبود.';
  return 'تصویر از میزبان دریافت نشد.';
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}
