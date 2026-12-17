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
  // با کلیک روی آیکون، Side Panel باز شود (قابل‌اعتمادتر از open دستی)
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => undefined);

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.url !== browser.runtime.getURL('/sidepanel.html') || sender.id !== browser.runtime.id) return false;
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:extract-page') {
      (async () => {
        try {
          const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'تب فعالی یافت نشد. یک صفحه وب باز کنید و دوباره تلاش کنید.' } satisfies ExtractResponse);
            return;
          }
          const url = tab.url ?? '';
          if (!/^https?:\/\//i.test(url)) {
            sendResponse({
              ok: false,
              error: 'این صفحه قابل تحلیل نیست. فقط صفحات http و https پشتیبانی می‌شوند (نه chrome:// یا فروشگاه افزونه‌ها).',
            } satisfies ExtractResponse);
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
          const raw = e instanceof Error ? e.message : String(e);
          const lower = raw.toLowerCase();
          let message = 'خطای نامشخص در استخراج صفحه.';
          if (lower.includes('cannot access') || lower.includes('permission') || lower.includes('host')) {
            message = 'دسترسی به این صفحه وجود ندارد. افزونه را از chrome://extensions یک‌بار Reload کنید و دوباره تحلیل را بزنید.';
          } else if (lower.includes('no tab') || lower.includes('receiving end')) {
            message = 'ارتباط با صفحه قطع شد. صفحه را رفرش کنید و دوباره تلاش کنید.';
          } else if (raw.trim()) {
            message = `استخراج ناموفق بود: ${raw.slice(0, 220)}`;
          }
          sendResponse({ ok: false, error: message } satisfies ExtractResponse);
        }
      })();
      return true; // پاسخ ناهمگام
    }
    return false;
  });
});
