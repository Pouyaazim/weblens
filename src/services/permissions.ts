import { browser } from 'wxt/browser';
import { originAccessPattern, samePageUrl, normalizeHttpUrl } from '@/utils/url';
import { SERVICE_ORIGINS, type ServiceOrigin } from '@/constants/permissions';

export type AccessDecision =
  | { action: 'invalid-url' }
  | { action: 'proceed'; requestOrigin: false }
  | { action: 'request-origin'; origin: string };

export function nextAccessDecision(input: {
  url: string;
  activeTabUrl: string | null;
  hasOriginAccess: boolean;
  activeTabLikelyGranted: boolean;
}): AccessDecision {
  const url = normalizeHttpUrl(input.url);
  if (!url) return { action: 'invalid-url' };
  if (input.hasOriginAccess) return { action: 'proceed', requestOrigin: false };
  if (input.activeTabLikelyGranted && input.activeTabUrl && samePageUrl(url, input.activeTabUrl)) {
    return { action: 'proceed', requestOrigin: false };
  }
  const origin = originAccessPattern(url);
  if (!origin) return { action: 'invalid-url' };
  return { action: 'request-origin', origin };
}

async function hasOrigins(origins: string[]): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins });
  } catch {
    return false;
  }
}

export async function hasOriginAccess(url: string): Promise<boolean> {
  const origin = originAccessPattern(url);
  if (!origin) return false;
  if (origin.startsWith('http://127.0.0.1')) return true;
  return hasOrigins([origin]);
}

export async function requestOrigins(origins: string[]): Promise<boolean> {
  if (origins.length === 0) return true;
  if (await hasOrigins(origins)) return true;
  try {
    return await browser.permissions.request({ origins });
  } catch {
    return false;
  }
}

export async function ensurePageAccess(url: string, activeTabUrl: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const decision = nextAccessDecision({
    url,
    activeTabUrl,
    hasOriginAccess: await hasOriginAccess(url),
    activeTabLikelyGranted: Boolean(activeTabUrl),
  });
  if (decision.action === 'invalid-url') {
    return { ok: false, error: 'یک آدرس http یا https وارد کنید و دوباره تحلیل را شروع کنید.' };
  }
  if (decision.action === 'proceed') return { ok: true };
  const granted = await requestOrigins([decision.origin]);
  if (!granted) {
    return { ok: false, error: 'برای تحلیل این سایت باید دسترسی همان سایت را تأیید کنید. گزارش‌ها و تنظیمات بدون این دسترسی کار می‌کنند.' };
  }
  return { ok: true };
}

export async function ensureServiceAccess(service: ServiceOrigin): Promise<{ ok: true } | { ok: false; error: string }> {
  const origin = SERVICE_ORIGINS[service];
  if (await requestOrigins([origin])) return { ok: true };
  return { ok: false, error: 'برای این اتصال باید دسترسی همین سرویس را تأیید کنید. تحلیل صفحه بدون آن ادامه پیدا می‌کند.' };
}
