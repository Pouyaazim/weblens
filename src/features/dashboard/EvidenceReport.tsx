import { Card } from '@/components/ui/Card';
import type { EvidenceReport as Report, Observation } from '@/engines/v2/report';
import { formatDateFa } from '@/utils/format';
import { SEVERITY_LABELS_FA } from '@/constants/severities';
import { ScoreProfiles } from './ScoreProfiles';
import type { ReadinessWeights } from '@/engines/v2/scoring';

const labels: Record<Observation['status'], string> = {
  pass: 'موفق', warning: 'نیازمند بررسی', fail: 'ناموفق',
  'not-applicable': 'خارج از دامنه', unavailable: 'داده در دسترس نیست',
};

const categories: Record<Observation['category'], string> = {
  technical: 'آمادگی فنی', crawlability: 'خزش', indexability: 'ایندکس',
  content: 'کیفیت محتوا', geo: 'آمادگی GEO',
  search: 'عملکرد واقعی جست‌وجو', citations: 'استناد واقعی AI',
};

export function EvidenceReport({ report, weights, onSaveWeights }: { report: Report; weights?: ReadinessWeights;
  onSaveWeights?: (profile: ReadinessWeights) => Promise<void> }) {
  return (
    <Card>
      <h3 className="font-bold">گزارش شواهد V2 آزمایشی</h3>
      <p className="mb-3 text-xs">نسخه معیار {report.criteriaVersion} · اعتبارسنجی با صفحات واقعی تکمیل نشده است.</p>
      <ScoreProfiles report={report} initial={weights} onSave={onSaveWeights} />
      {Object.entries(categories).map(([category, label]) => {
        const observations = report.observations.filter((item) => item.category === category);
        return (
          <section key={category} className="mb-3 border-t border-slate-300 pt-2 dark:border-slate-600">
            <h4 className="text-sm font-semibold">{label}</h4>
            {observations.length === 0 && <p className="text-xs">اندازه‌گیری این دسته هنوز پیاده‌سازی نشده است.</p>}
            {observations.map((item) => (
              <details key={item.id} className="py-1 text-xs">
                <summary className="cursor-pointer">{item.name} · {labels[item.status]}</summary>
                <div className="space-y-1 break-words pt-1">
                  <p>{item.evidence}</p>
                  {item.observed !== null && <p>مقدار مشاهده‌شده · {item.observed}</p>}
                  <p>روش · {item.method}</p>
                  <p>شرط · {item.expected}</p>
                  {item.location && <p>محل · <code dir="ltr">{item.location}</code></p>}
                  {item.fix && <p>پیشنهاد · {item.fix}</p>}
                  {item.measuredAt && (
                    <p>
                      {item.dataSource === 'browser-timing' ? 'دادهٔ ناوبری مرورگر'
                        : item.dataSource === 'local-http' ? 'پاسخ HTTP کاوشگر محلی'
                        : item.dataSource === 'search-provider' ? 'پاسخ API ارائه‌دهنده جست‌وجو'
                        : item.dataSource === 'ai-model' ? 'تحلیل مدل با نقل‌قول قابل تطبیق'
                        : item.dataSource === 'unavailable' ? 'داده در دسترس نیست'
                        : item.dataSource === 'user-supplied' ? 'متن ارائه‌شده توسط کاربر، بدون تأیید از سرور'
                          : 'مشاهده مستقیم DOM'}
                      {' · '}{formatDateFa(item.measuredAt)}{' · '}{SEVERITY_LABELS_FA[item.severity]}
                      {item.dataSource === 'ai-model' && item.confidence ? ` · اطمینان اعلام‌شده مدل: ${item.confidence}`
                        : item.confidence === 'high' ? ' · اطمینان زیاد به مشاهده' : ''}
                    </p>
                  )}
                  <p><a className="underline" href={item.source} target="_blank" rel="noreferrer">مرجع معیار</a></p>
                </div>
              </details>
            ))}
          </section>
        );
      })}
    </Card>
  );
}
