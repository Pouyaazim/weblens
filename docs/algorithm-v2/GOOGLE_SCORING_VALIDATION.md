# Google-based scoring validation

Scope is the active Page-Level Audit rubric weblens-page-audit-2. Legacy reports retain their recorded results. The executable source register lists all 27 criteria, their classification, reference and detection method in src/engines/v2/site-criteria.ts. Five measure documented behavior, six measure a recommended practice, thirteen are internal heuristics and three are not verifiable with the current data. A source supports the observed signal or motivates an internal heuristic. Google does not provide WebLens scoring weights.

## Scoring and changes

The rubric retains its existing weights, measured-weight denominator, coverage floor and critical caps. No locally measured classification error demonstrated a weight problem. Confidence is a provenance label based on the scored observations, separate from coverage. It is unavailable when scoring is withheld. A score with a measured internal heuristic is labeled accordingly. Neither label is a calibrated probability.

The validator confirmed regressions involving a viewport recorded through the property attribute and JSON primitives accepted as JSON-LD document roots. The revised detector requires a named viewport declaration, checks JSON-LD root shape, and rejects impossible calendar dates that JavaScript otherwise normalizes. JSON-LD document shape is distinct from Schema.org vocabulary and Rich Results eligibility.

## Independent local reference

Run npx vitest run tests/services/google-scoring.test.ts. The test feeds controlled protocol responses to the actual crawler, reads the same source through DOMParser as an independent HTML oracle and compares findings with the explicitly configured HTTP, robots and JSON document contracts. It checks same-input repeatability, registry completeness and bounded score arithmetic. Only cases with a determinate reference enter the confusion matrix. Fixtures verify behavior and carry no ground truth about search performance. Schema.org vocabulary behavior is covered separately by existing local vocabulary tests. Full JSON-LD expansion, actual indexation, CWV, content accuracy and answerability remain outside the local reference. GEO criteria and weights are retained as internal product measures.

## Primary references

- [Search Essentials](https://developers.google.com/search/docs/essentials)
- [SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)
- [How Search Works](https://developers.google.com/search/docs/fundamentals/how-search-works)
- [Helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)
- [Crawling and indexing](https://developers.google.com/search/docs/crawling-indexing)
- [Search appearance](https://developers.google.com/search/docs/appearance)

## Recorded result

The controlled run covered 36 reference determinations across five inputs. It returned 17 true positives, 19 true negatives, zero false positives and zero false negatives. FPR was 0/19 and FNR was 0/17. The 99 other finding/input pairs had no independent determination in this run and were excluded. The run used no API key, LLM, external validation service or human reviewer. These rates describe the local reference contract only.
