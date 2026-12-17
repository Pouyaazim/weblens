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

export function ExportPanel({ result, compact = false }: Props) {
  const [format, setFormat] = useState<ExportFormat>('md');
  const [section, setSection] = useState<ExportSectionId>('all');

  return (
    <Card className={compact ? 'p-3' : undefined}>
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-[var(--lens-ink)]">خروجی گزارش</h3>
          {!compact && (
            <p className="mt-1 text-xs text-[var(--lens-muted)]">
              قالب و بخش را انتخاب کنید؛ همان برش دانلود می‌شود. برای PDF دیالوگ چاپ مرورگر باز می‌شود — Save as PDF را بزنید.
            </p>
          )}
        </div>

        <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
          <label className="block text-xs text-[var(--lens-muted)]">
            قالب خروجی
            <select
              className="mt-1 w-full rounded-xl border border-[var(--lens-line)] bg-transparent px-3 py-2 text-sm text-[var(--lens-ink)]"
              value={format}
              onChange={(event) => setFormat(event.target.value as ExportFormat)}
            >
              {EXPORT_FORMATS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-[var(--lens-muted)]">
            بخش گزارش
            <select
              className="mt-1 w-full rounded-xl border border-[var(--lens-line)] bg-transparent px-3 py-2 text-sm text-[var(--lens-ink)]"
              value={section}
              onChange={(event) => setSection(event.target.value as ExportSectionId)}
            >
              {EXPORT_SECTIONS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
        </div>

        <Button
          variant="secondary"
          className="w-full sm:w-auto"
          onClick={() => downloadExport(result, format, section)}
        >
          {format === 'pdf' ? 'باز کردن چاپ / PDF' : 'دانلود خروجی'}
        </Button>
      </div>
    </Card>
  );
}
