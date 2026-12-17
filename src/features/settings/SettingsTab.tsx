import { useState } from 'react';
import { useSettingsStore } from '@/stores/settings';
import { clearAllLocalData } from '@/services/storage/settings';
import { clearReports } from '@/services/storage/reports';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/States';

export function SettingsTab() {
  const { settings, update } = useSettingsStore();
  const [cleared, setCleared] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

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
        <h3 className="mb-3 font-bold">حریم خصوصی و داده‌ها</h3>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          WebLens هیچ داده‌ای را به سرور خودش ارسال نمی‌کند. تحلیل روی دستگاه شما انجام می‌شود و گزارش‌ها محلی می‌مانند.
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
