import type { AnalysisResult, Issue, Severity } from '@/types/analysis';

export interface SolutionGroup {
  checkId: string;
  title: string;
  description: string;
  category: Issue['category'];
  severity: Severity;
  priority: number;
  count: number;
  current: string;
  issues: Issue[];
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

export function needsVisionCheck(checkId: string): boolean {
  return checkId === 'seo.images.alt'
    || checkId.startsWith('seo.images.alt.')
    || checkId.startsWith('images.alt');
}

/** مشکلات واقعی موتور را با عنوان خودشان گروه می‌کند و کارت فرضی نمی‌سازد. */
export function groupSolutionIssues(result: AnalysisResult): SolutionGroup[] {
  const open = result.issues.filter((issue) => issue.status === 'fail' || issue.status === 'warning');
  const groups = new Map<string, SolutionGroup>();
  for (const issue of open) {
    const current = groups.get(issue.checkId);
    if (!current) {
      groups.set(issue.checkId, {
        checkId: issue.checkId,
        title: issue.title,
        description: issue.description,
        category: issue.category,
        severity: issue.severity,
        priority: issue.priority,
        count: Math.max(1, issue.evidence.length),
        current: issue.evidence[0] || issue.description,
        issues: [issue],
      });
      continue;
    }
    current.issues.push(issue);
    current.count += Math.max(1, issue.evidence.length);
    if (issue.priority > current.priority) current.priority = issue.priority;
    if (SEVERITY_RANK[issue.severity] > SEVERITY_RANK[current.severity]) current.severity = issue.severity;
    if (!current.current && issue.evidence[0]) current.current = issue.evidence[0];
  }
  return [...groups.values()].sort((a, b) => b.priority - a.priority || SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

function relatedImages(result: AnalysisResult, group: SolutionGroup) {
  if (!needsVisionCheck(group.checkId)) return [];
  const evidence = group.issues.flatMap((issue) => issue.evidence).join('\n');
  return result.page.images
    .filter((image) => {
      if (group.checkId === 'seo.images.alt') return image.alt === null;
      if (group.checkId === 'seo.images.alt.empty') return image.alt === '';
      if (group.checkId === 'seo.images.alt.length') return (image.alt ?? '').length > 125;
      return evidence.includes(image.src) || evidence.includes(image.src.slice(0, 40));
    })
    .slice(0, 6)
    .map((image) => ({
      src: image.src,
      fileName: image.src.split('?')[0]?.split('/').pop() ?? '',
      nearby: image.nearbyText ?? '',
      section: image.sectionHeading ?? '',
      alt: image.alt,
    }));
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function compact(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** متن اصلی همان صفحه را جدا می‌کند تا منو و متن تکراری جای محتوای واقعی را نگیرد. */
export function pageMainText(result: AnalysisResult): string {
  const main = compact(result.page.mainContent?.text ?? '');
  if (main.length >= 80) return main.slice(0, 2400);
  const paragraphs = compact(result.page.paragraphs.map((item) => item.text).filter(Boolean).join(' '));
  if (paragraphs.length >= 80) return paragraphs.slice(0, 2400);
  return compact(result.page.visibleText).slice(0, 2400);
}

export function solutionContext(result: AnalysisResult, group: SolutionGroup) {
  const og = result.page.openGraph ?? {};
  const mainText = pageMainText(result);
  return {
    url: result.url,
    domain: domainOf(result.url),
    title: result.page.title,
    lang: result.page.lang,
    description: result.page.metaDescription,
    canonical: result.page.canonical,
    robots: result.page.robotsMeta,
    ogTitle: og['og:title'] ?? '',
    ogDescription: og['og:description'] ?? '',
    siteName: og['og:site_name'] ?? '',
    h1: result.page.headings.filter((heading) => heading.level === 1).map((heading) => heading.text).filter(Boolean).slice(0, 4),
    headings: result.page.headings.slice(0, 24),
    mainText,
    textSample: mainText,
    paragraphs: result.page.paragraphs.map((item) => compact(item.text)).filter(Boolean).slice(0, 8),
    wordCount: result.page.wordCount,
    links: result.page.links.filter((link) => link.isInternal).slice(0, 12).map((link) => ({ href: link.href, text: link.text })),
    schemaTypes: [...new Set(result.page.jsonLd.flatMap((block) => block.types))].slice(0, 12),
    author: result.page.author,
    issue: {
      title: group.title,
      description: group.description,
      current: group.current,
      evidence: group.issues.flatMap((issue) => issue.evidence).slice(0, 8),
      recommendation: group.issues[0]?.recommendation ?? '',
    },
    images: relatedImages(result, group),
  };
}
