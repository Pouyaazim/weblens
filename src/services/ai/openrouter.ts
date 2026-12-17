/**
 * ارائه‌دهنده OpenRouter — لایه مستقل اتصال به API.
 * - کلید API فقط از تنظیمات کاربر خوانده می‌شود و هرگز در کد نیست.
 * - کلید در هیچ پیام خطا، لاگ یا خروجی تابع برنمی‌گردد (redact می‌شود).
 * - درخواست‌ها فقط با اقدام صریح کاربر انجام می‌شوند.
 */
import { readBoundedJson } from '@/services/http/bounded-json';
import { AiError, type ConnectionStatus, type ConnectionTestResult } from '@/types/ai';

export const CHAT_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const MODELS_API_URL = 'https://openrouter.ai/api/v1/models';

export const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const BASE_DELAY_MS = 600;
const MAX_DELAY_MS = 2_500;
const CONNECTIVITY_TIMEOUT_MS = 25_000;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionResult {
  content: string;
  model: string;
  finishReason: string | null;
}

export interface ChatOptions {
  jsonMode?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  /** تعداد کل تلاش‌ها (شامل تلاش اول). ۱ یعنی بدون Retry. */
  maxAttempts?: number;
  /** تابع خواب قابل‌تزریق برای تست‌های قطعی. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/**
 * پاک‌سازی کلید کپی‌شده از داشبورد: BOM، کاراکترهای نامرئی، فاصله و کوتیشن.
 * همان قاعده‌ای که هنگام ذخیره اعمال می‌شود، تا کلید ذخیره‌شده و کلید ارسالی یکی باشند.
 */
export function normalizeApiKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+/g, '');
}

/** حذف هر ردی از کلید در متن‌های خطایی که از سرویس برمی‌گردد. */
export function redactSecret(text: string, secret: string): string {
  const key = normalizeApiKey(secret);
  if (!key) return text;
  return text.split(key).join('sk-or-***');
}

function headerNumber(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.round(seconds * 1000);
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    if (!raw) return '';
    try {
      const data = JSON.parse(raw) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof data.error === 'string') return data.error;
      if (data.error && typeof data.error === 'object' && typeof data.error.message === 'string') return data.error.message;
      if (typeof data.message === 'string') return data.message;
    } catch {
      /* بدنه JSON نیست */
    }
    return raw.replace(/\s+/g, ' ').slice(0, 300);
  } catch {
    return '';
  }
}

function mapHttpError(
  status: number,
  detail: string,
  model: string,
  retryAfterMs: number | null,
): AiError {
  const lower = detail.toLowerCase();
  const extra = { status, retryAfterMs };

  if (status === 401) {
    return new AiError(
      'invalid-key',
      detail
        ? `کلید API پذیرفته نشد: ${detail.slice(0, 180)}`
        : 'کلید API معتبر نیست. کلید OpenRouter باید با sk-or- شروع شود.',
      extra,
    );
  }
  if (status === 402) {
    return new AiError(
      'insufficient-credits',
      'اعتبار حساب OpenRouter برای این مدل کافی نیست. یک مدل رایگان انتخاب کنید یا در حساب OpenRouter اعتبار اضافه کنید.',
      extra,
    );
  }
  if (status === 403) {
    return new AiError(
      'provider-error',
      detail ? `درخواست رد شد (۴۰۳): ${detail.slice(0, 180)}` : 'دسترسی به این مدل یا درخواست مسدود شده است.',
      extra,
    );
  }
  if (status === 404) {
    return new AiError('model-not-found', `مدل «${model}» یافت نشد یا در دسترس نیست. مدل دیگری انتخاب کنید.`, extra);
  }
  if (status === 408) {
    return new AiError('timeout', 'سرور OpenRouter درخواست را در زمان مجاز دریافت نکرد.', extra);
  }
  if (status === 429) {
    return new AiError('rate-limit', 'محدودیت نرخ OpenRouter فعال است. کمی صبر کنید و دوباره تلاش کنید.', extra);
  }
  if (status === 504) {
    return new AiError('timeout', 'سرور ارائه‌دهنده مدل پاسخ را در زمان مجاز برنگرداند.', extra);
  }
  if (status >= 500) {
    return new AiError(
      'server-error',
      `خطای سرویس OpenRouter (${status})${detail ? `: ${detail.slice(0, 180)}` : ''}. چند لحظه بعد دوباره تلاش کنید.`,
      extra,
    );
  }
  if (status === 400 || status === 422) {
    if (lower.includes('model') && (lower.includes('not found') || lower.includes('invalid model') || lower.includes('no endpoints'))) {
      return new AiError('model-not-found', `مدل «${model}» در دسترس نیست: ${detail.slice(0, 180)}`, extra);
    }
    if (lower.includes('context') && (lower.includes('length') || lower.includes('too long') || lower.includes('maximum'))) {
      return new AiError(
        'provider-error',
        `متن ارسالی برای این مدل بیش از حد طولانی است. مقدار «حداکثر طول متن ارسالی به AI» را کم کنید یا مدلی با Context بزرگ‌تر انتخاب کنید.`,
        extra,
      );
    }
    return new AiError(
      'provider-error',
      `درخواست از نظر ارائه‌دهنده معتبر نبود (${status})${detail ? `: ${detail.slice(0, 220)}` : ''}`,
      extra,
    );
  }
  return new AiError(
    'provider-error',
    `خطای OpenRouter (${status})${detail ? `: ${detail.slice(0, 180)}` : ''}`,
    extra,
  );
}

