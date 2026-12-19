# Indicator news relevance v1

Baseline aa4dbab387ab58298001ccbb0aedab451a32d1b9. Full replacement of the calendar popup news retrieval/selection path; no changes to general archive search, market pages, Contabo, Beeks, Kaggle, forecast data, or calendar storage.

Audit: old client stripped MoM/YoY/QoQ and searched indicator-only, fell back to broad category/country, accepted first five, had no date/relevance checks and weak deduplication. Shared market-archive-search-v2 is an existing read-only search API, not a verified PSDID mapping. Its implementation is outside this website repository.

Country/region and indicator phrase or explicit alias mandatory in headline. Reject competing geography, conflicting frequency, core/headline, flash/final, food/energy mismatch, and explicit conflicting month/year. Titles without explicit requested frequency appear only in separately labeled same-indicator context. No category-only filler. Window: 14 days before to 7 days after release, never future publication. Unknown/generic identity fails closed. Conservative English headline aliases are not exhaustive; relevant articles may be omitted; article body and official country/indicator metadata are not proven available. No claim of universal accuracy.

Rank eligible results by frequency match, temporal proximity, recency; deduplicate canonical URL and identical/near-identical normalized titles. Five total. HTTP(S) links only, escape rendered content, cancel obsolete requests, four candidate searches x 40 (two concurrent), 12-second overall timeout. Triggered only on modal open. Failed search distinguished from no matches.

Run node tests/calendar-indicator-news.test.js plus existing calendar suites. Mocked archive regression covers screenshot, country, frequency, subseries, aliases, dates, links, dedup, limits, failure and cancellation. Production browser/readback and actual archive recall require live environment.


R7: Country-first retrieval and selection reuse the existing Contabo-backed archive API. Expanded country/central-bank aliases and indicator terminology; market/instrument classifications and relevance score are ranking hints only. No country inference from currency or asset tags. Reject explicit period, adjustment, preview and trading-commentary mismatches. No archive or database changes. Query count and candidate limits are unchanged; verified live coverage is separate from regression tests.

R8: Exact release matches remain strict. Related topic articles with matching country are separately labeled; a different frequency or CPI/HICP series is never promoted to exact. If no topic article is found, at most three separately labeled other same-country macroeconomic articles may appear. Plain country + indicator searches precede bounded country-only macro searches. Country-only results require explicit country headline and macro classification; trading filler is excluded. Actual Contabo sample headlines form regression fixtures. No backend changes.

R9: Recognize the active UK PSDID registry's Retail Price names as RPI, and include UK/US abbreviations in country-bound topic and fallback retrieval. Every OR branch of a topic search contains geography plus topic. Actual UK inflation headlines from Contabo export are regression fixtures. No database changes. Live API response must be checked before claiming retrieval success.
