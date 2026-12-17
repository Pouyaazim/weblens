import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  chatCompletion,
  normalizeApiKey,
  redactSecret,
  runConnectionTest,
  isJsonModeUnsupported,
} from '@/services/ai/openrouter';
import { AiError } from '@/types/ai';

const KEY = 'sk-or-v1-testkey0000000000';
const NO_SLEEP = async () => {};

interface MockResponseInit {
  status?: number;
  headers?: Record<string, string>;
}

function mockResponse(body: unknown, init: MockResponseInit = {}) {
  const status = init.status ?? 200;
  const headers = init.headers ?? {};
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    body: new Response(JSON.stringify(body)).body,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

interface Captured {
  url: string;
  init?: RequestInit;
}

function stubFetch(handler: (url: string, init?: RequestInit) => unknown | Promise<unknown>): Captured[] {
  const calls: Captured[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return handler(url, init);
    }),
  );
  return calls;
}

function bodyOf(call: Captured): Record<string, unknown> {
  return JSON.parse(String(call.init?.body ?? '{}')) as Record<string, unknown>;
}

const messages = [{ role: 'user' as const, content: 'سلام' }];

describe('OpenRouter request engine', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('درخواست را به Endpoint رسمی با Authorization و مدل انتخاب‌شده می‌فرستد', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: 'OK' } }], model: 'chosen/model' }));
    await chatCompletion(KEY, 'chosen/model', messages, undefined, { sleep: NO_SLEEP });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0]!.init?.method).toBe('POST');
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(headers['Content-Type']).toBe('application/json');
    const body = bodyOf(calls[0]!);
    expect(body.model).toBe('chosen/model');
    expect(body.stream).toBe(false);
    expect(body.messages).toEqual(messages);
    expect(body.response_format).toBeUndefined();
  });

  it('در حالت JSON، response_format را اضافه می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: '{}' } }] }));
    await chatCompletion(KEY, 'm', messages, undefined, { jsonMode: true, sleep: NO_SLEEP });
    expect(bodyOf(calls[0]!).response_format).toEqual({ type: 'json_object' });
  });

  it('پاسخ معتبر را با مدل واقعی برگردانده‌شده توسط OpenRouter برمی‌گرداند', async () => {
    stubFetch(() => mockResponse({ choices: [{ message: { content: 'hello' } }], model: 'provider/actual' }));
    const result = await chatCompletion(KEY, 'requested/model', messages, undefined, { sleep: NO_SLEEP });
    expect(result.content).toBe('hello');
    expect(result.model).toBe('provider/actual');
  });

  it('content آرایه‌ای (چندبخشی) را به متن تبدیل می‌کند', async () => {
    stubFetch(() =>
      mockResponse({ choices: [{ message: { content: [{ type: 'text', text: 'بخش اول ' }, { type: 'text', text: 'بخش دوم' }] } }] }),
    );
    const result = await chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP });
    expect(result.content).toBe('بخش اول بخش دوم');
  });

  it('پاسخ خالی را invalid-response می‌داند', async () => {
    stubFetch(() => mockResponse({ choices: [{ message: { content: '' } }] }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it('پاسخ ناقص (finish_reason=length) را به‌عنوان تحلیل معتبر نمی‌پذیرد', async () => {
    stubFetch(() => mockResponse({ choices: [{ message: { content: '{"a":1}' }, finish_reason: 'length' }] }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it('خطای ارائه‌دهنده با HTTP 200 را تشخیص می‌دهد', async () => {
    stubFetch(() => mockResponse({ error: { message: 'upstream provider failed' } }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'provider-error',
    });
  });

  it('401 را invalid-key می‌داند و Retry نمی‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ error: { message: 'No auth credentials found' } }, { status: 401 }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'invalid-key',
      status: 401,
    });
    expect(calls).toHaveLength(1);
  });

  it('402 را insufficient-credits می‌داند و Retry نمی‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ error: { message: 'Insufficient credits' } }, { status: 402 }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'insufficient-credits',
    });
    expect(calls).toHaveLength(1);
  });

  it('403 را provider-error می‌داند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'forbidden' } }, { status: 403 }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'provider-error',
    });
  });

  it('404 را model-not-found می‌داند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'No endpoints found' } }, { status: 404 }));
    await expect(chatCompletion(KEY, 'missing/model', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'model-not-found',
    });
  });

  it('400 با پیام «مدل ناموجود» را model-not-found می‌داند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'model not found: foo/bar' } }, { status: 400 }));
    await expect(chatCompletion(KEY, 'foo/bar', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'model-not-found',
    });
  });

  it('400 به‌دلیل طول زیاد Context، پیام راهنما می‌دهد', async () => {
    stubFetch(() => mockResponse({ error: { message: 'maximum context length is 8192 tokens' } }, { status: 400 }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toThrow(/طولانی/);
  });

  it('429 را با احترام به Retry-After یک‌بار تکرار می‌کند', async () => {
    const delays: number[] = [];
    const calls = stubFetch(() =>
      mockResponse({ error: { message: 'rate limited' } }, { status: 429, headers: { 'retry-after': '2' } }),
    );
    await expect(
      chatCompletion(KEY, 'm', messages, undefined, {
        sleep: async (ms) => {
          delays.push(ms);
        },
      }),
    ).rejects.toMatchObject({ code: 'rate-limit' });
    expect(calls).toHaveLength(2);
    expect(delays[0]).toBeLessThanOrEqual(2_500);
    expect(delays[0]).toBeGreaterThan(0);
  });

  it('خطای 5xx را retry می‌کند و سپس server-error برمی‌گرداند', async () => {
    const calls = stubFetch(() => mockResponse('upstream error', { status: 503 }));
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'server-error',
    });
    expect(calls).toHaveLength(2);
  });

  it('خطای شبکه را retry می‌کند و network برمی‌گرداند', async () => {
    const calls = stubFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'network',
    });
    expect(calls).toHaveLength(2);
  });

  it('با maxAttempts=1 هیچ Retry انجام نمی‌دهد', async () => {
    const calls = stubFetch(() => mockResponse('boom', { status: 500 }));
    await expect(
      chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP, maxAttempts: 1 }),
    ).rejects.toMatchObject({ code: 'server-error' });
    expect(calls).toHaveLength(1);
  });

  it('Timeout را timeout گزارش می‌کند', async () => {
    stubFetch((_url, init) => {
      const signal = init?.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    });
    await expect(
      chatCompletion(KEY, 'm', messages, undefined, { timeoutMs: 20, sleep: NO_SLEEP }),
    ).rejects.toMatchObject({ code: 'timeout' });
  });

  it('لغو توسط کاربر را aborted گزارش می‌کند (نه timeout)', async () => {
    stubFetch(() => {
      throw new DOMException('Aborted', 'AbortError');
    });
    const controller = new AbortController();
    controller.abort();
    await expect(chatCompletion(KEY, 'm', messages, controller.signal, { sleep: NO_SLEEP })).rejects.toMatchObject({
      code: 'aborted',
    });
  });

  it('کلید خالی یا غیر OpenRouter را رد می‌کند', async () => {
    await expect(chatCompletion('   ', 'm', messages)).rejects.toMatchObject({ code: 'missing-key' });
    await expect(chatCompletion('sk-openai-abc', 'm', messages)).rejects.toMatchObject({ code: 'invalid-key' });
  });

  it('کلید را در پیام خطا افشا نمی‌کند', async () => {
    stubFetch(() => mockResponse({ error: { message: `invalid key ${KEY}` } }, { status: 401 }));
    let caught: unknown = null;
    try {
      await chatCompletion(KEY, 'm', messages, undefined, { sleep: NO_SLEEP });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AiError);
    expect((caught as Error).message).not.toContain(KEY);
    expect(redactSecret(`key=${KEY}`, KEY)).toBe('key=sk-or-***');
  });

  it('json mode پشتیبانی‌نشده را فقط برای خطای ۴۰۰ مرتبط تشخیص می‌دهد', () => {
    expect(isJsonModeUnsupported(new AiError('provider-error', 'response_format is unsupported', { status: 400 }))).toBe(true);
    expect(isJsonModeUnsupported(new AiError('provider-error', 'invalid messages', { status: 400 }))).toBe(false);
    expect(isJsonModeUnsupported(new AiError('invalid-key', 'response_format', { status: 401 }))).toBe(false);
  });

  it('normalizeApiKey فاصله و کوتیشن و کاراکتر نامرئی را پاک می‌کند', () => {
    expect(normalizeApiKey(' " sk-or-v1- ab\u200Bc " ')).toBe('sk-or-v1-abc');
  });
});

