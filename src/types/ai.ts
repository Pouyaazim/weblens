/** تایپ‌های لایه هوش مصنوعی (OpenRouter). */

export interface AiSettings {
  enabled: boolean;
  apiKey: string;
  model: string;
  fallbackModel: string;
  /** زبان پاسخ‌های AI */
  language: 'fa' | 'en';
}

export interface AiModelInfo {
  id: string;
  name: string;
  /** بر اساس دادهٔ واقعی قیمت OpenRouter، نه پسوند نام مدل. */
  isFree: boolean;
  contextLength: number | null;
  /** قیمت هر توکن (رشتهٔ اعشاری همان‌طور که API می‌دهد). */
  pricing: { prompt: string; completion: string } | null;
  /** پارامترهای پشتیبانی‌شده؛ برای تشخیص پشتیبانی از خروجی JSON. */
  supportedParameters: string[];
}

export type AiTask =
  | 'meta-title'
  | 'meta-description'
  | 'headings'
  | 'improve-text'
  | 'faq'
  | 'schema'
  | 'explain-issue'
  | 'deep-analysis'
  | 'geo-analysis'
  | 'content-structure'
  | 'prioritized-suggestions'
  | 'analyze-intent';

export interface AiRequest {
  task: AiTask;
  /** داده‌های ورودی هر تسک (متن، عنوان و...) */
  payload: Record<string, string>;
  /** اطلاعات ساخت Context: آیا متن صفحه بریده شد و تخمین توکن ورودی. */
  meta?: {
    truncated?: boolean;
    approxInputTokens?: number;
    omitted?: string[];
  };
}

export interface AiResult {
  task: AiTask;
  /** مدلی که واقعاً پاسخ داده است (ممکن است مدل جایگزین باشد). */
  model: string;
  /** مدلی که کاربر انتخاب کرده بود. */
  requestedModel: string;
  content: string;
  /** خروجی معتبرسازي‌شده؛ اگر اعتبارسنجی شکست بخورد null است. */
  structured: unknown;
  /** متن خطای اعتبارسنجی خروجی؛ null یعنی خروجی با اسکیما منطبق است. */
  validationError: string | null;
  /** آیا متن ورودی به‌دلیل محدودیت Context بریده شد. */
  truncated: boolean;
  /** تخمین توکن ورودی (۴ نویسه ≈ ۱ توکن). */
  approxInputTokens: number;
  /** زمان پاسخ سرور برحسب میلی‌ثانیه. */
  latencyMs: number;
  /** آیا پاسخ از Cache محلی آمده است. */
  cached: boolean;
  createdAt: string;
}

export type AiErrorCode =
  | 'missing-key'
  | 'invalid-key'
  | 'insufficient-credits'
  | 'rate-limit'
  | 'timeout'
  | 'aborted'
  | 'model-not-found'
  | 'network'
  | 'server-error'
  | 'provider-error'
  | 'invalid-response'
  | 'unknown';

export class AiError extends Error {
  code: AiErrorCode;
  /** کد وضعیت HTTP در صورت وجود. */
  status: number | null;
  /** زمان پیشنهادی انتظار برای Rate Limit. */
  retryAfterMs: number | null;

  constructor(code: AiErrorCode, message: string, extra?: { status?: number | null; retryAfterMs?: number | null }) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = extra?.status ?? null;
    this.retryAfterMs = extra?.retryAfterMs ?? null;
  }
}

/** وضعیت‌های Connection Test — هر وضعیت از پاسخ واقعی OpenRouter استخراج می‌شود. */
export type ConnectionStatus =
  | 'connected'
  | 'missing-key'
  | 'invalid-key'
  | 'model-unavailable'
  | 'rate-limited'
  | 'insufficient-credits'
  | 'provider-error'
  | 'network-error'
  | 'timeout'
  | 'invalid-response';

export interface ConnectionTestResult {
  status: ConnectionStatus;
  ok: boolean;
  message: string;
  requestedModel: string;
  resolvedModel: string | null;
  latencyMs: number;
  httpStatus: number | null;
  retryAfterMs: number | null;
  testedAt: string;
}
