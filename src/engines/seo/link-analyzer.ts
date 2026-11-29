/**
 * Link Analyzer — تحلیل لینک‌های داخلی/خارجی، Anchor Text و Rel.
 * وضعیت HTTP لینک‌ها از داخل Side Panel قابل بررسی نیست؛ بنابراین هرگز Broken Link اعلام نمی‌شود.
 */
import type { PageData } from '@/types/page';
import type { CheckResult } from '@/types/analysis';
import type { LinkInsight } from '@/types/insights';
import { makeCheck } from '../shared/check';

const GENERIC_ANCHORS = [
  'اینجا', 'کلیک کنید', 'بیشتر', 'ادامه مطلب', 'ادامه', 'این صفحه', 'لینک', 'مشاهده', 'جزئیات',
  'here', 'click here', 'read more', 'more', 'learn more', 'website', 'link', 'this page', 'view',
];
const TRACKING_PARAMS = ['utm_', 'fbclid', 'gclid', 'yclid', 'msclkid', 'mc_cid', 'mc_eid'];

function isGenericAnchor(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.length <= 3) return true;
  return GENERIC_ANCHORS.some((g) => normalized === g || normalized === `${g}…` || normalized === `${g}...`);
}

function relTokens(rel: string): string[] {
  return rel.toLowerCase().split(/\s+/).filter(Boolean);
}

