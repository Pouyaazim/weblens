import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { scoreEvidence, type ReadinessWeights } from '@/engines/v2/scoring';
import type { EvidenceReport } from '@/engines/v2/report';

const schema = z.record(z.string(), z.object({ value: z.number().positive().max(1000), basis: z.string().trim().min(1).max(500) }));
const categories = [
  ['technical', 'سئوی فنی'],
  ['crawlability', 'قابلیت خزش'],
  ['indexability', 'قابلیت ایندکس'],
  ['content', 'کیفیت محتوا'],
  ['geo', 'آمادگی GEO'],
] as const;

export function ScoreProfiles({ report, initial, onSave }: { report: EvidenceReport; initial?: ReadinessWeights;
  onSave?: (profile: ReadinessWeights) => Promise<void> }) {
  const [raw, setRaw] = useState(initial ? JSON.stringify(initial, null, 2) : '');
  const [error, setError] = useState(false);
  const [profile, setProfile] = useState<ReadinessWeights | null>(initial ?? null);

  async function apply() {
    try {
      const configured = schema.parse(JSON.parse(raw));
      const ids = new Set(report.observations.filter(({ category }) => category !== 'search' && category !== 'citations').map(({ id }) => id));
      if (Object.keys(configured).some((id) => !ids.has(id))) throw new Error('Unknown readiness criterion');
      scoreEvidence(report.observations, new Map(Object.entries(configured)));
      await onSave?.(configured);
      setProfile(configured);
      setError(false);
    } catch {
      setProfile(null);
      setError(true);
    }
  }

  return <details className="my-2 text-xs">
    <summary className="cursor-pointer">محاسبهٔ نمره با وزن‌های انتخابی</summary>
    <p className="my-1">برای محاسبه، وزن‌ها و مبنای سفارشی خود را ثبت کنید. وزن پیش‌فرض اعتبارسنجی‌شده وجود ندارد.</p>
    <textarea aria-label="پروفایل وزن معیارها" className="w-full rounded border p-1" dir="ltr" rows={3}
      maxLength={20000} value={raw} onChange={(e) => { setRaw(e.target.value); setProfile(null); }}
      placeholder={'{"technical.title":{"value":1,"basis":"مبنای وزن در ارزیابی شما"}}'} />
    <Button variant="secondary" onClick={() => void apply()}>محاسبه و ثبت پروفایل</Button>
    {error && <p role="alert" className="text-red-600">شناسه، وزن یا مبنا معتبر نیست، معیار هم‌پوشان است یا ثبت انجام نشد.</p>}
    {profile && categories.map(([category, name]) => {
      const weights = new Map(Object.entries(profile));
      const { score, earned, total, missing, breakdown, weightedCoverage, confidence, excluded } = scoreEvidence(
        report.observations.filter((item) => item.category === category), weights,
      );
      return <details key={category} className="mt-2">
        <summary>{name} · {score === null ? 'پوشش یا وزن کافی نیست' : `${score.toFixed(1)} از ۱۰۰`}</summary>
        <p>امتیاز وزنی {earned} ÷ وزن قابل محاسبه {total} × ۱۰۰</p>
        <p>پوشش وزنی · {weightedCoverage === null ? '—' : `${(weightedCoverage * 100).toFixed(1)}٪`} · خارج از دامنه {excluded}</p>
        <p>تعداد مشاهدات به تفکیک اطمینان · زیاد {confidence.high} · متوسط {confidence.medium} · کم {confidence.low} · نامشخص {confidence.unreported}</p>
        {missing.length > 0 && <p>داده ناموجود · {missing.join('، ')}</p>}
        {breakdown.map((item) => <p key={item.id}>{item.id} · {item.earned} از {item.weight} · {profile[item.id]?.basis}</p>)}
      </details>;
    })}
  </details>;
}
