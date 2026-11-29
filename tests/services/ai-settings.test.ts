import { describe, it, expect, beforeEach, vi } from 'vitest';

const memory = vi.hoisted(() => new Map<string, unknown>());

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: memory.get(key) }),
        set: async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) memory.set(key, value);
        },
        remove: async (key: string) => {
          memory.delete(key);
        },
      },
    },
  },
}));

import { loadSettings, saveSettings, clearAllLocalData } from '@/services/storage/settings';
import { DEFAULT_SETTINGS } from '@/types/settings';
import { runAiRequest, clearAiCache } from '@/services/ai/client';
import { buildPageContext } from '@/services/ai/context';
import { analyzePage } from '@/services/analysis-service';
import { articlePage } from '../fixtures/pages';

const KEY = 'sk-or-v1-abcdef0000000000';

describe('API Key storage', () => {
  beforeEach(() => {
    memory.clear();
  });

  it('در نبود داده، تنظیمات پیش‌فرض برمی‌گردد', async () => {
    const settings = await loadSettings();
    expect(settings.ai.apiKey).toBe('');
    expect(settings.ai.enabled).toBe(DEFAULT_SETTINGS.ai.enabled);
  });

  it('کلید را ذخیره و درست بازیابی می‌کند', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: KEY, enabled: true } });
    const loaded = await loadSettings();
    expect(loaded.ai.apiKey).toBe(KEY);
    expect(loaded.ai.enabled).toBe(true);
  });

  it('کلید چسبیده با فاصله/کوتیشن/کاراکتر نامرئی را هنگام ذخیره پاک‌سازی می‌کند', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: `  "sk-or-v1-ab\u200Bcd"  ` } });
    expect((await loadSettings()).ai.apiKey).toBe('sk-or-v1-abcd');
  });

  it('کلید را می‌توان جایگزین کرد', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: KEY } });
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: 'sk-or-v1-newkey000' } });
    expect((await loadSettings()).ai.apiKey).toBe('sk-or-v1-newkey000');
  });

  it('کلید را می‌توان حذف کرد', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: KEY } });
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: '' } });
    expect((await loadSettings()).ai.apiKey).toBe('');
  });

  it('انتخاب مدل Persist می‌شود', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, model: 'google/gemini-2.0-flash-exp:free' } });
    expect((await loadSettings()).ai.model).toBe('google/gemini-2.0-flash-exp:free');
  });

  it('پاک‌سازی کامل داده‌ها کلید را حذف می‌کند', async () => {
    const base = await loadSettings();
    await saveSettings({ ...base, ai: { ...base.ai, apiKey: KEY } });
    await clearAllLocalData();
    expect((await loadSettings()).ai.apiKey).toBe('');
  });
});

describe('AI Analysis integration path', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    clearAiCache();
  });

  it('Context واقعی صفحه را می‌فرستد و کلید فقط در هدر Authorization است', async () => {
    const analysis = analyzePage(articlePage);
    const context = buildPageContext(analysis, { limit: 6000, includePageText: true });
    let captured: { url: string; init?: RequestInit } | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        captured = { url, init };
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ summary: 'خلاصه', strengths: [], weaknesses: [], opportunities: [] }) } }],
            model: 'test/model',
          }),
          text: async () => '',
        };
      }),
    );

    const result = await runAiRequest(
      { enabled: true, apiKey: KEY, model: 'test/model', fallbackModel: '', language: 'fa' },
      { task: 'deep-analysis', payload: context.fields, meta: { truncated: context.truncated, approxInputTokens: context.approxTokens } },
      6000,
    );

    expect(captured).not.toBeNull();
    const body = String(captured!.init?.body ?? '');
    // یافته‌های واقعی موتور در پرامپت هستند
    expect(body).toContain(articlePage.title);
    expect(body).toContain('یافته‌های کلیدی');
    // کلید فقط در هدر است و در بدنه درخواست نیست
    expect(body).not.toContain(KEY);
    expect((captured!.init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(result.structured).not.toBeNull();
  });

  it('گزارش ذخیره‌شده هیچ ردی از کلید API ندارد', async () => {
    const report = JSON.stringify(analyzePage(articlePage));
    expect(report).not.toMatch(/sk-or-/);
    expect(report).not.toContain(KEY);
  });
});
