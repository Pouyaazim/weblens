/** Convert technical failures into a single plain-language message. */

const READABLE = /[\u0600-\u06FF]/;

function looksTechnical(message: string): boolean {
  return /typeerror|referenceerror|cannot access|manifest|background\.js|undefined|failed to fetch|networkerror|receiving end|extension context/i.test(message)
    || (!READABLE.test(message) && /[A-Za-z]{4,}/.test(message));
}

export function toUserError(raw: string): string {
  const message = raw.trim();
  if (!message) return 'تحلیل انجام نشد. صفحه را بررسی کنید و دوباره شروع کنید.';
  if (!looksTechnical(message)) return message;

  const lower = message.toLowerCase();
  if (lower.includes('cannot access') || lower.includes('permission') || lower.includes('host') || lower.includes('manifest')) {
    return 'خواندن این صفحه ممکن نشد. صفحه را باز بگذارید، روی آیکون وب‌لنز بزنید و دوباره تحلیل را شروع کنید.';
  }
  if (lower.includes('chrome://') || lower.includes('chrome-extension') || lower.includes('not allowed') || lower.includes('cannot be scripted')) {
    return 'این صفحه قابل تحلیل نیست. فقط آدرس‌های http و https پشتیبانی می‌شوند.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('offline')) {
    return 'بارگذاری صفحه یا سرویس ممکن نشد. اتصال را بررسی کنید و دوباره تلاش کنید.';
  }
  if (lower.includes('no tab') || lower.includes('receiving end') || lower.includes('could not establish')) {
    return 'ارتباط با صفحه قطع شد. صفحه را تازه کنید و دوباره تحلیل را شروع کنید.';
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'زمان بررسی صفحه تمام شد. دوباره تلاش کنید.';
  }
  return 'تحلیل انجام نشد. صفحه را تازه کنید و دوباره شروع کنید.';
}
