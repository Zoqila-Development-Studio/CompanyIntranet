# Phase 2 implementation and verification

Branch: feat/phase-2-boardroom-booking. Interface base: Phase 1 commit 4808565. No merge or production cutover is authorised by this report. Keep the PR draft: the full MRBS parity gate has not passed.

## Native functionality

- Employee day/week/month/year availability and mobile agenda, area/room filters, capacity/equipment, My Bookings, search, one-off and recurring bookings, occurrence/series changes, exceptions, conflict previews, copying and cancellation.
- Area timezone defaults to Africa/Johannesburg. Reservations use UTC epoch milliseconds. Local calendar recurrence retains wall time across DST.
- Server-side user/group grants for availability, private details, booking, approval and management; restricted areas and rooms intersect. Editors receive no implicit booking management. Current persisted membership is checked per request.
- Room-locked current-read transactions protect single/recurring writes, revisions, approvals, maintenance and imports. Global policy locking serializes global quotas. Pending bookings reserve their intervals; exact adjacency is legal.
- Admin areas/rooms/equipment/capacity, operating times, periods, slots, advance/cancel windows, duration, holidays/weekdays, types, privacy overrides, custom fields, area/global quotas, scoped approvals, audit history and future-reservation acknowledgement before settings changes.
- CSV/XLSX/PDF/HTML/ICS report exports and summaries; revocable user-owned calendar subscriptions recheck current user and room permissions.
- Transactional email outbox and SMTP worker reuse intranet settings and notification preferences; current permissions and redaction apply to text and ICS attachments. Pending/reminder events address current approvers. Local tests use an in-memory transport; no external mail was sent.
- Registration API and optional admin-created registration bookings; capacity and registration windows checked under the room lock.
- Static room display shell, minimal private-safe live status, portrait/landscape/fullscreen, expiring single-use pairing, room-scoped HttpOnly credentials, rotation/revocation, reload recovery and explicit offline/stale state. Stable display URLs contain no credential.
- Data-only MRBS JSON dry run maps source IDs, areas, rooms, series, materialized occurrences and owners, reports conflicts/unmatched owners, and rejects password tables. Nonproduction apply is disabled unless explicitly enabled; the CLI also restricts apply to a local test/review database. No production import was run. iCalendar event dry-run parsing is present; complete iCalendar import parity is not implemented.

## Evidence

2026-12-11, isolated MariaDB 12.2 on 127.0.0.1:3317, Express 3186, Vite 5186. Browser tests used seeded local accounts and clearly synthetic review rooms.

- TypeScript check and Vite production build ran separately and passed; existing bundle-size advisory remains.
- `native-tests.txt`: 17 MariaDB tests pass, including simultaneous singles, recurring attempts, edits, approvals, closures, adjacency, atomic recurring conflicts, group removal, area restrictions, private search/ICS, DST, slots/periods/custom fields/quotas, concurrent imports against native writes, source-ID idempotency and private-safe email delivery.
- `api-results.json`: 8 HTTP checks cover unauthenticated requests, editor provisioning denial, pairing single use, minimal status privacy, rotation/revocation, restricted visibility and future booking review.
- `browser-results.json`: 11 browser checks cover employee availability, conflict preview, create/My Bookings, mobile layout, admin display preview, tablet pairing/refresh/reload, private title omission, offline/recovery and revocation.
- `upstream-tests.txt`: 46 upstream MRBS functional tests pass against a fresh pinned Docker fixture. Password-reset delivery tests were excluded because the baseline SMTP/reset environment was not configured. This is evidence of the reference runtime, not proof that every native workflow matches it.
- Screenshots: employee desktop/mobile, admin display settings, tablet portrait/landscape/offline. No physical tablet or stylus was available.

## Unresolved gate

`../../boardroom/PARITY.md` is the authoritative backlog, with statuses kept separate from source inventory. The audit inventories 417 active assignments across MRBS default/sample settings; this does not establish exhaustive behavioural verification.

Exact externally blocked rows: DEPLOY-01 needs the production MRBS version/commit, configuration (including non-default authentication, email, locale, kiosk, period and custom-field settings) and extension inventory. DEPLOY-02 needs a sanitised representative export including recurrence exceptions, timezones and owner mappings for reconciliation.

Native gaps also remain, independently of production evidence: full compressed/remote iCalendar imports and UID/sequence reconciliation; translated vocabulary/RTL; MRBS area kiosk/QR behaviour; some registration/admin bulk/multiroom/multiday and presentation settings; exhaustive end-to-end comparisons for all settings. These are not claimed as parity and are listed in the matrix. Local email transport verification does not prove production SMTP delivery. Do not mark the draft ready or perform cutover until every row is verified.

## Running locally

Apply existing base schema and seed to an isolated database, then `node --env-file=review.env backend/src/booking/migrate.js`. Run `node --env-file=review.env --test backend/test/booking.test.js` only with a dedicated database name containing test or review. Use `node --env-file=review.env scripts/import-mrbs.cjs --file export.json --output report.json` for a dry run. Import apply is intentionally unavailable in production.
