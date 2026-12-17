/**
 * Service Worker افزونه (Manifest V3).
 * وظایف:
 * - باز کردن Side Panel با کلیک روی آیکون افزونه
 * - استخراج DOM صفحه انتخاب‌شده با درخواست پنل افزونه
 */
import { browser } from 'wxt/browser';
import type { ActiveTabResponse, ExtractResponse } from '../src/types/messages';
import { PageDataSchema } from '../src/services/extraction/validator';
import { extractPageSnapshot } from '../src/services/extraction/snapshot';
import { normalizeHttpUrl, samePageUrl } from '../src/utils/url';
import { toUserError } from '../src/utils/user-errors';

function waitForTab(tabId: number, timeoutMs = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      browser.tabs.onUpdated.removeListener(listener);
      reject(new Error('timeout'));
    }, timeoutMs);
    const listener = (id: number, info: { status?: string }) => {
      if (id !== tabId || info.status !== 'complete') return;
      clearTimeout(timer);
      browser.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    browser.tabs.onUpdated.addListener(listener);
    void browser.tabs.get(tabId).then((tab) => {
      if (tab.status === 'complete') {
        clearTimeout(timer);
        browser.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }).catch((error: unknown) => {
      clearTimeout(timer);
      browser.tabs.onUpdated.removeListener(listener);
      reject(error);
    });
  });
}

async function extractFromTab(tabId: number): Promise<ExtractResponse> {
  const results = await browser.scripting.executeScript({
    target: { tabId },
    func: extractPageSnapshot,
  });
  const raw = results[0]?.result;
  if (!raw) return { ok: false, error: 'خواندن اطلاعات صفحه ممکن نشد. صفحه را تازه کنید و دوباره شروع کنید.' };
  const parsed = PageDataSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'اطلاعات خوانده‌شده از صفحه کامل نبود. صفحه را تازه کنید و دوباره شروع کنید.' };
  return { ok: true, data: parsed.data };
}

async function resolveTabId(requestedUrl: string | null): Promise<{ tabId: number; temporary: boolean } | { error: string }> {
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!requestedUrl) {
    if (!active?.id) return { error: 'صفحه‌ای برای تحلیل پیدا نشد. یک صفحه وب باز کنید یا آدرس را وارد کنید.' };
    const activeUrl = active.url ?? '';
    if (activeUrl && !/^https?:\/\//i.test(activeUrl)) {
      return { error: 'این صفحه قابل تحلیل نیست. فقط آدرس‌های http و https پشتیبانی می‌شوند.' };
    }
    return { tabId: active.id, temporary: false };
  }
  if (active?.id && active.url && samePageUrl(active.url, requestedUrl)) {
    return { tabId: active.id, temporary: false };
  }
  const tabs = await browser.tabs.query({});
  const match = tabs.find((tab) => tab.id && tab.url && samePageUrl(tab.url, requestedUrl));
  if (match?.id) return { tabId: match.id, temporary: false };
  const created = await browser.tabs.create({ url: requestedUrl, active: false });
  if (!created.id) return { error: 'باز کردن صفحه برای تحلیل ممکن نشد. آدرس را بررسی کنید.' };
  try {
    await waitForTab(created.id);
    return { tabId: created.id, temporary: true };
  } catch {
    await browser.tabs.remove(created.id).catch(() => undefined);
    return { error: 'بارگذاری صفحه انجام نشد. آدرس و اتصال را بررسی کنید.' };
  }
}

export default defineBackground(() => {
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => undefined);

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.url !== browser.runtime.getURL('/sidepanel.html') || sender.id !== browser.runtime.id) return false;
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:active-tab') {
      (async () => {
        try {
          const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
          const url = tab?.url && /^https?:\/\//i.test(tab.url) ? tab.url : null;
          sendResponse({ ok: true, url } satisfies ActiveTabResponse);
        } catch (error) {
          sendResponse({ ok: false, error: toUserError(error instanceof Error ? error.message : '') } satisfies ActiveTabResponse);
        }
      })();
      return true;
    }
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:extract-page') {
      (async () => {
        let temporaryId: number | undefined;
        try {
          const requested = 'url' in message && typeof message.url === 'string' ? normalizeHttpUrl(message.url) : null;
          if ('url' in message && message.url && !requested) {
            sendResponse({ ok: false, error: 'یک آدرس http یا https وارد کنید و دوباره تحلیل را شروع کنید.' } satisfies ExtractResponse);
            return;
          }
          const target = await resolveTabId(requested);
          if ('error' in target) {
            sendResponse({ ok: false, error: target.error } satisfies ExtractResponse);
            return;
          }
          if (target.temporary) temporaryId = target.tabId;
          sendResponse(await extractFromTab(target.tabId));
        } catch (error) {
          sendResponse({ ok: false, error: toUserError(error instanceof Error ? error.message : 'خطای نامشخص در استخراج') } satisfies ExtractResponse);
        } finally {
          if (temporaryId !== undefined) await browser.tabs.remove(temporaryId).catch(() => undefined);
        }
      })();
      return true;
    }
    return false;
  });
});
