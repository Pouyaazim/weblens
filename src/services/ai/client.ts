/**
 * مدیر درخواست‌های AI — Model Router + Context Guard + Response Validator.
 * - خروجی با Zod اعتبارسنجی می‌شود؛ خروجی نامعتبر برنامه را خراب نمی‌کند و به‌عنوان یافتهٔ قطعی پذیرفته نمی‌شود.
 * - درخواست‌های تکراری هم‌زمان ادغام و پاسخ‌های یکسان کوتاه‌مدت Cache می‌شوند.
 * - Cache با تغییر مدل، زبان، Context Limit یا محتوای ارسالی باطل می‌شود (کلید Cache شامل همهٔ آن‌هاست).
 */
import type { AiRequest, AiResult, AiSettings, AiTask } from '@/types/ai';
import { AiError } from '@/types/ai';
import { chatCompletion, isJsonModeUnsupported } from './openrouter';
import { buildMessages } from './prompts';
import { AI_RESPONSE_SCHEMAS } from './schemas';
import { truncate } from '@/utils/text';

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 30;
const DEFAULT_CONTEXT_LIMIT = 6000;

interface CacheEntry {
  result: AiResult;
  storedAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<AiResult>>();

/** پاک‌کردن Cache؛ در تست‌ها و هنگام تغییر تنظیمات اتصال لازم است. */
export function clearAiCache(): void {
  responseCache.clear();
  inFlight.clear();
}

/** هش پایدار و کوتاه (FNV-1a) تا کلید Cache شامل کلید API یا متن کامل نباشد. */
function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function fingerprint(settings: AiSettings, req: AiRequest, contextLimit: number, model: string): string {
  const payload = Object.keys(req.payload)
    .sort()
    .map((k) => `${k}=${req.payload[k]}`)
    .join('\u0001');
  return hashString(
    [model, settings.language, contextLimit, req.task, payload, settings.apiKey ? hashString(settings.apiKey) : 'no-key'].join('\u0002'),
  );
}

/** استخراج JSON از خروجی مدل؛ بلوک‌های ```json را نیز پشتیبانی می‌کند. */
export function extractJson(content: string): string {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced?.[1] ?? content;
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return source.trim();
  return source.slice(start, end + 1);
}

function summarizeIssues(issues: Array<{ path: Array<string | number>; message: string }>): string {
  return issues
    .slice(0, 3)
    .map((i) => `${i.path.length ? i.path.join('.') : 'ریشه'}: ${i.message}`)
    .join(' | ');
}

interface ParsedOutput {
  structured: unknown;
  validationError: string | null;
}

/** اعتبارسنجی خروجی مدل با اسکیمای همان تسک. */
export function parseAiOutput(task: AiTask, content: string): ParsedOutput {
  const schema = AI_RESPONSE_SCHEMAS[task];
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(content));
  } catch {
    return {
      structured: null,
      validationError: 'پاسخ مدل JSON معتبر نبود؛ خروجی خام نمایش داده می‌شود و به‌عنوان یافتهٔ قطعی ثبت نشد.',
    };
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const detail = summarizeIssues(result.error.issues as Array<{ path: Array<string | number>; message: string }>);
    return {
      structured: null,
      validationError: `ساختار پاسخ مدل با اسکیمای مورد انتظار هم‌خوان نبود${detail ? ` (${detail})` : ''}. دوباره تلاش کنید یا مدل دیگری انتخاب کنید.`,
    };
  }
  return { structured: result.data, validationError: null };
}

/** اعمال بودجهٔ نویسه‌ای روی payload (لایهٔ ایمنی؛ ساخت Context در buildPageContext انجام می‌شود). */
function enforceBudget(payload: Record<string, string>, limit: number): Record<string, string> {
  const fields: Record<string, string> = {};
  let remaining = Math.max(400, limit);
  for (const [key, value] of Object.entries(payload)) {
    if (remaining <= 20) break;
    const clipped = truncate(value, remaining);
    fields[key] = clipped;
    remaining -= clipped.length + key.length + 4;
  }
  return fields;
}

