/**
 * Service Worker افزونه (Manifest V3).
 * وظایف:
 * - باز کردن پنل با کلیک روی آیکون، به‌گونه‌ای که activeTab همان زبانه داده شود
 * - استخراج DOM صفحهٔ فعال با درخواست پنل افزونه
 */
import { browser } from 'wxt/browser';
import type { ActiveTabResponse, ExtractResponse } from '../src/types/messages';
import { PageDataSchema } from '../src/services/extraction/validator';
import { extractPageSnapshot } from '../src/services/extraction/snapshot';
import {
  classifyTabUrl,
  isTrustedPanelSender,
  NO_TAB_ACCESS_ERROR,
  UNSUPPORTED_TAB_ERROR,
} from '../src/services/extension/active-tab';
import { toUserError } from '../src/utils/user-errors';

type SidePanelApi = {
  setPanelBehavior: (options: { openPanelOnActionClick: boolean }) => Promise<void>;
  open: (options: { tabId: number }) => Promise<void>;
};

type SidebarApi = {
  open: () => Promise<void>;
};

function getSidePanel(): SidePanelApi | undefined {
  return (browser as typeof browser & { sidePanel?: SidePanelApi }).sidePanel;
}

function getSidebarAction(): SidebarApi | undefined {
  return (browser as typeof browser & { sidebarAction?: SidebarApi }).sidebarAction;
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

async function readTabHref(tabId: number): Promise<string | null> {
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId },
      func: () => location.href,
    });
    return typeof results[0]?.result === 'string' ? results[0].result : null;
  } catch {
    return null;
  }
}

async function findActiveTab(): Promise<{ id: number; url?: string } | null> {
  const focused = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  const current = focused[0] ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  if (!current?.id) return null;
  return { id: current.id, url: current.url };
}

async function resolveActiveTab(): Promise<{ tabId: number; url: string } | { error: string }> {
  const active = await findActiveTab();
  if (!active) {
    return { error: 'صفحه‌ای برای تحلیل پیدا نشد. یک صفحه وب باز کنید و روی آیکون وب‌لنز کلیک کنید.' };
  }

  let classified = classifyTabUrl(active.url);
  if (classified.kind === 'no-access') {
    classified = classifyTabUrl(await readTabHref(active.id));
  }
  if (classified.kind === 'no-access') return { error: NO_TAB_ACCESS_ERROR };
  if (classified.kind === 'unsupported') return { error: UNSUPPORTED_TAB_ERROR };
  return { tabId: active.id, url: classified.url };
}

function openPanelForTab(tabId: number | undefined) {
  const sidePanel = getSidePanel();
  if (sidePanel && tabId !== undefined) {
    // Must run in the click turn so Chrome keeps the user gesture.
    void sidePanel.open({ tabId }).catch(() => undefined);
    return;
  }
  void getSidebarAction()?.open().catch(() => undefined);
}

export default defineBackground(() => {
  // openPanelOnActionClick پنل را باز می‌کند ولی در کروم ۱۵۸+ مجوز activeTab نمی‌دهد.
  getSidePanel()?.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

  browser.action.onClicked.addListener((tab) => {
    openPanelForTab(tab.id);
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const panelUrl = browser.runtime.getURL('/sidepanel.html');
    if (!isTrustedPanelSender(sender, browser.runtime.id, panelUrl)) return false;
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
