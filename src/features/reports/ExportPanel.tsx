import { useState } from 'react';
import type { AnalysisResult } from '@/types/analysis';
import { downloadExport } from '@/services/reporting/export';
import {
  EXPORT_FORMATS,
  EXPORT_SECTIONS,
  type ExportFormat,
  type ExportSectionId,
} from '@/services/reporting/sections';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Props {
  result: AnalysisResult;
  compact?: boolean;
}

const FORMAT_HINT: Record<ExportFormat, string> = {
  pdf: 'فایل PDF چندصفحه‌ای آمادهٔ ارسال و چاپ؛ مستقیم دانلود می‌شود.',
  html: 'صفحهٔ وب زیبا و قابل اشتراک که در هر مرورگری باز می‌شود.',
  md: 'متن ساده برای Notion، گیت‌هاب یا مستندات تیم.',
  json: 'دادهٔ خام برای برنامه‌نویس‌ها و ابزارهای دیگر.',
};

const ORDERED_FORMATS = ['pdf', 'html', 'md', 'json']
  .map((id) => EXPORT_FORMATS.find((item) => item.id === id))
  .filter((item): item is (typeof EXPORT_FORMATS)[number] => Boolean(item));

export function ExportPanel({ result, compact = false }: Props) {
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [section, setSection] = useState<ExportSectionId>('all');
  const [busy, setBusy] = useState(false);

  async function handleExport() {
    if (busy) return;
    setBusy(true);
    try {
      await downloadExport(result, format, section);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={compact ? 'p-3' : undefined}>
      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-extrabold text-ink">خروجی گزارش</h3>
          {!compact && <p className="mt-1 text-xs leading-6 text-muted">قالب و بخش را انتخاب کن؛ گزارش با همان طراحی وب‌لنز ساخته می‌شود.</p>}
        </div>

        <fieldset>
          <legend className="mb-2 text-xs font-bold text-muted">قالب</legend>
          <div className="lens-choice-grid" role="radiogroup" aria-label="قالب خروجی">
            {ORDERED_FORMATS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={format === item.id}
                className="lens-choice"
                onClick={() => setFormat(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">{FORMAT_HINT[format]}</p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-xs font-bold text-muted">بخش</legend>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="بخش گزارش">
            {EXPORT_SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={section === item.id}
                className="lens-chip-choice"
                onClick={() => setSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>

        <Button className="w-full" disabled={busy} onClick={() => void handleExport()}>
          {busy ? 'در حال ساخت PDF...' : format === 'pdf' ? 'دریافت PDF' : 'دانلود فایل'}
        </Button>
      </div>
    </Card>
  );
}