/** آیا خطا از نوعی است که تکرار درخواست می‌تواند آن را برطرف کند؟ */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof AiError)) return false;
  return error.code === 'rate-limit' || error.code === 'server-error' || error.code === 'network';
}

/** آیا خطای ۴۰۰ به‌دلیل پشتیبانی‌نشدن response_format است؟ */
export function isJsonModeUnsupported(error: unknown): boolean {
  if (!(error instanceof AiError)) return false;
  if (error.code !== 'provider-error' || error.status !== 400) return false;
  const text = error.message.toLowerCase();
  return text.includes('response_format') || text.includes('json') || text.includes('unsupported');
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildHeaders(apiKey: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': 'https://pouyaazim.github.io/weblens/',
    'X-Title': 'WebLens',
  };
}

/** استخراج متن از پیام مدل؛ بعضی ارائه‌دهنده‌ها content را آرایهٔ بخش‌ها برمی‌گردانند. */
function extractMessageText(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const content = (message as { content?: unknown }).content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

async function requestOnce(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  jsonMode: boolean,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  maxTokens?: number,
): Promise<ChatCompletionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.4,
    stream: false,
  };
  // jsonMode فقط وقتی صریحاً لازم باشد؛ برخی مدل‌های رایگان آن را پشتیبانی نمی‌کنند.
  if (maxTokens !== undefined) body.max_tokens = maxTokens;
  if (jsonMode) body.response_format = { type: 'json_object' };

  try {
    const res = await fetch(CHAT_API_URL, {
      method: 'POST',
      redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = redactSecret(await readErrorDetail(res), apiKey);
      throw mapHttpError(res.status, detail, model, headerNumber(res.headers?.get?.('retry-after') ?? null));
    }

    const json = (await readBoundedJson(res, 1_000_000)) as {
      choices?: Array<{ message?: unknown; finish_reason?: string }>;
      model?: string;
      error?: { message?: string; code?: number } | string;
    };

    // بعضی خطاهای ارائه‌دهنده با HTTP 200 و بدنهٔ error برمی‌گردند.
    if (json.error) {
      const detail = typeof json.error === 'string' ? json.error : (json.error.message ?? '');
      throw new AiError('provider-error', `ارائه‌دهنده مدل خطا برگرداند: ${redactSecret(detail, apiKey).slice(0, 200)}`);
    }

    const choice = json.choices?.[0];
    const content = extractMessageText(choice?.message);
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;

    if (!content) {
      if (finishReason === 'length') {
        throw new AiError(
          'invalid-response',
          'پاسخ مدل به‌دلیل محدودیت طول قطع شد و متنی برنگشت. «حداکثر طول متن ارسالی به AI» را کم کنید یا مدل دیگری انتخاب کنید.',
        );
      }
      throw new AiError('invalid-response', 'پاسخ خالی از مدل دریافت شد.');
    }
    if (finishReason === 'length') {
      throw new AiError(
        'invalid-response',
        'پاسخ مدل ناقص است (به محدودیت طول پاسخ رسید). این خروجی به‌عنوان تحلیل کامل پذیرفته نشد.',
      );
    }
    return { content, model: json.model ?? model, finishReason };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof DOMException && e.name === 'AbortError') {
      if (signal?.aborted) {
        throw new AiError('aborted', 'درخواست توسط کاربر لغو شد.');
      }
      throw new AiError('timeout', `پاسخی از OpenRouter در ${Math.round(timeoutMs / 1000)} ثانیه دریافت نشد.`);
    }
    throw new AiError('network', 'خطای شبکه در ارتباط با OpenRouter رخ داد. اتصال اینترنت را بررسی کنید.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * ارسال درخواست Chat Completion به OpenRouter.
 * Retry فقط برای Rate Limit، خطای ۵xx و خطای شبکه انجام می‌شود؛
 * برای 401/402/404 هرگز درخواست تکرار نمی‌شود تا اعتبار یا سهمیه مصرف نشود.
 */
export async function chatCompletion(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
  options: ChatOptions = {},
): Promise<ChatCompletionResult> {
  const key = normalizeApiKey(apiKey);
  if (!key) {
    throw new AiError('missing-key', 'کلید API تنظیم نشده است. در بخش تنظیمات، کلید OpenRouter خود را وارد کنید.');
  }
  if (!key.startsWith('sk-or-')) {
    throw new AiError(
      'invalid-key',
      'این کلید مربوط به OpenRouter نیست. کلید باید با sk-or- شروع شود (نه کلید OpenAI یا Anthropic).',
    );
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const sleep = options.sleep ?? sleepWithSignal;

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) throw new AiError('aborted', 'درخواست توسط کاربر لغو شد.');
    try {
      return await requestOnce(key, model, messages, Boolean(options.jsonMode), timeoutMs, signal, options.maxTokens);
    } catch (e) {
      lastError = e;
      if (e instanceof AiError && e.code === 'aborted') throw e;
      if (attempt >= maxAttempts || !isRetryable(e)) throw e;
      const suggested = e instanceof AiError ? e.retryAfterMs : null;
      const backoff = Math.min(BASE_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS);
      await sleep(suggested ? Math.min(suggested, MAX_DELAY_MS) : backoff, signal);
    }
  }
  throw lastError instanceof Error ? lastError : new AiError('unknown', 'خطای نامشخص در ارتباط با OpenRouter');
}

const STATUS_BY_CODE: Record<string, ConnectionStatus> = {
  'missing-key': 'missing-key',
  'invalid-key': 'invalid-key',
  'insufficient-credits': 'insufficient-credits',
  'rate-limit': 'rate-limited',
  'model-not-found': 'model-unavailable',
  timeout: 'timeout',
  'server-error': 'provider-error',
  'provider-error': 'provider-error',
  network: 'network-error',
  'invalid-response': 'invalid-response',
};

/**
 * آزمایش واقعی اتصال: یک درخواست کوچک با همان مدل انتخاب‌شده.
 * - کلید و مدل را بررسی می‌کند، زمان پاسخ را اندازه می‌گیرد و خطا را دسته‌بندی می‌کند.
 * - Retry نمی‌کند تا وضعیت واقعی همان لحظه گزارش شود.
 * - کلید هرگز در خروجی قرار نمی‌گیرد.
 */
export async function runConnectionTest(
  apiKey: string,
  model: string,
  signal?: AbortSignal,
): Promise<ConnectionTestResult> {
  const requestedModel = model.trim();
  const base = {
    requestedModel,
    resolvedModel: null,
    latencyMs: 0,
    httpStatus: null,
    retryAfterMs: null,
    testedAt: new Date().toISOString(),
  };

  const key = normalizeApiKey(apiKey);
  if (!key) {
    return { ...base, status: 'missing-key', ok: false, message: 'کلید API تنظیم نشده است.' };
  }
  const started = Date.now();
  try {
    const result = await chatCompletion(
      key,
      requestedModel,
      [
        { role: 'system', content: 'You are a connectivity probe. Reply with the single word: OK' },
        { role: 'user', content: 'ping' },
      ],
      signal,
      { jsonMode: false, timeoutMs: CONNECTIVITY_TIMEOUT_MS, maxAttempts: 1 },
    );
    return {
      ...base,
      status: 'connected',
      ok: true,
      message: `اتصال به OpenRouter برقرار است و مدل پاسخ داد.`,
      resolvedModel: result.model,
      latencyMs: Date.now() - started,
      httpStatus: 200,
    };
  } catch (e) {
    const latencyMs = Date.now() - started;
    if (e instanceof AiError) {
      return {
        ...base,
        status: STATUS_BY_CODE[e.code] ?? 'provider-error',
        ok: false,
        message: e.message,
        latencyMs,
        httpStatus: e.status,
        retryAfterMs: e.retryAfterMs,
      };
    }
    return {
      ...base,
      status: 'provider-error',
      ok: false,
      message: e instanceof Error ? e.message : 'خطای نامشخص',
      latencyMs,
    };
  }
}
