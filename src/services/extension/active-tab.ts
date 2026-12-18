export type TabUrlKind =
  | { kind: 'ok'; url: string }
  | { kind: 'no-access' }
  | { kind: 'unsupported' };

/** Classify a tab URL. A missing URL means the extension cannot see the page yet. */
export function classifyTabUrl(url: string | undefined | null): TabUrlKind {
  const value = url?.trim() ?? '';
  if (!value) return { kind: 'no-access' };
  if (/^https?:\/\//i.test(value)) return { kind: 'ok', url: value };
  return { kind: 'unsupported' };
}

/** Only the WebLens panel may ask the background script to read the active tab. */
export function isTrustedPanelSender(
  sender: { id?: string; url?: string },
  extensionId: string,
  panelUrl: string,
): boolean {
  if (sender.id !== extensionId) return false;
  const senderUrl = sender.url ?? '';
  return senderUrl === panelUrl || senderUrl.startsWith(`${panelUrl}?`) || senderUrl.startsWith(`${panelUrl}#`);
}

export const NO_TAB_ACCESS_ERROR =
  'خواندن این صفحه ممکن نشد. روی آیکون وب‌لنز در همین زبانه بزنید، بعد دوباره تحلیل را شروع کنید.';

export const UNSUPPORTED_TAB_ERROR =
  'این صفحه قابل تحلیل نیست. فقط آدرس‌های http و https پشتیبانی می‌شوند.';
