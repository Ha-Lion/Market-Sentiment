# Contabo Kaggle V5 research-preview contract (staging only)

**Status:** Draft. This is not a production feed change, an approved prediction, or a model-accuracy certification.

## Established pipeline

- Beeks source history and native Calendar are stored in self-hosted Contabo.
- Kaggle v1.5.2 has successfully read Contabo, evaluated 133 native events for December 14–27, 2026, and written 46 experimental / 87 withheld into private `psd_kaggle_v5_lab.research_run`.
- Production Calendar `ai_prediction` and Beeks `forecast`, `actual`, `previous`, `revised_actual` remain separate and unchanged.
- Current live Calendar website consumes the existing Contabo `economic-calendar-feed`, not the private Kaggle research table. The connected Supabase tool accesses the older hosted project, **not** self-hosted Contabo.

## Optional forecast envelope (additive only)

The existing `economic-calendar-feed` may optionally add top-level `experimental_forecast_contract: "psd-kaggle-v5-research/1"` and `experimental_forecasts` array to its **complete** response; do not change `delivery_contract`, the `events` collection, event order, or existing `ai_prediction` fields.

Each preview object must include: `event_id` (native 64-char lowercase hex), `psdid`, `period`, `scheduled_at` (timezone-aware ISO), `unit`, `value` (finite JSON number), `status: "EXPERIMENTAL"`, `source: "KAGGLE_V5_RESEARCH"`, `source_snapshot_sha256` (64-char lowercase hex), and `snapshot_cutoff_utc` (timezone-aware ISO).

Source every preview from a valid private research run and its exact `events[*].psd_forecast` value. **Never** derive predictions from the public Calendar `forecast` field or a legacy indicator ID. Server must join to native `psdid_calendar_v1.event` by exact `event_id`, PSDID, period, scheduled timestamp, and unit.

Exclude held events, existing actuals, existing verified `ai_prediction` values, invalid or ambiguous matches, superseded research results, missing provenance, and events not in the requested calendar range. Do not leak complete research payloads, unapproved source details, credentials, or withheld-event notes. Browser checks are for display safety only; server must perform its own authorization/provenance validation.

Use a read-only SQL projection from the latest nonstale eligible research run; do not insert into native Calendar or overwrite its fields. Preserve any Cloudflare gateway policies and existing CORS, authentication, API contracts, cache and RLS restrictions.

If conditional-refresh token is supported, either disable `not_modified` responses for preview-enabled requests or generate a token that covers the preview collection and send `experimental_forecast_included_in_version: true`. Otherwise stale browser caches can conceal new predictions.

## Verification gates

1. Inspect live Contabo Edge function code and its current deployment version, private research table row counts, and eligibility for Dec 14–27.
2. Prove exact event ID / PSDID / reference / unit / scheduled_at matches for each preview and no excluded/withheld event publishes a number.
3. Compare native feed event counts, fields and dates before/after; no change to Beeks or existing official forecasts.
4. Run `node tests/calendar-kaggle-research-preview.test.js`, `node tests/calendar-compact-contract.test.js`, `node tests/calendar-refresh-runtime.test.js`, plus actual mobile/dark-mode/browser verification.
5. Only then merge the draft GitHub PR; verify public preview values and labels and that production is not inadvertently modified.

**Do not merge PR #10 until the Contabo backend read-only projection is implemented and end-to-end tested.**
