/**
 * Service Worker افزونه (Manifest V3).
 * وظایف:
 * - باز کردن Side Panel با کلیک روی آیکون افزونه
 * - استخراج DOM تب فعال با درخواست پنل افزونه
 */
import { browser } from 'wxt/browser';
import type { ExtractResponse } from '../src/types/messages';
import { PageDataSchema } from '../src/services/extraction/validator';
import { extractPageSnapshot } from '../src/services/extraction/snapshot';
export default defineBackground(() => {
  browser.action.onClicked.addListener(async (tab) => {
    if (tab.id !== undefined) {
      await browser.sidePanel.open({ tabId: tab.id }).catch(() => undefined);
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.url !== browser.runtime.getURL('/sidepanel.html') || sender.id !== browser.runtime.id) return false;
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:extract-page') {
      (async () => {
        try {
          const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'تب فعالی یافت نشد.' } satisfies ExtractResponse);
            return;
          }
          const results = await browser.scripting.executeScript({
            target: { tabId: tab.id },
            func: extractPageSnapshot,
          });
          const raw = results[0]?.result;
          if (!raw) {
            sendResponse({ ok: false, error: 'استخراج اطلاعات صفحه ناموفق بود. ممکن است صفحه محدودیت داشته باشد.' } satisfies ExtractResponse);
            return;
          }
          const parsed = PageDataSchema.safeParse(raw);
          if (!parsed.success) {
            sendResponse({ ok: false, error: 'داده استخراج‌شده معتبر نیست.' } satisfies ExtractResponse);
            return;
          }
          sendResponse({ ok: true, data: parsed.data } satisfies ExtractResponse);
        } catch (e) {
          sendResponse({ ok: false, error: e instanceof Error ? e.message : 'خطای نامشخص در استخراج' } satisfies ExtractResponse);
        }
      })();
      return true; // پاسخ ناهمگام
    }
    return false;
  });
});
