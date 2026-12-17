import { useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { evaluatePageSemantics, type SemanticReport } from '@/services/ai/evidence-analysis';
import type { AnalysisResult } from '@/types/analysis';
import type { AiSettings } from '@/types/ai';
import { ensureServiceAccess } from '@/services/permissions';

const names = {
  topic: 'موضوع اصلی', intent: 'هدف احتمالی مخاطب', 'semantic-coverage': 'پوشش معنایی',
  entities: 'موجودیت‌ها', 'content-gaps': 'شکاف‌های محتوا', 'answer-extractability': 'قابلیت استخراج پاسخ',
  'evidence-quality': 'کیفیت شواهد', 'source-attribution': 'انتساب به منابع',
  'information-consistency': 'سازگاری اطلاعات', 'retrieval-readiness': 'آمادگی بازیابی',
  'question-coverage': 'پوشش پرسش‌ها', 'context-completeness': 'کامل بودن زمینه',
  'content-structure': 'ساختار محتوا',
};

export function SemanticPanel({ result, settings, limit, onResult }: {
  result: AnalysisResult;
  settings: AiSettings;
  limit: number;
  onResult: (report: SemanticReport) => Promise<void>;
}) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const report = result.semanticReport;

  async function evaluate() {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      const access = await ensureServiceAccess('openrouter');
      if (!access.ok) {
        setError(access.error);
        return;
      }
      await onResult(await evaluatePageSemantics(result.page, settings, limit));
    } catch {
      setError('تحلیل معنایی ذخیره نشد. اتصال OpenRouter و وجود متن اصلی را بررسی کنید.');
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <h3 className="font-bold">تحلیل معنایی مستند محتوا و آمادگی GEO</h3>
      <p className="my-2 text-xs">این تحلیل از معیارهای داخلی WebLens استفاده می‌کند. با زدن دکمه، بخشی از متن صفحه به مدل انتخاب‌شده در OpenRouter ارسال می‌شود.</p>
      <Button variant="secondary" onClick={() => void evaluate()} disabled={pending || !settings.enabled || !settings.apiKey || !result.page.mainContent?.text}>
        {pending ? 'در حال تحلیل' : 'تحلیل با مدل'}
      </Button>
      {(!settings.enabled || !settings.apiKey) && <p className="mt-1 text-xs">برای اجرا، مدل و کلید OpenRouter را در تنظیمات ثبت کنید.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      {report && <div className="mt-3 space-y-2 text-sm">
        <p>{report.model} · {report.rubricVersion} · {report.evaluatedCharacters} نویسه{report.partialSnapshot ? ' از نمونهٔ محدود' : ''}</p>
        {report.findings.map((finding) => <details key={finding.criterion}>
          <summary className="cursor-pointer">{names[finding.criterion]} · {finding.state === 'supported' ? 'شاهد یافت شد' : 'نیازمند بازبینی'}</summary>
          <p>{finding.explanation}</p>
          <blockquote className="my-1 border-s-2 ps-2">{finding.quote}</blockquote>
          <p className="text-xs">{report.root} · موقعیت {finding.offset} · اطمینان اعلام‌شده توسط مدل: {finding.confidence}</p>
          <p>{finding.recommendation}</p>
        </details>)}
        {report.unavailable.length > 0 && <p className="text-xs">بدون شاهد تأییدشده · {report.unavailable.map((id) => names[id]).join('، ')}</p>}
      </div>}
    </Card>
  );
}