async function runWithModel(
  settings: AiSettings,
  req: AiRequest,
  model: string,
  contextLimit: number,
  signal?: AbortSignal,
  requestedModel: string = model,
): Promise<AiResult> {
  const payload = enforceBudget(req.payload, contextLimit);
  const messages = buildMessages(req.task, payload, settings.language);
  const startedAt = Date.now();

  let completion;
  try {
    completion = await chatCompletion(settings.apiKey, model, messages, signal, { jsonMode: true });
  } catch (e) {
    // برخی مدل‌ها response_format را نمی‌پذیرند؛ یک‌بار بدون آن تلاش می‌کنیم.
    if (!isJsonModeUnsupported(e)) throw e;
    completion = await chatCompletion(settings.apiKey, model, messages, signal, { jsonMode: false });
  }

  const { structured, validationError } = parseAiOutput(req.task, completion.content);
  const inputChars = Object.values(payload).reduce((sum, v) => sum + v.length, 0);

  return {
    task: req.task,
    model: completion.model,
    requestedModel,
    content: completion.content,
    structured,
    validationError,
    truncated: Boolean(req.meta?.truncated),
    approxInputTokens: req.meta?.approxInputTokens ?? Math.ceil(inputChars / 4),
    latencyMs: Date.now() - startedAt,
    cached: false,
    createdAt: new Date().toISOString(),
  };
}

/** آیا خطا اجازهٔ امتحان‌کردن مدل جایگزین را می‌دهد؟ (خطای کلید هرگز.) */
function canUseFallback(code: AiError['code']): boolean {
  return code === 'model-not-found' || code === 'rate-limit' || code === 'provider-error' || code === 'server-error';
}

export interface RunOptions {
  /** نادیده گرفتن Cache (مثلاً «دوباره تلاش» دستی). */
  bypassCache?: boolean;
}

/**
 * اجرای درخواست AI با Cache، ادغام درخواست‌های تکراری و مدل جایگزین.
 * در صورت لغو با signal، خطای aborted برگردانده می‌شود (نه timeout).
 */
export async function runAiRequest(
  settings: AiSettings,
  req: AiRequest,
  contextLimit = DEFAULT_CONTEXT_LIMIT,
  signal?: AbortSignal,
  options: RunOptions = {},
): Promise<AiResult> {
  if (!settings.enabled) throw new AiError('missing-key', 'هوش مصنوعی در تنظیمات فعال نیست.');
  if (!settings.apiKey) throw new AiError('missing-key', 'کلید API تنظیم نشده است.');

  const cacheKey = fingerprint(settings, req, contextLimit, settings.model);
  if (!options.bypassCache) {
    const cached = responseCache.get(cacheKey);
    if (cached && Date.now() - cached.storedAt < CACHE_TTL_MS) {
      return { ...cached.result, cached: true };
    }
    if (cached) responseCache.delete(cacheKey);

    const pending = inFlight.get(cacheKey);
    if (pending) return pending;
  }

  const run = (async (): Promise<AiResult> => {
    try {
      const result = await runWithModel(settings, req, settings.model, contextLimit, signal, settings.model);
      responseCache.set(cacheKey, { result, storedAt: Date.now() });
      if (responseCache.size > CACHE_MAX_ENTRIES) {
        const oldest = responseCache.keys().next().value;
        if (oldest) responseCache.delete(oldest);
      }
      return result;
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('unknown', 'خطای نامشخص');
      if (err.code === 'aborted') throw err;
      const fallback = settings.fallbackModel?.trim();
      if (fallback && fallback !== settings.model && canUseFallback(err.code)) {
        const result = await runWithModel(settings, req, fallback, contextLimit, signal, settings.model);
        return result;
      }
      throw err;
    }
  })();

  inFlight.set(cacheKey, run);
  try {
    return await run;
  } finally {
    inFlight.delete(cacheKey);
  }
}