describe('Connection test', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('بدون کلید، missing-key برمی‌گرداند', async () => {
    const result = await runConnectionTest('', 'some/model');
    expect(result.status).toBe('missing-key');
    expect(result.ok).toBe(false);
  });

  it('در اتصال موفق، مدل پاسخ‌دهنده و زمان پاسخ را گزارش می‌کند', async () => {
    stubFetch(() => mockResponse({ choices: [{ message: { content: 'OK' } }], model: 'provider/actual' }));
    const result = await runConnectionTest(KEY, 'requested/model');
    expect(result.status).toBe('connected');
    expect(result.ok).toBe(true);
    expect(result.resolvedModel).toBe('provider/actual');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.httpStatus).toBe(200);
    expect(result.message).not.toContain(KEY);
  });

  it('کلید نامعتبر را Invalid API Key گزارش می‌کند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'nope' } }, { status: 401 }));
    const result = await runConnectionTest(KEY, 'm');
    expect(result.status).toBe('invalid-key');
    expect(result.ok).toBe(false);
  });

  it('مدل در دسترس نبودن را Model Unavailable گزارش می‌کند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'No endpoints found' } }, { status: 404 }));
    const result = await runConnectionTest(KEY, 'gone/model');
    expect(result.status).toBe('model-unavailable');
    expect(result.requestedModel).toBe('gone/model');
  });

  it('Rate Limit را با retry-after گزارش می‌کند و Retry نمی‌کند', async () => {
    const calls = stubFetch(() =>
      mockResponse({ error: { message: 'rate limited' } }, { status: 429, headers: { 'retry-after': '7' } }),
    );
    const result = await runConnectionTest(KEY, 'm');
    expect(result.status).toBe('rate-limited');
    expect(result.retryAfterMs).toBe(7000);
    expect(calls).toHaveLength(1);
  });

  it('بدون اعتبار را Insufficient Credits گزارش می‌کند', async () => {
    stubFetch(() => mockResponse({ error: { message: 'Insufficient credits' } }, { status: 402 }));
    const result = await runConnectionTest(KEY, 'paid/model');
    expect(result.status).toBe('insufficient-credits');
  });
});