export function analyzeLinks(page: PageData): { insight: LinkInsight; checks: CheckResult[] } {
  const internal = page.links.filter((l) => l.isInternal);
  const external = page.links.filter((l) => !l.isInternal);
  const emptyAnchor = page.links.filter((l) => !l.text.trim()).length;
  const genericMap = new Map<string, number>();
  for (const link of page.links) {
    if (isGenericAnchor(link.text)) {
      const key = link.text.trim();
      genericMap.set(key, (genericMap.get(key) ?? 0) + 1);
    }
  }
  const hrefMap = new Map<string, number>();
  for (const link of page.links) hrefMap.set(link.href, (hrefMap.get(link.href) ?? 0) + 1);
  const duplicateTargets = [...hrefMap.entries()]
    .filter(([, count]) => count > 1)
    .map(([href, count]) => ({ href, count }))
    .sort((a, b) => b.count - a.count);

  const relCounts = { nofollow: 0, sponsored: 0, ugc: 0, noopener: 0, noreferrer: 0 };
  let targetBlankWithoutRel = 0;
  let trackingParams = 0;
  let javascriptLinks = 0;
  const suspiciousUrls: string[] = [];
  let nofollowInternal = 0;

  for (const link of page.links) {
    const tokens = relTokens(link.rel);
    if (tokens.includes('nofollow')) relCounts.nofollow += 1;
    if (tokens.includes('sponsored')) relCounts.sponsored += 1;
    if (tokens.includes('ugc')) relCounts.ugc += 1;
    if (tokens.includes('noopener')) relCounts.noopener += 1;
    if (tokens.includes('noreferrer')) relCounts.noreferrer += 1;
    if (link.target === '_blank' && !tokens.includes('noopener') && !tokens.includes('noreferrer')) {
      targetBlankWithoutRel += 1;
    }
    if (TRACKING_PARAMS.some((p) => link.href.toLowerCase().includes(p))) trackingParams += 1;
    if (/^javascript:/i.test(link.href)) javascriptLinks += 1;
    if (/\s|%20|%00|[<>"]/.test(link.href) || link.href.length > 200) suspiciousUrls.push(link.href.slice(0, 160));
    if (link.isInternal && tokens.includes('nofollow')) nofollowInternal += 1;
  }

  const insight: LinkInsight = {
    total: page.links.length,
    internal: internal.length,
    external: external.length,
    emptyAnchor,
    genericAnchors: [...genericMap.entries()]
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count),
    duplicateTargets: duplicateTargets.slice(0, 10),
    relCounts,
    targetBlankWithoutRel,
    trackingParams,
    suspiciousUrls: suspiciousUrls.slice(0, 5),
    javascriptLinks,
    internalOpportunities: page.links
      .filter((l) => l.isInternal && (!l.text.trim() || isGenericAnchor(l.text)))
      .map((l) => l.href)
      .slice(0, 10),
    statusVerification: 'not-checked',
    statusLimitation: 'وضعیت HTTP لینک‌ها از داخل افزونه بررسی نمی‌شود؛ خطای 404 فقط پس از بررسی واقعی لینک گزارش می‌شود.',
  };

  const checks: CheckResult[] = [];

  if (insight.genericAnchors.length > 0) {
    checks.push(makeCheck({
      id: 'links.anchor.generic',
      category: 'technical-seo',
      title: 'متن لینک‌های عمومی و کم‌معنا',
      status: 'warning',
      severity: 'low',
      description: `${insight.genericAnchors.length} نوع متن لینک عمومی («اینجا»، «بیشتر» و…) در صفحه وجود دارد؛ این متن‌ها موضوع مقصد را توصیف نمی‌کنند.`,
      evidence: insight.genericAnchors.slice(0, 6).map((g) => `«${g.text}» × ${g.count}`),
      recommendation: 'متن لینک را توصیفی کنید تا مقصد لینک از متن آن مشخص باشد.',
      findingType: 'opportunity',
      location: 'a[href]',
      weight: 1,
    }));
  }

  if (insight.targetBlankWithoutRel > 0) {
    checks.push(makeCheck({
      id: 'links.target-blank.rel',
      category: 'technical-seo',
      title: 'لینک‌های _blank بدون rel محافظ',
      status: 'warning',
      severity: 'low',
      description: `${insight.targetBlankWithoutRel} لینک با target="_blank" باز می‌شود اما rel="noopener" یا "noreferrer" ندارد؛ این می‌تواند امکان دسترسی صفحهٔ مقصد به window.opener را فراهم کند.`,
      evidence: [`تعداد لینک‌های بدون rel: ${insight.targetBlankWithoutRel}`],
      recommendation: 'برای لینک‌های _blank مقدار rel="noopener noreferrer" را اضافه کنید.',
      findingType: 'verified',
      location: 'a[target="_blank"]',
      docs: ['https://developer.chrome.com/docs/lighthouse/best-practices/external-anchors-use-rel-noopener'],
      weight: 2,
    }));
  }

  if (nofollowInternal > 0) {
    checks.push(makeCheck({
      id: 'links.rel.internal-nofollow',
      category: 'technical-seo',
      title: 'لینک داخلی nofollow',
      status: 'warning',
      severity: 'low',
      description: `${nofollowInternal} لینک داخلی با nofollow علامت خورده است؛ منابع لینک داخلی برای کشف و درک ساختار سایت هدر می‌رود.`,
      evidence: page.links.filter((l) => l.isInternal && relTokens(l.rel).includes('nofollow')).slice(0, 5).map((l) => l.href),
      recommendation: 'nofollow را از لینک‌های داخلی حذف کنید، مگر اینکه دلیل مشخصی وجود داشته باشد.',
      findingType: 'risk',
      location: 'a[rel~="nofollow"]',
      weight: 1,
    }));
  }

  if (insight.trackingParams > 0) {
    checks.push(makeCheck({
      id: 'links.tracking.params',
      category: 'technical-seo',
      title: 'پارامترهای ردیابی در لینک‌های داخلی',
      status: 'warning',
      severity: 'low',
      description: `${insight.trackingParams} لینک دارای پارامترهای ردیابی (utm، gclid و…) است؛ این پارامترها می‌توانند نسخه‌های تکراری URL بسازند.`,
      evidence: page.links.filter((l) => TRACKING_PARAMS.some((p) => l.href.toLowerCase().includes(p))).slice(0, 5).map((l) => l.href),
      recommendation: 'پارامترهای ردیابی را فقط برای کمپین‌های خارجی استفاده کنید و canonical را برای نسخهٔ تمیز تنظیم کنید.',
      findingType: 'risk',
      location: 'a[href*="utm_"]',
      weight: 1,
    }));
  }

  if (internal.length === 0 && page.wordCount > 300) {
    checks.push(makeCheck({
      id: 'links.internal.missing',
      category: 'technical-seo',
      title: 'هیچ لینک داخلی در صفحه نیست',
      status: 'warning',
      severity: 'medium',
      description: 'صفحه محتوای قابل توجهی دارد اما به صفحات دیگر سایت لینک نمی‌دهد؛ لینک‌سازی داخلی به کشف و انتقال اعتبار کمک می‌کند.',
      evidence: [`کلمات: ${page.wordCount}`, 'لینک داخلی: 0'],
      recommendation: 'به صفحات مرتبط و منابع داخلی سایت لینک بدهید.',
      findingType: 'opportunity',
      weight: 2,
    }));
  }

  if (checks.length === 0) {
    checks.push(makeCheck({
      id: 'links.summary',
      category: 'technical-seo',
      title: 'ساختار لینک‌ها سالم است',
      status: 'pass',
      severity: 'info',
      description: 'متن لینک‌ها، ویژگی‌های rel و ساختار لینک‌های داخلی مشکل مشخصی ندارند.',
      evidence: [
        `کل لینک‌ها: ${insight.total}`,
        `داخلی: ${insight.internal} | خارجی: ${insight.external}`,
        `لینک‌های nofollow: ${relCounts.nofollow}`,
      ],
      recommendation: 'اقدامی لازم نیست.',
      weight: 1,
    }));
  }

  return { insight, checks };
}
