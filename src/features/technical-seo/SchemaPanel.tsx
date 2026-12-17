import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { AnalysisResult } from '@/types/analysis';
import { validatePageVocabulary, type VocabularyReport } from '@/services/extraction/schema-vocabulary';
import { ensureServiceAccess } from '@/services/permissions';

export function SchemaPanel({ result, onSave }: { result: AnalysisResult; onSave: (report: VocabularyReport) => Promise<void> }) {
  const active = useRef(false);
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed'>('idle');
  const report = result.schemaVocabulary;
  async function run() {
    if (active.current) return;
    active.current = true;
    setStatus('pending');
    try {
      const access = await ensureServiceAccess('schemaVocabulary');
      if (!access.ok) {
        setStatus('failed');
        return;
      }
      await onSave(await validatePageVocabulary(result.page));
      setStatus('idle');
    } catch {
      setStatus('failed');
    } finally {
      active.current = false;
    }
  }
  return <Card>
    <h3 className="font-bold">واژگان Schema.org در JSON-LD</h3>
    <p className="my-2 text-xs">نسخهٔ رسمی واژگان برای بررسی نام نوع و ویژگی دریافت می‌شود. متن یا URL صفحه ارسال نمی‌شود.</p>
    <Button variant="secondary" disabled={status === 'pending' || result.page.jsonLd.length === 0} onClick={() => void run()}>
      {status === 'pending' ? 'در حال بررسی' : 'بررسی واژگان'}
    </Button>
    {status === 'failed' && <p role="alert" className="text-red-600">واژگان دریافت نشد یا گزارش ذخیره نشد.</p>}
    {report && <div className="my-2 space-y-1 text-xs">
      <p>Schema.org {report.version} · {report.checkedTerms} واژه بررسی شد · {report.skippedBranches} بخش یا واژه خارج از پوشش</p>
      {report.findings.map((finding, index) => <p key={index} className="break-all">
        {finding.kind} · {finding.term} · بلوک {finding.block} · <bdi>{finding.path}</bdi>
        <br />{finding.explanation}{finding.evidence && <> · <bdi>{finding.evidence}</bdi></>}
      </p>)}
    </div>}
    <p className="mt-2 text-xs">واجد شرایط بودن برای Rich Result در این بررسی اندازه‌گیری نمی‌شود.
      {' '}<a className="underline" href="https://search.google.com/test/rich-results" target="_blank" rel="noreferrer">آزمون رسمی Google</a>
    </p>
  </Card>;
}
