/** Normalize and compare page addresses for analysis and origin-limited access. */

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeHttpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

export function originAccessPattern(value: string): string | null {
  const normalized = normalizeHttpUrl(value);
  if (!normalized) return null;
  const url = new URL(normalized);
  return `${url.protocol}//${url.host}/*`;
}

export function samePageUrl(left: string, right: string): boolean {
  const a = normalizeHttpUrl(left);
  const b = normalizeHttpUrl(right);
  if (!a || !b) return false;
  const strip = (href: string) => href.replace(/\/$/, '');
  return strip(a) === strip(b);
}
