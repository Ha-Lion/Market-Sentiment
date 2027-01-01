# PSD Kaggle V5 → Contabo → Calendar V5 integrated forecast

**Status: website candidate present; current Contabo production deployment and data are not verified by this repository.**

## Verified architecture
- Beeks publishes native Calendar events; Contabo's deployed Edge Function `economic-calendar-feed/index.ts` delivers the native V3 envelope. It must remain source-transparent.
- Kaggle V5 calculates research-only estimates and writes JSON to private `psd_kaggle_v5_lab.research_run`. The December 14, 2026 audit found no officially published `ai_prediction` values in the native store; that is a historical finding, not a current production check.
- The December 14, 2026 Contabo audit reported three stored runs, latest 133 events / 46 experimental / 87 withheld; 42 experimental events then matched native unreleased Calendar entries. These are historical audit counts, **not live current counts**.
- The candidate backend is built from the exact deployed Contabo Edge source SHA256 `9606c3b25a8da064ecd20fd85ed6e0a4e15382bace6719ff1670f2eaca618e7a`. It adds an **optional read-only** forecast projection; official fields and rows remain unchanged.
- The website display is in `calendar-data-v5.js`, `economic-calendar.html`, and `watchlist-economic-events.js`; experimental data has an explicit label and is never substituted into official AI values, actuals, or consensus forecasts.

## Deployment gates
1. Pin and backup the deployed Contabo Edge function (source must match exact audited SHA256; abort on drift).
2. Dry-run compiler/synthetic tests and a pre-change browser-format Calendar feed response.
3. Deploy the backend candidate to the *self-hosted Contabo* Edge function only. Do **not** use the connected Supabase.com managed project.
4. Verify response to the same Calendar query has unchanged Event IDs and unchanged native Calendar fields, and an optional experimental overlay with exact matches and explicit caveats. Roll back on any difference or inability to read.
5. Run `node tests/calendar-forecast-v5-contract.test.js`, `node tests/calendar-compact-contract.test.js`, `node tests/calendar-refresh-runtime.test.js` and browser/mobile tests. Then, and only then, merge website branch, allow ordinary GitHub → hosting deployment, and inspect live website cells. Preserve all auth/reminders/links/mobile layouts.
6. Confirm the current weekly Kaggle V5 schedule and next 14-day horizon independently. The proposed first execution date, Sunday December 20, 2026, has passed; do not infer that a run occurred without current run evidence.

**Important:** Kaggle research values remain experimental, lack 28-day accuracy certification and historical point-in-time vintage guarantees. These limitations must remain visible; publication in the website is a clearly labeled *preview*, not verified AI forecasts. Never auto-approve measurements.

Previous draft PR #10 is superseded by this integrated candidate. Do not merge the previous draft.
