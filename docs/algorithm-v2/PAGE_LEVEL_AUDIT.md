# WebLens Page-Level Audit

The `Audit سایت` tab accepts the starting URL, page budget, depth, and a local session token. Start the local probe with `npm run seo:probe`, copy the token from the terminal, and submit the URL in the extension. The session token protects the loopback endpoint. The principal audit requires no API key, account, language model, or paid service. Existing tab-based reports and optional integrations retain their own flows and storage.

## Crawl and evidence

- Crawl scope is the starting origin, up to 30 URL records, depth 0–4 and a 45-second server deadline. Discovery uses navigable HTML links and bounded Sitemap traversal. The probe checks robots policy before crawling and validates destinations through the existing public-address and redirect controls. Off-origin links remain evidence only.
- A redirect source has its own HTTP evidence. The final document receives its own record when the URL budget permits. The crawl discloses why it stopped and how many URLs remain in the recorded queue. URLs dropped before entering that queue are not counted in `pending`.
- Findings store the rubric version through their parent report, affected URL, measured value or evidence, criterion status, severity, explanation, fix, source, and weight. Server parsing follows the HTML response and ignores common hidden and navigation containers in the main text. JavaScript execution, CSS visibility, site-wide duplicate detection, and live search indexes are outside this scope.
- The technical axis covers the observed HTTP chain, robots rules applicable to Googlebot, HTML and HTTP indexing directives, canonical declarations, metadata, heading hierarchy, internal links, presence of image alt, JSON-LD syntax, viewport and Sitemap membership. Field or lab performance is explicitly untested in this crawl. Schema.org vocabulary validation and Rich Results eligibility are separate from JSON syntax. An indexing directive is observable. Actual indexing requires separate verified property data.
- The content axis measures extracted main text, lexical overlap, visible structure, exact duplicate main text across comparable crawled documents and declared publication or update dates. Overlap compares title and the first four headings against the main-text sample after removing headings. At least one third of eligible heading terms must appear to pass. The threshold is a product diagnostic. Short text may be inapplicable and a clipped negative sample stays unknown. Search intent, actual freshness, semantic completeness, readable language level and correctness require further evidence.
- GEO is an internal readiness rubric. It checks the presence of readable text, an opening excerpt, marked sections, supplied attribution, declared structured information and text immediately following sampled question headings. External links are source candidates. The crawl does not validate whether a link supports a claim. Entity disambiguation, factual specificity, and semantic answerability remain untested. Citation visibility has its own product flow.

## Scoring contract

Rubric `weblens-page-audit-2` uses the weights shown per finding and defined in `src/engines/v2/site-audit.ts`. HTTP, crawl permissions and indexing directives have the highest technical weights because they affect access or eligibility. Extractable text and topic or document structure receive more weight than optional metadata. Weights and thresholds are experimental product settings. References motivate the checks and carry no official weight or ranking guarantee.

1. Earned weight is the sum of each measured weight multiplied by 1 for pass, 0.5 for warning, and 0 for fail. The raw score is 100 × earned weight ÷ measured weight.
2. Coverage is measured weight ÷ eligible weight. Eligible weight excludes inapplicable criteria. Missing and untested observations stay in the coverage denominator and contribute no earned or measured weight. A score requires at least 50% coverage and a valid primary observation. Directly measured technical critical failures cap the page's technical score at 49.
3. Each site axis is the weighted mean of scored pages. The seed has weight 3, a URL with at least two observed inbound document sources has weight 2, and other URLs have weight 1. This estimates importance inside the crawl sample. Content and GEO eligibility at site level includes all observed HTML documents, including empty HTML. A site axis needs scored pages representing at least half of eligible priority weight.
4. The overall site score uses 45% technical, 35% content and 20% GEO and requires all three site axes. A critical finding caps the overall score at 49 on the seed or 69 on any other audited URL. Check intended indexing preferences before acting on crawl and indexing findings. Observed Search Visibility and AI Citation Visibility carry no weight here.
5. History saves the full versioned report locally when auto-save is enabled. Comparison checks the starting URL, rubric, crawl scope, URL set, page importance, axis weights and measurement status per criterion. Mismatched axes omit numerical deltas. Site-wide deltas are suppressed on any mismatch. A change to or from an unmeasured state is a coverage change. Fixed and new problems require directly comparable pass and warning/fail observations.

## Preview verification

- The local HTTP probe fetched three public W3C WAI pages at depth 1. Each returned HTTP 200 and produced all three scores. The run stopped at its three-URL budget with nine URLs left in the recorded queue. The overall score of 99.6 applies to that sample and reflects the experimental rubric.
- Browser E2E passed in Edge using the Chrome MV3 build and controlled HTTP responses. It covered two crawls, per-page score display, persisted history, comparison of a resolved title finding, JSON export and absence of the session token in the export. The same browser run covered the prior single-page analysis and export flow.
- The regression run passed all 106 Vitest tests, 12 probe and benchmark tests, 5 autonomous evaluation tests, and the dedicated security suite. TypeScript, ESLint, Chrome MV3 build and Git diff check passed. The build reported Rollup warnings about dependency annotations and the size of the main side-panel chunk.
- Verification covers working software and observed crawl behavior. This run supplied no human benchmark for score calibration and made no claim about ranking, citation, or semantic assessment accuracy.

## References

- [Google Search technical requirements](https://developers.google.com/search/docs/essentials/technical)
- [Google SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)
- [Google guidance on people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)
- [Google Sitemap overview](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview)
- [Google structured data policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)
- [Schema.org validator](https://validator.schema.org/)
- [W3C WAI Images Tutorial](https://www.w3.org/WAI/tutorials/images/)
- [Core Web Vitals](https://web.dev/articles/vitals)
- [Google guidance for AI search features](https://developers.google.com/search/docs/appearance/ai-features)
