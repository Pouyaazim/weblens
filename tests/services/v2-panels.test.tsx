import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VisibilityPanel } from '@/features/dashboard/VisibilityPanel';
import { PerformancePanel } from '@/features/technical-seo/PerformancePanel';
import { analyzePage } from '@/services/analysis-service';
import { makePage } from '../helpers';

describe('V2 report panels', () => {
  it('shows missing provider data and keeps controlled experiments separate', () => {
    const result = analyzePage(makePage());
    const html = renderToStaticMarkup(<VisibilityPanel report={result} onUpdate={async () => {}} />);
    expect(html).toContain('هنوز دادهٔ واقعی دریافت نشده است');
    expect(html).toContain('آزمایش کنترل‌شدهٔ استناد AI');
    expect(html).toContain('type="password"');
  });

  it('renders lab and field states independently', () => {
    const page = 'https://example.com/';
    const html = renderToStaticMarkup(<PerformancePanel url={page} onResult={async () => {}}
      reports={[{ requestedUrl: page, labUrl: page, fieldUrl: null, lighthouseVersion: '13',
        strategy: 'mobile', receivedAt: '2026-12-16T12:00:00Z', samples: [{ name: 'LCP', unit: 'ms', value: 1500, method: 'lab' }] }]} />);
    expect(html).toContain('LCP 1500 ms');
    expect(html).toContain('دادهٔ معتبر برای این بخش دریافت نشد');
  });
});
