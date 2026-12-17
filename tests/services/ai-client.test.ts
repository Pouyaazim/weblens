import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runAiRequest, clearAiCache, extractJson, parseAiOutput } from '@/services/ai/client';
import { AiError, type AiSettings } from '@/types/ai';
import { AI_RESPONSE_SCHEMAS } from '@/services/ai/schemas';

const SETTINGS: AiSettings = {
  enabled: true,
  apiKey: 'sk-or-v1-testkey0000000000',
  model: 'test/model',
  fallbackModel: '',
  language: 'fa',
};

const FAQ = JSON.stringify({ questions: [{ question: 'چرا؟', answer: 'چون.' }] });

function mockResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    body: new Response(JSON.stringify(body)).body,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function stubFetch(handler: (url: string, init?: RequestInit) => unknown): Array<{ init?: RequestInit }> {
  const calls: Array<{ init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ init });
      return handler(url, init);
    }),
  );
  return calls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
  clearAiCache();
});

describe('Context budgeting and Cache', () => {
  it('پاسخ موفق را اعتبارسنجی و Cache می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }], model: 'test/model' }));
    const first = await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'محتوا' } });
    expect(first.structured).not.toBeNull();
    expect(first.cached).toBe(false);
    expect(first.validationError).toBeNull();

    const second = await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'محتوا' } });
    expect(second.cached).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('تغییر مدل، Cache را باطل می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }] }));
    await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'محتوا' } });
    await runAiRequest({ ...SETTINGS, model: 'other/model' }, { task: 'faq', payload: { متن: 'محتوا' } });
    expect(calls).toHaveLength(2);
  });

  it('تغییر Context، Cache را باطل می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }] }));
    await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'نسخه اول' } });
    await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'نسخه دوم' } });
    expect(calls).toHaveLength(2);
  });

  it('درخواست‌های هم‌زمان یکسان را ادغام می‌کند', async () => {
    let resolveFetch: ((value: unknown) => void) | undefined;
    const calls = stubFetch(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const p1 = runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'x' } });
    const p2 = runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'x' } });
    await Promise.resolve();
    resolveFetch!(mockResponse({ choices: [{ message: { content: FAQ } }] }));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(calls).toHaveLength(1);
    expect(r1.content).toBe(r2.content);
  });

  it('bypassCache درخواست را دوباره می‌فرستد', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }] }));
    await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'y' } });
    await runAiRequest(SETTINGS, { task: 'faq', payload: { متن: 'y' } }, 6000, undefined, { bypassCache: true });
    expect(calls).toHaveLength(2);
  });

  it('متن بزرگ‌تر از Context Limit را می‌برد و truncate را گزارش می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }] }));
    const big = 'الف'.repeat(20_000);
    const result = await runAiRequest(
      SETTINGS,
      { task: 'faq', payload: { متن: big }, meta: { truncated: true } },
      1_000,
    );
    expect(result.truncated).toBe(true);
    const body = JSON.parse(String(calls[0]!.init?.body ?? '{}')) as { messages: Array<{ content: string }> };
    expect(body.messages[1]!.content.length).toBeLessThan(1_500);
  });
});

describe('JSON extraction and validation', () => {
  it('JSON داخل بلوک ```json را استخراج می‌کند', () => {
    const content = 'نتیجه:\n```json\n{"a":1}\n```\nپایان';
    expect(JSON.parse(extractJson(content))).toEqual({ a: 1 });
  });

  it('JSON با متن اضافی اطراف را استخراج می‌کند', () => {
    expect(JSON.parse(extractJson('خب {"b":2} تمام'))).toEqual({ b: 2 });
  });

  it('خروجی غیر JSON را با پیام روشن رد می‌کند', () => {
    const parsed = parseAiOutput('faq', 'این JSON نیست');
    expect(parsed.structured).toBeNull();
    expect(parsed.validationError).toContain('JSON');
  });

  it('خروجی ناقص (نبود فیلد) را رد می‌کند و باز هم JSON معتبر می‌داند', () => {
    const parsed = parseAiOutput('meta-title', JSON.stringify({ suggestions: [] }));
    expect(parsed.structured).toBeNull();
    expect(parsed.validationError).toContain('ساختار');
  });

  it('هر تسک واقعی اسکیمای خودش را دارد', () => {
    const tasks = [
      'meta-title', 'meta-description', 'headings', 'improve-text', 'faq', 'schema',
      'explain-issue', 'deep-analysis', 'geo-analysis', 'content-structure',
      'prioritized-suggestions', 'analyze-intent',
    ] as const;
    for (const task of tasks) expect(AI_RESPONSE_SCHEMAS[task]).toBeDefined();
  });
});

describe('Failure handling', () => {
  it('کلید نامعتبر را بدون Retry و بدون فراخوانی مدل جایگزین رد می‌کند', async () => {
    const calls = stubFetch(() => mockResponse({ error: { message: 'nope' } }, 401));
    await expect(
      runAiRequest({ ...SETTINGS, fallbackModel: 'fallback/model' }, { task: 'faq', payload: {} }),
    ).rejects.toMatchObject({ code: 'invalid-key' });
    expect(calls).toHaveLength(1);
  });

  it('در شکست مدل اصلی، مدل جایگزین پاسخ می‌دهد و requestedModel حفظ می‌شود', async () => {
    stubFetch((_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      if (body.model === 'test/model') return mockResponse({ error: { message: 'No endpoints found' } }, 404);
      return mockResponse({ choices: [{ message: { content: FAQ } }], model: body.model });
    });
    const result = await runAiRequest({ ...SETTINGS, fallbackModel: 'fallback/model' }, { task: 'faq', payload: {} });
    expect(result.model).toBe('fallback/model');
    expect(result.requestedModel).toBe('test/model');
  });

  it('لغو کاربر را aborted برمی‌گرداند', async () => {
    stubFetch(() => mockResponse({ choices: [{ message: { content: FAQ } }] }));
    const controller = new AbortController();
    controller.abort();
    await expect(runAiRequest(SETTINGS, { task: 'faq', payload: { a: 'b' } }, 6000, controller.signal))
      .rejects.toMatchObject({ code: 'aborted' });
  });

  it('اگر response_format پشتیبانی نشود، یک‌بار بدون آن تلاش می‌کند', async () => {
    let attempt = 0;
    const calls = stubFetch(() => {
      attempt++;
      if (attempt === 1) return mockResponse({ error: { message: 'response_format is not supported' } }, 400);
      return mockResponse({ choices: [{ message: { content: FAQ } }] });
    });
    const result = await runAiRequest(SETTINGS, { task: 'faq', payload: { z: '1' } });
    expect(result.structured).not.toBeNull();
    expect(calls).toHaveLength(2);
    const secondBody = JSON.parse(String(calls[1]!.init?.body ?? '{}')) as Record<string, unknown>;
    expect(secondBody.response_format).toBeUndefined();
  });

  it('خطای غیر AiError را به unknown تبدیل می‌کند', async () => {
    stubFetch(() => {
      throw new Error('boom');
    });
    await expect(runAiRequest(SETTINGS, { task: 'faq', payload: { q: '1' } })).rejects.toBeInstanceOf(AiError);
  });
});
