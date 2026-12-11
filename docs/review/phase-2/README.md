# Phase 2 implementation and verification

Branch: feat/phase-2-boardroom-booking. Interface base: Phase 1, including saved-theme fix caffcc7. No merge or production cutover is authorised by this report. Keep the PR draft: the full MRBS parity gate has not passed.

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
- Data-only MRBS JSON dry run maps source IDs, areas, rooms, series, materialized occurrences and owners, reports conflicts/unmatched owners, and rejects password tables. Nonproduction apply is disabled unless explicitly enabled; the CLI also restricts apply to a local test/review database. No production import was run. Calendar import now supports bounded plain/ZIP/gzip/bzip2 uploads, explicitly allowed URL hosts, recurrence/overrides/exclusions, UID/sequence reconciliation, conflict previews and atomic apply. Source-location/type/custom-field options still need further comparison.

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

Exact externally blocked rows: DEPLOY-01 still needs current source/configuration and extension evidence. The live Help page reports 1.12.2; its tag is pinned in baseline.json. DEPLOY-02 has a representative August archive (1.11.6), but needs final owner assignments and confirmation of current data/settings. AUTH-04 needs the current anonymous/external-session mapping. The historical configuration allowed anonymous booking; the native intranet requires an active account and server-side grants.

Native gaps also remain, independently of production evidence: remaining source-location/type/custom-field import options; translated vocabulary/RTL; MRBS area kiosk/QR behaviour; some registration/admin bulk/multiroom/multiday and presentation settings; exhaustive end-to-end comparisons for all settings. These are not claimed as parity and are listed in the matrix. Local email transport verification does not prove production SMTP delivery. Do not mark the draft ready or perform cutover until every row is verified.

## Running locally

Apply existing base schema and seed to an isolated database, then `node --env-file=review.env backend/src/booking/migrate.js`. Run `node --env-file=review.env --test backend/test/booking.test.js` only with a dedicated database name containing test or review. Use `node --env-file=review.env scripts/import-mrbs.cjs --file export.json --output report.json` for a dry run. Import apply is intentionally unavailable in production.

## Follow-up verification batch

- `native-batch-tests.txt`: 37 passing tests, including direct HTTP detail grants, group removal, six export formats, calendar import concurrency/recurrence/DST/UID rules, source reconciliation and monotonic tablet expiry. `python scripts/test_mrbs_sql.py` adds two passing converter tests; SQL statements and account tables are never executed or copied.
- `calendar-browser-results.json`: eight browser checks for preview/apply/repeat-file handling, tablet layout, pairing/offline/reconnect/reload/revocation. Additional screenshots show desktop and tablet calendar import. These use synthetic local data only.
- `../../boardroom/archive-reconciliation.json`: read-only rehearsal of the checksum-verified August export, mapping 1 area, 6 rooms, 1,256 materialized bookings and 16 series, with zero conflict pairs or mapping errors after a synthetic local owner substitution. No archive records were imported. All 1,272 booking/series owner records fail automatic matching against the isolated seeded intranet accounts; 818 bookings have blank create_by. The three distinct source owner keys need approved real account assignments before migration. Custom Person/Department/Email values remain private local data and are not committed.
- The live Help page and August archive establish different versions. The 1.12.2 tag resolves to 38d51e05f4a0ab39820f3830ca5dcae5f34d8546; the main comparison baseline remains pinned 1.13.2. Relevant source differences include import owner fallback, stronger room locks during imports, URL validation and language APIs. Native imports use current locks and an exact host allowlist independently of either release.
- Tablet snapshots now include a server validity boundary, expire at reservation transitions, use monotonic freshness and ignore responses overtaken by an offline event. No employee credential or meeting detail is included in device responses.

The production-version local reference uses MRBS 1.12.2 from its pinned tag on a separate empty Docker database, seeded with upstream test fixtures (never the production dump). Running the newer 1.13.2 HTTP suite against it gives **43 passes and 3 failures**: non-manager information/reminder permissions and CSV formula neutralisation. `upstream-1.12.2-tests.txt` records the failures. Native room permissions and CSV neutralisation retain the stronger behaviour; old security defects are not parity requirements. Full cross-version and setting comparisons remain open.

## Approval and multiroom batch

`workflow-tests.txt` records 47 passing tests. New scenarios cover scoped information requests and private booker conversations, stale decision revisions, removal from an approver group, working-day reminder eligibility, immutable approved bookings, atomic multiroom previews/writes, opposite-order simultaneous batches, multiroom policy restrictions, multiday closed dates, slot alignment from opening time, nonexistent DST recurrence times and area-local date boundaries.

`workflow-browser-results.json` records eight additional browser checks. A standard employee creates a two-room 25-hour booking, finds it on the following day and uses the tablet layout. An administrator changes advanced policy values without freezing inherited area defaults. An approver requests information, the booker responds privately, and the approver approves the updated revision. Screenshots: multiroom-desktop.png, multiday-tablet.png and approval-conversation.png. The overnight label includes dates after visual review caught an ambiguous clock-only label.

`baseline-workflow-results.json` records five corresponding live HTTP/database observations on the isolated pinned 1.13.2 MRBS fixture. The approval option was enabled for the test and restored afterwards. No production writes or email delivery occurred. The native booker conversation provides the response within the intranet; MRBS sends a note and relies on its existing edit/reminder flows.

Multiroom batches always reject conflicts atomically, including all recurring dates. This follows the requested intranet integrity rule. MRBS's optional skip-conflicts behaviour is explicitly replaced by previewing and correcting the request; it is not exposed as partial writes. Each room keeps independent permissions, policies, audit and ownership. Multiday reservations require an explicit room/area policy and retain their complete reserved interval across closed hours; closed dates are checked for standard bookers.

## Operating hours and policy audit

`policy-tests.txt` records 55 passing native tests. Disabled limits use null, negative/fractional notice is preserved, slot boundaries support whole seconds, and recurrence/editing retain seconds. The old booking's edit window applies to edits and cancellations; inactive revisions cannot be resurrected by a direct update. Removing room booking access also removes owner reminder authority. Overnight windows use their opening date for weekday/holiday policy, and an explicit 24:00 close supports full-day operation. Maintenance displays show Closed. Availability hides cancelled/superseded records, while authorised My Bookings/history/reports retain them and feeds can emit cancellation events.

`policy-browser-results.json` records eight checks for no-limit controls, negative notice, second-resolution slots, 24-hour settings, start/end maximum-notice measurement, employee saves/edits, history filtering and tablet layout. TypeScript and Vite build passed separately after the changes. Screenshots are policy-desktop.png and second-precision-tablet.png. No physical device was available.

`baseline-policy-results.json` records three further runtime comparisons against isolated MRBS 1.13.2: overnight booking by a standard user, a last slot ending at next midnight, and completed-past booking/deletion under negative notice. MRBS stores the beginning of the last slot: closing time adds resolution. It measures maximum notice to booking end by default; native areas expose the edge choice and migration maps the MRBS default explicitly. The archive's 17:00 last-slot start therefore maps to a 17:30 close. Its enabled zero maximum deletion notice is preserved as zero, not treated as disabled. Ordinary native areas keep the intranet's default start-based maximum measurement until configured otherwise.

The imported archive still reconciles all entities without writes after these policy corrections. Native overnight reservation integrity is tested; calendar grouping by MRBS operating day, rather than calendar midnight, remains a CAL-01 comparison gap. Named-period UI, additional limits/role options, register bulk actions, localisation/RTL, area kiosk/QR and further import/report/presentation parity remain open. The PR remains draft.
