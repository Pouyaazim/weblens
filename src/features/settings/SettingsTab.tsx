import { useMemo, useState } from 'react';
import { useSettingsStore } from '@/stores/settings';
import { runConnectionTest } from '@/services/ai/openrouter';
import { fetchModels, isModelAvailable, isValidModelId, supportsJsonMode } from '@/services/ai/models';
import { clearAllLocalData } from '@/services/storage/settings';
import { clearReports } from '@/services/storage/reports';
import type { AiModelInfo, ConnectionStatus, ConnectionTestResult } from '@/types/ai';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/States';
import { ensureServiceAccess } from '@/services/permissions';
import { toUserError } from '@/utils/user-errors';

const STATUS_LABEL: Record<ConnectionStatus, { text: string; tone: string }> = {
  connected: { text: 'Connected — متصل', tone: 'text-green-700 dark:text-green-400' },
  'missing-key': { text: 'Missing API Key — کلید تنظیم نشده', tone: 'text-amber-700 dark:text-amber-400' },
  'invalid-key': { text: 'Invalid API Key — کلید نامعتبر', tone: 'text-red-600 dark:text-red-400' },
  'model-unavailable': { text: 'Model Unavailable — مدل در دسترس نیست', tone: 'text-red-600 dark:text-red-400' },
  'rate-limited': { text: 'Rate Limited — محدودیت نرخ', tone: 'text-amber-700 dark:text-amber-400' },
  'insufficient-credits': { text: 'Insufficient Credits — اعتبار کافی نیست', tone: 'text-amber-700 dark:text-amber-400' },
  'provider-error': { text: 'Provider Error — خطای ارائه‌دهنده', tone: 'text-red-600 dark:text-red-400' },
  'network-error': { text: 'Network Error — خطای شبکه', tone: 'text-red-600 dark:text-red-400' },
  timeout: { text: 'Timeout — پایان زمان انتظار', tone: 'text-red-600 dark:text-red-400' },
  'invalid-response': { text: 'Invalid Response — پاسخ نامعتبر', tone: 'text-red-600 dark:text-red-400' },
};

/** نمایش امن کلید: فقط پیشوند و چهار نویسهٔ آخر. */
function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••';
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

