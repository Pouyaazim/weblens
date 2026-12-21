const READABLE = /[\u0600-\u06FF]/;

const CODE_MESSAGES: Record<string, string> = {
  forbidden: 'دسترسی به راهکار این تحلیل مجاز نیست.',
  unauthorized: 'دسترسی مجاز نیست.',
  quota: 'ظرفیت رایگان راهکارهای هوشمند موقتاً تکمیل شده است. لطفاً پس از آزاد شدن ظرفیت دوباره تلاش کنید.',
  'invalid-output': 'خروجی مدل قابل استفاده نبود. دوباره اجرا کنید.',
  disabled: 'بخش راهکار فعلاً غیرفعال است.',
  rejected: 'میزبان‌های سرویس هوش مصنوعی دریافت درخواست را رد کردند. کمی بعد دوباره تلاش کنید.',
  unavailable: 'ارتباط با سرویس راهکار برقرار نشد. کمی بعد دوباره تلاش کنید.',
  'save-failed': 'ذخیره تحلیل انجام نشد.',
  'too-large': 'حجم درخواست بیش از حد مجاز است.',
  'guest-required': 'شناسه مهمان ارسال نشده است.',
  'invalid-analysis': 'شناسه تحلیل نامعتبر است.',
  'invalid-request': 'درخواست راهکار ناقص است.',
  'server-error': 'سرویس راهکار پاسخ قابل استفاده نداد. کمی بعد دوباره تلاش کنید.',
};

export function solutionRequestError(raw: string, code = '', status = 0): string {
  const message = raw.trim();
  if (message && READABLE.test(message)) return message;
  if (CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  const lower = message.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('rejected') || lower.includes('forbidden')) {
    return 'میزبان سرویس دریافت درخواست را رد کرد. کمی بعد دوباره تلاش کنید.';
  }
  if (status === 429 || lower.includes('quota')) return CODE_MESSAGES.quota ?? 'ظرفیت رایگان راهکارهای هوشمند موقتاً تکمیل شده است.';
  if (
    lower.includes('failed to fetch')
    || lower.includes('network')
    || lower.includes('offline')
    || lower.includes('connection refused')
    || lower.includes('err_connection')
    || lower.includes('load failed')
  ) {
    return 'میزبان سرویس دریافت درخواست را رد کرد یا ارتباط برقرار نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.';
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'زمان دریافت پاسخ تمام شد. دوباره تلاش کنید.';
  }
  return 'ارتباط با سرویس راهکار برقرار نشد.';
}
