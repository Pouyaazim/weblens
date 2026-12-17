/**
 * Service Worker افزونه (Manifest V3).
 * وظایف:
 * - باز کردن Side Panel با کلیک روی آیکون افزونه
 * - استخراج DOM صفحهٔ فعال با درخواست پنل افزونه
 */
import { browser } from 'wxt/browser';
import type { ActiveTabResponse, ExtractResponse } from '../src/types/messages';
import { PageDataSchema } from '../src/services/extraction/validator';
import { extractPageSnapshot } from '../src/services/extraction/snapshot';
import { toUserError } from '../src/utils/user-errors';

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

async function resolveActiveTab(): Promise<{ tabId: number; url: string } | { error: string }> {
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!active?.id) {
    return { error: 'صفحه‌ای برای تحلیل پیدا نشد. یک صفحه وب باز کنید و روی آیکون وب‌لنز کلیک کنید.' };
  }
  const activeUrl = active.url ?? '';
  if (!/^https?:\/\//i.test(activeUrl)) {
    return { error: 'این صفحه قابل تحلیل نیست. فقط آدرس‌های http و https پشتیبانی می‌شوند.' };
  }
  return { tabId: active.id, url: activeUrl };
}

export default defineBackground(() => {
  // Chrome: Side Panel. Firefox از sidebar_action استفاده می‌کند و این API را ندارد.
  const sidePanel = (browser as typeof browser & {
    sidePanel?: { setPanelBehavior: (options: { openPanelOnActionClick: boolean }) => Promise<void> };
  }).sidePanel;
  sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.url !== browser.runtime.getURL('/sidepanel.html') || sender.id !== browser.runtime.id) return false;
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:active-tab') {
      (async () => {
        try {
          const target = await resolveActiveTab();
          if ('error' in target) {
            sendResponse({ ok: true, url: null } satisfies ActiveTabResponse);
            return;
          }
          sendResponse({ ok: true, url: target.url } satisfies ActiveTabResponse);
        } catch (error) {
          sendResponse({ ok: false, error: toUserError(error instanceof Error ? error.message : '') } satisfies ActiveTabResponse);
        }
      })();
      return true;
    }
    if (message && typeof message === 'object' && 'type' in message && message.type === 'weblens:extract-page') {
      (async () => {
        try {
          const target = await resolveActiveTab();
          if ('error' in target) {
            sendResponse({ ok: false, error: target.error } satisfies ExtractResponse);
            return;
          }
          sendResponse(await extractFromTab(target.tabId));
        } catch (error) {
          sendResponse({ ok: false, error: toUserError(error instanceof Error ? error.message : 'خطای نامشخص در استخراج') } satisfies ExtractResponse);
        }
      })();
      return true;
    }
    return false;
  });
});