export function SettingsTab() {
  const { settings, update, updateAi } = useSettingsStore();
  const [keyDraft, setKeyDraft] = useState('');
  const [keySaved, setKeySaved] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const hasKey = Boolean(settings.ai.apiKey);
  const availability = useMemo(() => isModelAvailable(models, settings.ai.model), [models, settings.ai.model]);
  const selectedModelInfo = useMemo(() => models.find((m) => m.id === settings.ai.model), [models, settings.ai.model]);

  async function handleSaveKey() {
    const value = keyDraft.trim();
    if (!value) return;
    await updateAi({ apiKey: value, enabled: true });
    setKeyDraft('');
    setKeySaved(true);
    setTestResult(null);
  }

  async function handleRemoveKey() {
    await updateAi({ apiKey: '', enabled: false });
    setKeyDraft('');
    setKeySaved(false);
    setTestResult(null);
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setTestResult({
          status: 'network-error',
          ok: false,
          message: access.error,
          requestedModel: settings.ai.model,
          resolvedModel: null,
          latencyMs: 0,
          httpStatus: null,
          retryAfterMs: null,
          testedAt: new Date().toISOString(),
        });
        return;
      }
      const res = await runConnectionTest(settings.ai.apiKey, settings.ai.model);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  }

  async function handleLoadModels() {
    setLoadingModels(true);
    setModelError(null);
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setModelError(access.error);
        return;
      }
      const list = await fetchModels(settings.ai.apiKey || undefined);
      setModels(list);
    } catch (e) {
      setModelError(toUserError(e instanceof Error ? e.message : 'دریافت مدل‌ها ناموفق بود. می‌توانید شناسه مدل را دستی وارد کنید.'));
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleClearData() {
    await clearAllLocalData();
    await clearReports();
    setConfirmClear(false);
    setCleared(true);
  }

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="mb-3 font-bold">ظاهر</h3>
        <label className="block text-sm">
          تم رابط
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"
            value={settings.theme}
            onChange={(e) => void update({ theme: e.target.value as 'light' | 'dark' | 'system' })}
          >
            <option value="system">سیستم</option>
            <option value="light">روشن</option>
            <option value="dark">تیره</option>
          </select>
        </label>
        <label className="mt-3 block text-sm">
          ذخیره خودکار گزارش‌ها
          <input
            type="checkbox"
            className="mr-2"
            checked={settings.autoSaveReports}
            onChange={(e) => void update({ autoSaveReports: e.target.checked })}
          />
        </label>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold">هوش مصنوعی (OpenRouter) — اختیاری</h3>
        <p className="mb-3 text-xs leading-6 text-slate-500 dark:text-slate-400">
          کلید API در <code className="mono ltr">chrome.storage.local</code> همین مرورگر ذخیره می‌شود و فقط برای درخواست
          شما به <code className="mono ltr">openrouter.ai</code> استفاده می‌شود. این ذخیره‌سازی رمزنگاری‌شده نیست و
          کلید در هیچ گزارش، تحلیل صفحه یا ارسال دیگری قرار نمی‌گیرد.
        </p>

        <label className="block text-sm">
          فعال‌سازی AI
          <input
            type="checkbox"
            className="mr-2"
            checked={settings.ai.enabled}
            onChange={(e) => void updateAi({ enabled: e.target.checked })}
          />
        </label>

        <div className="mt-3 text-sm">
          <span>کلید API</span>
          {hasKey && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="mono ltr rounded bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800" dir="ltr">
                {maskKey(settings.ai.apiKey)}
              </span>
              <span className="text-xs text-green-700 dark:text-green-400">کلید ذخیره شده است</span>
              <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => void handleRemoveKey()}>
                حذف کلید
              </Button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="password"
              className="mono ltr min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent p-2 text-left dark:border-slate-600"
              value={keyDraft}
              onChange={(e) => {
                setKeyDraft(e.target.value);
                setKeySaved(false);
              }}
              placeholder={hasKey ? 'کلید جدید برای جایگزینی…' : 'sk-or-v1-...'}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
            />
            <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={!keyDraft.trim()} onClick={() => void handleSaveKey()}>
              ذخیره کلید
            </Button>
          </div>
          <span className="mt-1 block text-xs text-slate-500">
            فقط کلید OpenRouter (شروع با sk-or-). فاصله، کوتیشن و کاراکترهای نامرئی هنگام ذخیره حذف می‌شوند.
          </span>
          {keySaved && <span className="mt-1 block text-xs text-green-700 dark:text-green-400">کلید ذخیره شد.</span>}
        </div>

        <label className="mt-3 block text-sm">
          مدل اصلی
          <input
            className="mono ltr mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 text-left dark:border-slate-600"
            value={settings.ai.model}
            onChange={(e) => void updateAi({ model: e.target.value })}
            dir="ltr"
          />
          {!isValidModelId(settings.ai.model) && <span className="text-xs text-red-600">شناسه مدل معتبر نیست.</span>}
          {availability === false && (
            <span className="block text-xs text-amber-700 dark:text-amber-400">
              این شناسه در فهرست فعلی OpenRouter نیست؛ ممکن است حذف یا غیرفعال شده باشد. «آزمایش اتصال» وضعیت واقعی را نشان می‌دهد.
            </span>
          )}
          {selectedModelInfo && (
            <span className="mt-1 block text-xs text-slate-500">
              {selectedModelInfo.isFree ? 'مدل رایگان' : 'مدل پرداختی'} ·{' '}
              {selectedModelInfo.contextLength ? `Context: ${selectedModelInfo.contextLength.toLocaleString('en-US')} توکن` : 'Context نامشخص'} ·{' '}
              JSON Mode: {supportsJsonMode(selectedModelInfo) === false ? 'بدون پشتیبانی (تشخیص خودکار انجام می‌شود)' : 'پشتیبانی/نامشخص'}
            </span>
          )}
        </label>

        <label className="mt-3 block text-sm">
          مدل جایگزین (اختیاری)
          <input
            className="mono ltr mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 text-left dark:border-slate-600"
            value={settings.ai.fallbackModel}
            onChange={(e) => void updateAi({ fallbackModel: e.target.value })}
            placeholder="مثلاً google/gemini-2.0-flash-exp:free"
            dir="ltr"
          />
          <span className="mt-1 block text-xs text-slate-500">
            فقط وقتی استفاده می‌شود که مدل اصلی در دسترس نباشد یا Rate Limit بخورد. انتخاب مدل اصلی هرگز خودکار تغییر نمی‌کند.
          </span>
        </label>

        <label className="mt-3 block text-sm">
          زبان پاسخ AI
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"
            value={settings.ai.language}
            onChange={(e) => void updateAi({ language: e.target.value as 'fa' | 'en' })}
          >
            <option value="fa">فارسی</option>
            <option value="en">English</option>
          </select>
        </label>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void handleTest()} disabled={testing || !hasKey}>
            {testing ? 'در حال آزمایش...' : 'آزمایش اتصال'}
          </Button>
          <Button variant="secondary" onClick={() => void handleLoadModels()} disabled={loadingModels}>
            {loadingModels ? 'در حال دریافت...' : 'دریافت فهرست مدل‌ها'}
          </Button>
        </div>

        {testResult && (
          <div className="mt-2 rounded-lg bg-paper/70 p-2.5 text-xs dark:bg-slate-800/40" role="status">
            <div className={`font-bold ${STATUS_LABEL[testResult.status].tone}`}>{STATUS_LABEL[testResult.status].text}</div>
            <p className="mt-1 leading-6">{testResult.message}</p>
            <p className="mono ltr mt-1 text-[11px] text-slate-500" dir="ltr">
              model: {testResult.requestedModel}
              {testResult.resolvedModel && testResult.resolvedModel !== testResult.requestedModel ? ` → ${testResult.resolvedModel}` : ''}
              {' · '}latency: {testResult.latencyMs}ms
              {testResult.httpStatus ? ` · HTTP ${testResult.httpStatus}` : ''}
              {testResult.retryAfterMs ? ` · retry-after ${Math.round(testResult.retryAfterMs / 1000)}s` : ''}
            </p>
          </div>
        )}
        {modelError && <p className="mt-2 text-sm text-red-600">{modelError}</p>}

        {models.length > 0 && (
          <div className="mt-3">
            <h4 className="mb-1 text-xs font-bold">مدل‌های موجود ({models.length}) — رایگان‌ها اول:</h4>
            <div className="max-h-56 overflow-auto">
              <ul className="space-y-0.5">
                {models.slice(0, 300).map((m) => (
                  <li key={m.id}>
                    <button
                      className={`mono ltr flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-700 ${
                        settings.ai.model === m.id ? 'bg-slate-100 dark:bg-slate-700' : ''
                      }`}
                      onClick={() => void updateAi({ model: m.id })}
                      title={m.name}
                    >
                      <span className="truncate">{m.id}</span>
                      <span className="shrink-0 text-[10px] text-slate-500">
                        {m.isFree ? 'رایگان' : 'پرداختی'}
                        {m.contextLength ? ` · ${Math.round(m.contextLength / 1000)}k` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="mb-3 font-bold">حریم خصوصی و داده‌ها</h3>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          WebLens هیچ داده‌ای را به سرور خودش ارسال نمی‌کند. فقط وقتی خودتان درخواست AI می‌دهید، بخشی از یافته‌های تحلیل
          به OpenRouter فرستاده می‌شود. گزارش‌ها و تنظیمات روی دستگاه شما باقی می‌مانند.
        </p>
        {cleared && <Notice>همه داده‌های محلی حذف شدند.</Notice>}
        {!confirmClear ? (
          <Button variant="danger" onClick={() => { setCleared(false); setConfirmClear(true); }}>حذف کامل داده‌های محلی</Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => void handleClearData()}>تأیید حذف</Button>
            <Button variant="secondary" onClick={() => setConfirmClear(false)}>انصراف</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
