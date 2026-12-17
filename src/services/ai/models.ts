/**
 * رجیستری مدل‌های OpenRouter.
 * - هیچ مدلی در کد قفل نشده است؛ کاربر می‌تواند مدل را انتخاب یا دستی وارد کند.
 * - «رایگان بودن» از دادهٔ واقعی pricing در پاسخ /models استخراج می‌شود، نه از پسوند نام.
 */
import type { AiModelInfo } from '@/types/ai';
import { readBoundedJson } from '@/services/http/bounded-json';

const MODELS_TIMEOUT_MS = 15_000;

interface RawModel {
  id?: unknown;
  name?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown } | null;
  context_length?: unknown;
  supported_parameters?: unknown;
}

function priceValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** مدل رایگان است اگر قیمت هر دو سمت (ورودی و خروجی) صفر باشد. */
function isFreeModel(raw: RawModel): boolean {
  const prompt = priceValue(raw.pricing?.prompt);
  const completion = priceValue(raw.pricing?.completion);
  if (prompt === null || completion === null) return false;
  return prompt === 0 && completion === 0;
}

/** دریافت فهرست واقعی مدل‌ها از OpenRouter. */
export async function fetchModels(
  apiKey?: string,
  signal?: AbortSignal,
  timeoutMs = MODELS_TIMEOUT_MS,
): Promise<AiModelInfo[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  const headers: Record<string, string> = {};
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers, signal: controller.signal, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!res.ok) {
      throw new Error(
        res.status === 401
          ? 'کلید API برای دریافت فهرست مدل‌ها پذیرفته نشد (۴۰۱).'
          : `دریافت فهرست مدل‌ها ناموفق بود (${res.status}). می‌توانید شناسه مدل را دستی وارد کنید.`,
      );
    }
    const json = (await readBoundedJson(res, 4000000)) as { data?: RawModel[] };
    const models: AiModelInfo[] = [];
    for (const raw of json.data ?? []) {
      if (typeof raw.id !== 'string' || !raw.id.trim()) continue;
      const supported = Array.isArray(raw.supported_parameters)
        ? raw.supported_parameters.filter((p): p is string => typeof p === 'string')
        : [];
      models.push({
        id: raw.id,
        name: typeof raw.name === 'string' && raw.name ? raw.name : raw.id,
        isFree: isFreeModel(raw),
        contextLength: typeof raw.context_length === 'number' ? raw.context_length : null,
        pricing: {
          prompt: String(raw.pricing?.prompt ?? ''),
          completion: String(raw.pricing?.completion ?? ''),
        },
        supportedParameters: supported,
      });
    }
    // مدل‌های رایگان اول، سپس بر اساس نام.
    return models.sort((a, b) => {
      if (a.isFree !== b.isFree) return Number(b.isFree) - Number(a.isFree);
      return a.id.localeCompare(b.id);
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      if (signal?.aborted) throw new Error('دریافت فهرست مدل‌ها لغو شد.');
      throw new Error('دریافت فهرست مدل‌ها زمان‌بر شد. دوباره تلاش کنید یا شناسه مدل را دستی وارد کنید.');
    }
    throw e instanceof Error ? e : new Error('دریافت فهرست مدل‌ها ناموفق بود.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** اعتبارسنجی فرمت Model ID. */
export function isValidModelId(id: string): boolean {
  return /^[a-zA-Z0-9._\-/:]+$/.test(id.trim()) && id.trim().length > 2;
}

/** آیا مدل انتخاب‌شده در فهرست واقعی OpenRouter وجود دارد؟ (null یعنی فهرست در دست نیست.) */
export function isModelAvailable(models: AiModelInfo[], id: string): boolean | null {
  if (models.length === 0) return null;
  return models.some((m) => m.id === id.trim());
}

/** آیا مدل از خروجی JSON ساخت‌یافته پشتیبانی می‌کند؟ (null یعنی اطلاعاتی نداریم.) */
export function supportsJsonMode(model: AiModelInfo | undefined): boolean | null {
  if (!model || model.supportedParameters.length === 0) return null;
  return model.supportedParameters.includes('response_format');
}
