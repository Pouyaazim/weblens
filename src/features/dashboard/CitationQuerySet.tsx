import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { compareCitationExperiments, runCitationQuerySet, type CitationExperiment } from '@/services/visibility/citations';
import { ensureServiceAccess } from '@/services/permissions';

export function CitationQuerySet({ brand, experiment, history, page, onSave }: {
  brand: () => string; experiment?: CitationExperiment; history: CitationExperiment[]; page: string;
  onSave: (experiment: CitationExperiment) => Promise<void>;
}) {
  const initial = experiment?.querySet ?? history.find((entry) => entry.querySet)?.querySet;
  const queries = useRef<HTMLTextAreaElement>(null);
  const model = useRef<HTMLInputElement>(null);
  const language = useRef<HTMLInputElement>(null);
  const region = useRef<HTMLInputElement>(null);
  const repeats = useRef<HTMLInputElement>(null);
  const key = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const previous = experiment && history.find((entry) => entry.source === experiment.source
    && compareCitationExperiments(entry, experiment, page).length > 0);
  const comparison = previous && experiment ? compareCitationExperiments(previous, experiment, page) : [];

  async function execute() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const access = await ensureServiceAccess('openai');
      if (!access.ok) {
        setError(access.error);
        return;
      }
      const result = await runCitationQuerySet({
        queries: queries.current?.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) ?? [],
        model: model.current?.value.trim() ?? '', language: language.current?.value.trim() ?? '',
        region: region.current?.value.trim().toUpperCase() ?? '', repeats: repeats.current?.valueAsNumber ?? 1,
      }, brand(), key.current?.value.trim() ?? '');
      await onSave(result);
    } catch {
      setError('ورودی یا ذخیره آزمایش معتبر نبود. نام برند، مدل، کلید و شرایط آزمایش را بررسی کنید.');
    } finally {
      if (key.current) key.current.value = '';
      busy.current = false;
      setPending(false);
    }
  }

  return <div className="mt-3 space-y-2 border-t pt-2 text-xs">
    <h4 className="font-bold">اجرای خودکار آزمایشی با OpenAI Web Search</h4>
    <p>حداکثر ۳ پرسش و ۲ تکرار. پرسش‌ها به OpenAI ارسال می‌شوند و استفاده از API ممکن است هزینه داشته باشد. کلید ذخیره نمی‌شود.</p>
    <label>هر پرسش در یک خط
      <textarea ref={queries} dir="auto" maxLength={1503} rows={3} defaultValue={initial?.queries.join('\n')} className="block w-full rounded border p-1" />
    </label>
    <div className="flex flex-wrap gap-2">
      <input ref={model} aria-label="مدل آزمایش" placeholder="شناسه مدل سازگار با جست‌وجو" defaultValue={initial?.model} className="rounded border p-1" />
      <input ref={language} aria-label="زبان آزمایش" placeholder="زبان، مانند fa" defaultValue={initial?.language ?? 'fa'} className="w-24 rounded border p-1" />
      <input ref={region} aria-label="کشور آزمایش" placeholder="کد دوحرفی کشور" defaultValue={initial?.region} className="w-28 rounded border p-1" />
      <label>تکرار <input ref={repeats} type="number" min={1} max={2} defaultValue={initial?.repeats ?? 1} className="w-12 rounded border p-1" /></label>
      <input ref={key} type="password" autoComplete="off" aria-label="کلید OpenAI" className="rounded border p-1" />
      <Button disabled={pending} variant="secondary" onClick={() => void execute()}>{pending ? 'در حال اجرا' : 'اجرای مجموعه پرسش'}</Button>
    </div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {experiment && <p>منشأ آخرین نتیجه · {experiment.source === 'openai-responses-web-search-experiment' ? 'آزمایش خودکار Responses API' : 'مشاهدهٔ دستی کاربر'}</p>}
    {experiment?.failures?.map((failure, index) => <p key={index} className="text-red-600">
      اجرا اندازه‌گیری نشد · {failure.query} · تکرار {failure.repeat}{failure.status ? ` · HTTP ${failure.status}` : ''}
    </p>)}
    {experiment?.runs.map((run, index) => <details key={index}>
      <summary>{run.query} · {run.model} · {run.date}</summary>
      <p className="whitespace-pre-wrap break-words">{run.answer}</p>
      <ul>{run.citations.map((citation, citationIndex) => <li key={citationIndex} className="break-all">
        <a href={citation} target="_blank" rel="noreferrer" className="underline">{citation}</a>
      </li>)}</ul>
    </details>)}
    <p>{history.length} آزمایش قبلی در این گزارش نگه‌داری می‌شود.</p>
    {comparison.map((delta, index) => <p key={index}>
      {delta.query} · {delta.platform}/{delta.model} · {delta.language}/{delta.region} ·
      تغییر سهم استناد {(delta.citationDelta * 100).toFixed(1)} واحد درصد · تغییر سهم ذکر برند {(delta.mentionDelta * 100).toFixed(1)} واحد درصد
      {' · '}{delta.previousRuns} و {delta.currentRuns} اجرا
    </p>)}
  </div>;
}
