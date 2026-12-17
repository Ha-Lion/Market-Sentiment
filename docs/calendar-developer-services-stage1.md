# Calendar developer services — stage 1

## Implemented in website
- Two links in the Calendar hero, between the title/BETA group and status indicators.
- Free Calendar API application UI, verified-account check, application status, and owner-only Control Center management page.
- Free Calendar Widget interactive preview with PSD branding, theme, width, country and timezone. Sample data only; no embed code or live data is distributed.
- Prospective API privacy disclosure. No application data is collected unless the intake RPC is installed, verified and enabled.

## Deployment boundary
The SQL candidate in this directory is NOT an automatic migration. It is not deployed to Contabo. Never deploy to the old Supabase cloud project. There is no credential issuing or data delivery endpoint in this stage.

Before installing: verify existing owner identity / profiles.is_admin cannot be assigned by nonowners (including direct REST writes); verify auth.uid() semantics, verified email field, exposed schemas, grants, account-deletion behavior, privacy/retention and rollback. Save the current database schema and confirm new objects do not already exist. Do not modify existing tables or RPCs. Review the SQL and run in an isolated database with representative roles first. Test anonymous, unverified, verified user, cross-account and owner access; duplicate submissions, limits, concurrent review, failed authorization, input validation, deletion, audit, and disabled intake. Verify REST schema discovery and browser application / admin flow using test accounts. The owner list is bounded to 200 records (pending first); add pagination before large-scale intake. The operator-only verified flag must stay false until all gates pass. Approval is application approval only, never key issuance. The account deletion cascade removes application records; audit links are nulled. Retention/deletion procedures must be verified before opening intake.

## Remaining API delivery work
A separate isolated gateway and credential store with securely generated keys, hash-only persistence, one-time reveal, owner issuance/rotation/revocation, per-key quotas and atomic usage accounting, operational kill switch, monitoring, tests, and documented fields. Default proposal: 1,000/day, 30/minute, adjustable; no proprietary AI forecasts. Use a narrow read-only projection of approved Beeks→Contabo data with bounded date windows and pagination; never expose direct database credentials or raw internal endpoints. Existing browser feed remains unchanged. Confirm upstream redistribution permissions for each field/source first. Enforce rate and abuse protections at the gateway and Cloudflare with no impact on public calendar or auth.

## Remaining widget work
After licensing and allowed data projection are verified, implement a dedicated responsive iframe endpoint with branding, minimal approved fields, cache and limits, explicit frame/CSP policy for the widget only, and embeddable code generator. No live iframe or embed code before verification.

## Current verification
Frontend static checks and isolated JS syntax checks; live browser and database role verification not performed. No backend or production data changes.

## Revision 3 — single calendar application
The widget configuration page now embeds the existing economic-calendar.html on the same PSD website, not a separately rendered sample table. The frame uses the original calendar controls, event actions, data pipeline, history charts and style cascade. Only the duplicate site ribbon and developer links are hidden by the parent during on-site preview. Width, height and preview theme are adjustable. External embedding is not authorized or enabled by this change; do not publish embed code until licensing, frame policy, account/action boundaries and delivery controls are verified.

API parity requirement (supersedes the initial proposal to omit proprietary forecasts by default): the target is the original Calendar V5 data contract, preserving PSDID, event ID, country, event name, native day, scheduled/received timestamps, reference, frequency, category, impact, units, previous, consensus forecast, actual, revised actual, AI prediction, time mode, and relevant assets. Preserve source values/nulls and distinction between published and experimental forecasts. Historical observations and accuracy require equivalent authorized data and calculation rules, not invented or substituted values. Actions are website operations rather than economic data; provide links or documented authenticated operations only if separately authorized. All fields must be evaluated for redistribution rights before activation. No API delivery endpoint is implemented yet. The verified-user form can now be edited as an unsaved draft while server intake is disabled; submission remains server gated.

## Revision 4 — application layout and contact email
Full-width responsive application and summary of existing API terms below it. Contact email starts blank, is editable/clearable, and is optional. The server still derives the verified account email from auth.users; contact_email is separately stored as applicant-provided, not verified, and must never be used to authenticate or deliver credentials. If blank, correspondence defaults to the verified account address. Candidate SQL is updated before initial installation; if an older candidate was installed, stop and reconcile the function signature/schema before any activation. Submission remains server-gated. No backend deployment in this revision.

## Revision 5 — widget installation controls
The preview now has a visible terms summary, unchecked consent checkbox, Generate Embed Code and Copy Code controls. The generator is implemented but fails closed while calendar-widget-release.json is disabled, missing, or invalid. The only planned accepted endpoint is /widget/calendar.html; it is not deployed by this revision. The manifest is a UI gate, not a security boundary. External launch still requires a dedicated branded endpoint with independent delivery/launch controls, rights review, frame policy and outside-site testing. Do not enable the manifest before those checks pass. No consent record is stored by this preview; production acceptance tracking, if required, must be implemented before launch. Existing calendar and API application code are unchanged.


## Revision 6 — developer management
See [V2 management candidate](calendar-developer-services-v2.md). Owner and member controls now have an independent, closed-by-default backend candidate and staged gateway handler. No backend migration or delivery activation is performed by this revision.
