const google = 'https://developers.google.com/search/docs/';
const starter = google + 'fundamentals/seo-starter-guide';
const helpful = google + 'fundamentals/creating-helpful-content';
const geo = google + 'appearance/ai-features';

type Basis = 'Officially documented' | 'Recommended practice' | 'Internal heuristic' | 'Not verifiable';
export const siteCriteria: Record<string, readonly [Basis, string, string]> = {
  http: ['Officially documented', google + 'essentials/technical', 'Observe terminal HTTP status and chain errors'],
  redirect: ['Internal heuristic', google + 'crawling-indexing/301-redirects', 'Warn on any followed redirect'],
  robots: ['Officially documented', google + 'crawling-indexing/robots/robots_txt', 'Evaluate the observed robots policy for Googlebot'],
  'index-directive': ['Officially documented', google + 'crawling-indexing/robots-meta-tag', 'Read applicable noindex and none directives'],
  canonical: ['Officially documented', google + 'crawling-indexing/consolidate-duplicate-urls', 'Inspect head link declarations and compare resolved targets'],
  title: ['Recommended practice', google + 'appearance/title-link', 'Check for nonempty title'],
  description: ['Recommended practice', google + 'appearance/snippet', 'Check for nonempty meta description'],
  headings: ['Internal heuristic', starter, 'Check empty, absent or skipped heading levels'],
  'internal-links': ['Recommended practice', google + 'crawling-indexing/links-crawlable', 'Count sampled eligible same-origin destinations'],
  'image-alt': ['Recommended practice', google + 'appearance/google-images', 'Check presence of alt on sampled content images'],
  schema: ['Officially documented', google + 'appearance/structured-data/intro-structured-data', 'Parse JSON and require a node object or array of node objects'],
  viewport: ['Recommended practice', google + 'crawling-indexing/mobile/mobile-sites-mobile-first-indexing', 'Check for a nonempty viewport declaration'],
  performance: ['Not verifiable', 'https://web.dev/articles/vitals', 'Requires independent browser or field measurements'],
  sitemap: ['Recommended practice', google + 'crawling-indexing/sitemaps/overview', 'Compare observed URL with bounded Sitemap results'],
  'main-content': ['Internal heuristic', helpful, 'Check for extracted text'],
  'topic-coherence': ['Internal heuristic', helpful, 'Compare unique terms in title and sampled headings with body terms'],
  'readable-structure': ['Internal heuristic', helpful, 'Inspect structure in bodies with three or more paragraphs'],
  duplicate: ['Internal heuristic', google + 'crawling-indexing/consolidate-duplicate-urls', 'Compare exact main-text fingerprints within the crawl'],
  'declared-date': ['Internal heuristic', google + 'appearance/publication-dates', 'Validate date syntax and future bound'],
  'intent-and-quality': ['Not verifiable', helpful, 'Requires independent intent, completeness and factual evidence'],
  'extractable-text': ['Internal heuristic', geo, 'Check for extracted text'],
  'lead-paragraph': ['Internal heuristic', geo, 'Check for a sampled opening excerpt'],
  'structured-sections': ['Internal heuristic', geo, 'Inspect headings and structural elements'],
  attribution: ['Internal heuristic', helpful, 'Record declared author or candidate external sources'],
  'structured-data': ['Internal heuristic', geo, 'Observe declared structured markup'],
  'question-sections': ['Internal heuristic', helpful, 'Check for text following sampled question headings'],
  'answer-and-entities': ['Not verifiable', helpful, 'Requires semantic and factual reference evidence'],
};
