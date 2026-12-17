import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchModels, isModelAvailable, isValidModelId, supportsJsonMode } from '@/services/ai/models';

function mockResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    body: new Response(JSON.stringify(body)).body,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const CATALOG = {
  data: [
    {
      id: 'paid/model',
      name: 'Paid Model',
      pricing: { prompt: '0.000001', completion: '0.000002' },
      context_length: 128000,
      supported_parameters: ['response_format', 'temperature'],
    },
    {
      id: 'free/model:free',
      name: 'Free Model',
      pricing: { prompt: '0', completion: '0' },
      context_length: 32000,
      supported_parameters: ['temperature'],
    },
    {
      // قیمت ورودی صفر ولی خروجی پرداختی: رایگان نیست
      id: 'half-free/model',
      pricing: { prompt: '0', completion: '0.000001' },
    },
    { name: 'بدون شناسه' },
  ],
};

describe('Model registry', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('مدل رایگان را از pricing واقعی تشخیص می‌دهد، نه از نام', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockResponse(CATALOG)));
    const models = await fetchModels();
    const free = models.find((m) => m.id === 'free/model:free');
    const paid = models.find((m) => m.id === 'paid/model');
    const halfFree = models.find((m) => m.id === 'half-free/model');
    expect(free?.isFree).toBe(true);
    expect(paid?.isFree).toBe(false);
    expect(halfFree?.isFree).toBe(false);
  });

  it('مدل‌های رایگان را اول مرتب می‌کند و مدل بدون شناسه را نادیده می‌گیرد', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockResponse(CATALOG)));
    const models = await fetchModels();
    expect(models).toHaveLength(3);
    expect(models[0]!.isFree).toBe(true);
    expect(models.some((m) => !m.id)).toBe(false);
  });

  it('Context Length و پارامترهای پشتیبانی‌شده را نگه می‌دارد', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockResponse(CATALOG)));
    const models = await fetchModels();
    const paid = models.find((m) => m.id === 'paid/model')!;
    expect(paid.contextLength).toBe(128000);
    expect(supportsJsonMode(paid)).toBe(true);
    expect(supportsJsonMode(models.find((m) => m.id === 'free/model:free'))).toBe(false);
    expect(supportsJsonMode(undefined)).toBeNull();
  });

  it('کلید را در هدر Authorization می‌فرستد', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer sk-or-v1-x');
      return mockResponse(CATALOG);
    });
    vi.stubGlobal('fetch', fetchMock);
    await fetchModels('sk-or-v1-x');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('خطای 401 را پیام مشخص می‌دهد', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockResponse({ error: 'nope' }, 401)));
    await expect(fetchModels('sk-or-v1-x')).rejects.toThrow(/۴۰۱|کلید/);
  });

  it('Timeout دریافت فهرست را مدیریت می‌کند', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        const signal = init?.signal;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      }),
    );
    await expect(fetchModels(undefined, undefined, 20)).rejects.toThrow(/زمان‌بر/);
  });

  it('تشخیص در دسترس بودن مدل و اعتبار شناسه', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockResponse(CATALOG)));
    const models = await fetchModels();
    expect(isModelAvailable(models, 'paid/model')).toBe(true);
    expect(isModelAvailable(models, 'gone/model')).toBe(false);
    expect(isModelAvailable([], 'anything')).toBeNull();
    expect(isValidModelId('openrouter/auto')).toBe(true);
    expect(isValidModelId('a b')).toBe(false);
    expect(isValidModelId('x')).toBe(false);
  });
});
