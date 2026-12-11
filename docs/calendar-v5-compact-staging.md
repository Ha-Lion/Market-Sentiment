# Calendar V5 compact website staging

Baseline: 1449288e46faa8beae1ad3ee43936fb13792d091. Isolated development only. Current native feed remains supported; compact candidate matches the 18 staged event keys (17 Beeks fields + ai_prediction). No production endpoint switch, no automatic deduplication, no inference from legacy PSD/AI forecast or revised previous aliases. Preserve existing reminder IDs, historical lookup, membership, filtering and raw CSV evidence. Compact delivery is not yet active; actual category/prediction completeness requires Beeks and Kaggle. The adapter intentionally only maps explicit values. Conditional requests, auth-cache improvements, history batching and browser testing remain separate tasks.

Run `node tests/calendar-compact-contract.test.js` before integration. Then test current and compact feeds in a browser, including timezones, reminders, history, export, data parity and mobile/dark mode. Do not merge until coordinated activation is authorized.
