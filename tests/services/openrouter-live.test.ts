/**
 * تست اختیاری اتصال واقعی به OpenRouter.
 * - فقط وقتی اجرا می‌شود که متغیر محیطی OPENROUTER_TEST_KEY تنظیم شده باشد.
 * - هیچ کلید واقعی در کد یا مخزن قرار نمی‌گیرد.
 * - اجرا: OPENROUTER_TEST_KEY=sk-or-v1-... npx vitest run tests/services/openrouter-live.test.ts
 */
import { describe, it, expect } from 'vitest';
import { runConnectionTest } from '@/services/ai/openrouter';

const env = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const LIVE_KEY = env.OPENROUTER_TEST_KEY ?? '';
const LIVE_MODEL = env.OPENROUTER_TEST_MODEL ?? 'openrouter/auto';

describe.skipIf(!LIVE_KEY)('OpenRouter live connectivity (opt-in)', () => {
  it(
    'اتصال واقعی با کلید تستی برقرار می‌شود',
    async () => {
      const result = await runConnectionTest(LIVE_KEY, LIVE_MODEL);
      // اگر حساب اعتبار نداشته باشد، باز هم باید وضعیت دقیق و غیرِ جعلی گزارش شود.
      expect(['connected', 'insufficient-credits', 'rate-limited', 'model-unavailable']).toContain(result.status);
      expect(result.message).not.toContain(LIVE_KEY);
      expect(result.latencyMs).toBeGreaterThan(0);
    },
    45_000,
  );
});
