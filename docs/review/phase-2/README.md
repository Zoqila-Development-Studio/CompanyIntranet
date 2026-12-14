# Phase 2 implementation and verification

Branch: feat/phase-2-boardroom-booking. Interface base: Phase 1, including saved-theme fix caffcc7. No merge or production cutover is authorised by this report. Keep the PR draft: the full MRBS parity gate has not passed.

Latest batch: [calendar gestures](calendar-gestures.md) and [combined 129-backend/80-browser checkpoint](../integration/calendar-gestures-checkpoint.md). The full matrix remains open (58 capabilities, 47 unresolved); no booking deployment or cutover has run.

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

Native gaps also remain, independently of production evidence: remaining source-location/type/custom-field import options; translated vocabulary/RTL; MRBS area kiosk/QR behaviour; additional registration, admin and presentation settings; exhaustive end-to-end comparisons for all settings. These are not claimed as parity and are listed in the matrix. Local email transport verification does not prove production SMTP delivery. Do not mark the draft ready or perform cutover until every row is verified.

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

The imported archive still reconciles all entities without writes after these policy corrections. Native overnight reservation integrity is tested; calendar grouping by MRBS operating day, rather than calendar midnight, remains a CAL-01 comparison gap. Named-period UI, additional limits/role options, localisation/RTL, area kiosk/QR and further import/report/presentation parity remain open. The PR remains draft.

## Registers, series ownership and tablet freshness

`register-tests.txt` records **67 passing native tests** after this batch. My Bookings, approval queues and Reports share a sortable, 25-row paginated register. Organiser search and exports use the same detail-redacted DTOs as the calendar. Selection retains the reviewed revision and drops changed records after refresh. Approve, reject, confirm and cancel actions lock all affected rooms in stable order and commit atomically; stale or unauthorised items roll the entire action back. Opposite-order simultaneous actions produce one consistent winner.

New regression tests first reproduced four failures, then verified the corrections: self-overlapping recurrence is rejected with dates; whole-series approval checks internal overlaps; imported exception owners cannot read raw source calendar/organiser data; and owning one occurrence does not authorise editing or cancelling other owners' occurrences. Imported mixed-owner series can be managed occurrence by occurrence. Raw import metadata is kept out of employee DTOs. Canonical imported recurrence editing and source-pattern comparisons remain open in BOOK-03/ICAL-02.

`register-browser-results.json` records ten browser checks for pagination, confirmed bulk cancellation, stale selections, private organiser search, own-booking actions, editor denial, explicit room-scoped private approvals, immediate grant revocation and tablet layout. `register-desktop.png`, `register-tablet.png` and `scoped-approval-queue.png` capture synthetic records. TypeScript and Vite production build passed separately after the changes; the existing bundle-size/Browserslist advisories remain.

`kiosk-restart-browser-results.json` records eleven browser checks, including a real Chromium process close/reopen with the same paired profile and no employee session, fullscreen entry/exit, revocation, device write denial, private omission, next-booking dates, deactivation/reactivation and offline recovery. The API echoes a per-request nonce; the client rejects cached or nonadvancing verification times, expires status monotonically, and marks visibility/resume data unverified until a fresh response arrives. Replaying an old Available snapshot while the room is Busy produces Unknown, never Available. Last-known time blocks are explicitly labelled stale. A paired deactivated room shows Closed. Dates accompany future reservations beyond today.

Screenshots are cached-status-unverified.png, busy-tablet-portrait.png, available-tablet-landscape.png and paired-after-browser-restart.png. Browser/tablet viewports are emulated; no physical tablet or Safari was available. The wall-display lifecycle row is verified for the tested native browser behaviour; MRBS area kiosk/QR parity remains a separate open row. The matrix now explicitly separates expected behaviour from implementation/evidence and adds independent backlog rows found during the continuing full-source audit, including scheduled notices and advanced reports. The full parity gate remains open and PR #15 remains draft.

Repeated visual review: two Playwright and two Puppeteer register captures passed without blank pages or page errors at 1440 by 1000. Screenshots were inspected; temporary profiles, traces and logs remain under the repository tmp directory.

## Scheduled notices and import validation

`notice-import-tests.txt` records **78 passing native tests**. The importer now rejects ambiguous table aliases, unsupported/account tables, malformed rows, duplicate/noninteger source identities, oversized namespaces, invalid metadata/text/whole-second timestamps and mismatched series rooms before apply. Owner mapping uses own properties; source zero flags remain disabled even when encoded as JSON strings. Overlap detection sweeps sorted room intervals rather than materialising quadratic conflict pairs. It reports a witnessed overlap for each affected later record; adjacency remains legal. Existing-source change reconciliation remains an open import capability. Required custom fields also reject inherited object properties with a validation response rather than an internal error.

The private August export was rehearsed again after these changes: the plan still contains 1 area, 6 rooms, 1,256 bookings and 16 series with zero mapping errors/conflicts using the documented synthetic owner surrogate. No archive records were applied and real owners remain unresolved.

Administrators can save, preview, schedule and remove a booking calendar notice. Blank dates are unbounded; start/end dates include the complete day in the displayed area's timezone. Evaluation uses the current date, not the viewed booking date. Notices refresh on resume and periodically. Plain text is the default. Optional formatting uses the server-side sanitize-html 2.18.2 tag/attribute/scheme allowlist; executable tags, event/style attributes, embedded images and unsafe link schemes are excluded. This is the explicit safe native equivalent of MRBS message_allowed_tags, not permission to reproduce unsafe source configurations. Dependency reference: https://github.com/apostrophecms/apostrophe/tree/main/packages/sanitize-html.

Updates require the administrator role and a matching revision, append an audit record and show Saved only after server confirmation. A conflicting or failed save preserves the edited text. Availability access is checked against current area/group membership before returning an active notice. Future, expired or empty notices are omitted; their settings are administrator-only. `notice-browser-results.json` records eleven browser checks including formatting/XSS/network omission, keyboard focus, desktop/tablet layout, revision conflicts and save-failure retry. `notice-restart-results.json` verifies persistence through an actual Express process stop/restart. The original local notice was restored afterwards.

`baseline-notice-results.json` records six runtime comparisons with MRBS 1.13.2, including standard-user editing denial, default escaped text, enabled formatting, inclusive dates, future/expired windows and removal. Original isolated reference configuration/message were restored and email stayed disabled. `notice-admin-desktop.png`, `notice-employee-desktop.png` and `notice-employee-tablet.png` show the resulting native interface. Two Playwright and two Puppeteer notice captures passed at 820 by 1180, with screenshots inspected. TypeScript and production build passed separately. ADMIN-14 is verified; the wider parity gate remains open.


Runtime compatibility: the maintained sanitizer requires **Node 22.12+**. The backend engine, README and installer now state this explicitly; an older existing runtime causes a clear installer failure rather than an automatic in-place upgrade. `node22-tests.txt` records all 78 tests passing on the minimum supported Node 22.12.0 executable, downloaded from nodejs.org and checked against its published SHA256 (`b3b117a08ee61efee09e6fd523ab33c0c018da1b570bde08e4fd914dc1170ed6`). The first minimum-runtime attempt found the isolated MariaDB process stopped and timed out; after restarting that same isolated datadir on 3317, the complete run passed. The regular Node 24 checks also pass. Installer shell syntax was checked without executing installation. Production runtime compatibility is not assumed and remains part of OPS-01/cutover qualification. Reference: https://nodejs.org/en/blog/release/v22.12.0 and the sanitizer's published engine/changelog. The older Bun development instructions are explicitly unqualified for Phase 2.


## Recurrence anchors and monthly controls

`recurrence-tests.txt` records **81 passing tests on Node 22.12**. Two new regressions first failed against the preceding implementation, then passed after correcting canonical series metadata: excluding the first native date no longer shifts the original repeat start/duration, and importing a newer UID sequence replaces the old series anchor instead of using cancelled source history. MRBS dry-run rules retain their source anchor too. Calendar source updates now refresh stored series metadata. Older records without a recoverable anchor are explicitly labelled inferred in the editor; raw source calendar/owner details remain excluded from employee DTOs.

Whole-series/occurrence scope switching restores the selected occurrence's original times and clears repeat mode. Monthly editing preserves explicit day-of-month values and skip dates, and offers first through fifth and last through fifth-last weekday positions. Options from a previous frequency are excluded from the submitted pattern. `recurrence-browser-results.json` records nine browser checks, including a title-only monthly edit that preserves its reserved dates, backward-ordinal preview, desktop/tablet layout and scope switching. Screenshots: monthly-series-desktop.png and monthly-series-tablet.png. TypeScript and Vite production build passed separately; existing build advisories remain.

`baseline-anchor-results.json` compares four groups of scenarios with pinned MRBS 1.13.2. Original start metadata survives cancellation of the first occurrence. Six working source ordinal choices match independent calendar dates. The exposed -5MO option instead hit PHP's 30-second execution limit in DateTime::setRelativeDay; the source's signed-week modifier also implicates -2 through -4, but those cases are not runtime-qualified by this report. Native tests verify correct calendar meaning for all ten ordinals rather than reproducing the hang.

Two behaviour differences are now explicit backlog: MRBS day-31 repeats clamp to February/April's final day while the current native RFC-style expansion skips those months; MRBS's whole-series title edit restores a previously deleted first date, while the native editor retains its explicit skip until removed. BOOK-02/03 remain in progress. Calendar-imported complex pattern editing and recurrence metadata reconciliation also need further work. No broad parity row was marked verified from these narrower checks.


## Short months, leap years and explicit restoration

`short-month-tests.txt` records **87 passing tests on Node 22.12**. New native monthly absolute/yearly repeats now follow the pinned MRBS date behaviour: day 31 uses the final day in a short month, leap-day repeats use February 28 in other years, and the original date returns when it exists again. The editor offers an explicit skip alternative. Earlier native series without an overflow setting reopen in their previous RFC-style skip mode, so a title edit does not silently add reservations. Calendar imports keep their RFC expansion. Source MRBS rules now reconcile their short-month materialized dates and counts correctly.

The month-end and leap-day regressions failed before the correction. New checks cover atomic conflicts on the added February date, restoration of the original day, old-series compatibility, invalid recurrence dates/options, a DST gap and retained subsecond precision when slots are not enforced. The first full-suite run caught an overbroad whole-second restriction in two display fixtures; that restriction was removed and recurrence now preserves permitted millisecond boundaries instead of truncating them. Configured slot policies still enforce their own boundaries. The complete rerun passes all 87 tests.

`baseline-month-end-results.json` records three passing pinned-runtime comparisons for short months, leap-day recovery and two-month intervals. `short-month-browser-results.json` records nine checks for creation defaults, preview/save agreement, cancellation, explicit restoration, persisted skip choices, new-yearly defaults and desktop/tablet layout. A browser check exposed a stale-row race immediately after a series save; the modal now refreshes the calendar before closing after saves/actions, so reopening selects the new revision. These assertions pass with the correction.

Native whole-series edits preserve explicit skip dates by default. Removing a date or clearing the skip field deliberately restores cancelled occurrences, still through an atomic conflict check. This is the explicit native equivalent of the MRBS whole-series restoration observed in baseline-anchor-results.json; the UI explains the choice. Complex imported recurrence editing and other source/policy comparisons remain open in BOOK-02/03.

Screenshots: month-end-desktop.png and month-end-tablet.png. TypeScript and the production build pass separately. Two Playwright and two Puppeteer tablet captures were reviewed without blank pages or page errors. The August archive still dry-runs 1 area, 6 rooms, 1,256 bookings and 16 series with no errors/conflicts and no writes. The full parity gate remains open.


## Series detail edits without rescheduling

`preserve-series-tests.txt` records **93 passing native tests on Node 22.12**. Whole-series editing now defaults to **Keep existing dates and times**. The server changes only submitted details that differ from the selected occurrence, retains each other occurrence's unchanged overrides, and updates the existing reservation IDs in place. Complex imported RRULE/BYSETPOS, RDATE, EXDATE and moved-time exceptions therefore need no lossy translation for title/notes edits. UTC instants, series/source rules, custom metadata and participant references survive. This also prevents an unrelated detail change from regenerating times in a different area timezone. The timezone regression uses a directly constructed move data state; it does not claim the still-pending administrator move workflow is implemented.

A hash of the complete active series cohort accompanies the selected reservation revision. A change/detachment to any member rejects a stale series write, including simultaneous requests through different occurrences. Room locking, current user/group permissions, owner/edit windows, private/confirmation policies, overlap checks and approval reset remain enforced. Preview is read-only; a no-op retains revisions and approval state. A removed room-management grant now prevents an owner from editing/cancelling a maintenance closure, including changing its kind to evade that restriction. Existing source-native edit protection sees the incremented revisions.

`preserve-series-browser-results.json` records eight checks for imported detail edits, UTC/cohort payloads, preserved overrides, failed-save text retention, explicit schedule replacement, scope switching and desktop/tablet layout. `preserve-series-regression-results.json` repeats eighteen anchor/short-month checks with the new explicit replacement choice. Clearing skip dates or changing a pattern requires turning off **Keep existing dates and times**; replacement still previews every regenerated date atomically. The source's cancelled-date restoration is exposed deliberately, rather than silently occurring on a title edit.

Screenshots: preserve-series-desktop.png and preserve-series-tablet.png. TypeScript and production build passed separately. Two Playwright and two Puppeteer tablet captures passed and were inspected; the first Puppeteer setup timed out due to a harness argument mismatch, then the corrected full loop passed. No physical tablet was available. The broad BOOK-03 row remains in progress: arbitrary imported-pattern schedule replacement, remaining source options and end-to-end comparisons are not claimed verified. The temporary three-phase integration checkpoint predates this batch and must be refreshed before sign-off. The parity gate and draft PR remain open.


## Room lifecycle and complete future review

`lifecycle-tests.txt` records **102 passing native tests on Node 22.12**. Seven new lifecycle regressions failed against the earlier implementation, then passed after adding full-horizon room/area future lists, administrator room moves, destination-name uniqueness and confirmed eligible deletion. Future review has no one-year cutoff and includes pending, recurring, distant and already-underway reservations. A new reservation invalidates an earlier acknowledgement list. Current and proposed area-local start/end times are shown before saving a timezone change, and the review list can be focused/scrolled by keyboard on a narrow screen.

Moving a room preserves its reservation IDs, series IDs, recurrence exceptions and UTC instants. The destination area's timezone, inherited policies and grants take effect immediately. A room manager cannot use relocation to escape area restrictions: cross-area moves require an administrator. The native paired device keeps its room URL and read-only credential and reports the new timezone without meeting details. Future series detail edits can keep the actual schedule using the preceding batch's preservation mode.

An empty room can be deleted by a current room manager after explicit confirmation; an area can be deleted by an administrator only after all rooms are removed/moved. Any booking history, including cancelled records, blocks room deletion and directs the administrator to deactivation. Eligible deletion removes scoped grants, device credentials, subscriptions and empty calendar sources in one transaction. Room audit records remain readable by administrators after deletion. Concurrent creation/deletion produces either a retained reservation/room or a clean not-found/conflict response, without lost history or a foreign-key server error.

All locking room operations now acquire the common global/area/room locks in the same order, including approvals, grants and device provisioning. The contention regression observes an approval waiting on the actual global-policy query before a metadata transaction completes. The first expanded run passed 100 tests and failed its transaction-state polling assertion; replacing that observation with the live server process query made the focused and full 102-test runs pass. The earlier implementation fails the ordering assertion. An actual deadlock was not observed by that probe, and is not claimed as evidence. Details of the before/final results are in lifecycle-regression-results.json.

`baseline-lifecycle-results.json` records five pinned MRBS 1.13.2 runtime comparisons: duplicate-destination denial, cross-timezone instant/series preservation, nonempty-area denial and eligible deletion. MRBS room deletion purges its entries/repeats. The native equivalent deliberately retains historical rooms through deactivation, as required by the intranet brief. Only isolated synthetic source fixtures were created/deleted; production was untouched.

`lifecycle-browser-results.json` records nine employee/admin workflow checks; `lifecycle-keyboard-results.json` records five additional checks at 390 by 844 for keyboard scrolling, acknowledgement, enabled save and no dialog/viewport horizontal overflow. Desktop/tablet screenshots are room-move-desktop.png and room-move-tablet.png; future-review-mobile-keyboard.png captures the focused narrow-screen flow. Separate TypeScript and Vite production builds pass with the existing build advisories. Two Playwright and two Puppeteer modal captures were inspected. One extended run reached the unchanged local API request limit; only the isolated review API was restarted, then both engines passed without console/page errors. ADMIN-13 is verified for these native/source cases; ADMIN-01 remains open for descriptive/contact/ordering options. The full parity gate is still open and the PR stays draft.


## Descriptive metadata source audit

`baseline-room-metadata-results.json` adds six isolated MRBS 1.13.2 runtime comparisons. Room descriptions are plain escaped text visible to ordinary users who can list the room. Sort keys override name order. Room/area contact lists are validated and exact duplicates removed; an invalid address rejects the complete metadata update. Matching a contact address to the current user does not confer management authority. Contact-based mail recipient options are separate MAIL-03 work. Source ordinary-user room lists omit disabled rooms; native availability/new-booking presentation must reproduce that outcome while retaining authorised historical views.

The source's generic room form/handler also supports additional room database columns. This is distinct from custom booking fields and custom HTML. ADMIN-15 now explicitly tracks the native typed structured-data equivalent and its import/rendering validation. No equivalent generic area-column handler was found in this source path, so it is not asserted here. The matrix now contains 57 rows: 9 verified, 31 in progress, 14 pending and 3 blocked. These source comparisons informed the implementation batch below; source evidence alone does not verify native fields. Only synthetic isolated source fixtures were changed and cleaned up; email and production remained untouched.


## Room metadata, import fidelity and calendar request freshness

`metadata-tests.txt` records **108 passing native tests on Node 22.12**. Area/room sort keys order the existing filters before names, room descriptions render as escaped text, and area/room contact lists validate complete addresses and remove exact duplicates. Contacts are visible only with current availability access; matching an address does not grant management. Room settings provide the new fields, area settings retain independent contacts/order, and metadata-only API updates preserve omitted activation, restriction, equipment, capacity, timezone and raw policy overrides. Replaying the additive migration preserves metadata, reservations and recurrence. Run that migration before starting the updated API.

The strict MRBS data-only importer maps supported metadata and rejects a wrong root envelope, account headers and explicit null/false tables instead of reporting misleading zero-record success. `metadata-http-validation-results.json` repeats four direct HTTP rejection cases. `metadata-archive-reconciliation.json` reconciles supported fields against the historical archive: 1 area, 6 rooms, 1,256 bookings and 16 series, zero errors/conflicts and zero archive writes. Real owner assignments remain unresolved; the documented synthetic local surrogate is only a dry-run fixture. No account tables or passwords were parsed or imported.

`metadata-browser-results.json` records nine admin/employee checks for validation and unsaved text, confirmed persistence, ordering, no contact-based privilege escalation, escaped hostile descriptions without image/script/network execution, and desktop/mobile/tablet fit. The screenshots use deliberately hostile synthetic text to demonstrate escaping. Source comparison is in baseline-room-metadata-results.json. Contact-based notification options, typed custom room fields (ADMIN-15) and ordinary-user inactive-room presentation remain independent open work. ADMIN-01 is still in progress; the matrix has 57 rows: 9 verified, 31 in progress, 14 pending and 3 blocked.

An earlier visual loop exposed the previous room's schedule under a newly selected room while loading; `before-calendar-selection-stale.png` preserves that failure. The calendar now hides schedule/register/report contents whenever the selection is unverified, accepts only responses for the current request version/scope, and shows a clear load failure with Retry. Failed requests never assert an empty available schedule. `calendar-freshness-browser-results.json` records six controlled delayed/failing/manual-refresh scenarios, including narrow mobile. The reproducible loopback-only harness is scripts/review/booking-freshness.mjs. `metadata-regression-results.json` repeats ten register and eighteen recurrence browser checks after this correction.

Separate TypeScript and production Vite build checks pass. TypeScript caught an invalid area-collection reference during implementation; the final DTO carries the permitted area contacts directly. Initial metadata tests exposed absent fields and omitted-setting resets; an initially malformed test envelope was corrected, then distinct strict-envelope regressions were added. All six final metadata groups pass. `metadata-visual-results.json` records two Playwright and two Puppeteer captures at each of 390 by 844 and 820 by 1180, without blank pages or page/console errors. Final screenshots were inspected. These are emulated device viewports; no physical tablet was available. The combined three-phase checkpoint must be repeated after this batch. The full parity gate remains open and PR #15 stays draft.


## Inactive resources and explicit retained history

`inactive-tests.txt` records **112 passing native tests on Node 22.12**. Default employee resource listings omit inactive rooms/areas; current managers retain their management resources. An explicit include_inactive=true list still applies current area/room/group grants. Default reservation calendars omit inactive resources for every role. My Bookings, reports/subscriptions and approval review explicitly retain authorised history; detail redaction and current membership still apply. Inactivity never deletes reservations. Single, recurring, preview and multiroom writes reject inactive rooms atomically, including administrators. Owners can cancel retained bookings when current policy permits.

The calendar/new-booking selectors offer active resources only, and include other rooms checks both room and area activation. Deactivating a selection explains the change and removes its old schedule. Retained history labels inactive resources; details explain the state, disable preview/save/copy, and retain permitted cancellation. Reactivation restores the same reservation identity. Browser review found a stale management entry race: a room loaded before deactivation could be opened while the new Manage rooms request was pending. Management now waits for the confirmed current response, like the schedule. The final workflow verifies the inactive checkbox reflects the new server state.

`inactive-browser-results.json` records eight employee/admin checks; `inactive-regression-results.json` repeats six delayed/failure request and ten register checks. `inactive-before-final-results.json` distinguishes fixture/harness corrections from reproduced application failures. `baseline-inactive-results.json` records six source comparisons for staff/admin calendar, booking-choice and management-list behaviour. Only isolated source fixtures were changed and cleaned up. `baseline-view-results.json` repeats all seven pinned view tests, including area/date exclusion, room/week/month filtering and details.

TypeScript and Vite build pass separately. `inactive-visual-results.json` records two Playwright and two Puppeteer captures at 390 by 844 with no blank pages or page/console errors. Independent desktop/mobile detail, history and management screenshots were inspected. These are browser viewports, not a physical tablet qualification. CAL-02 basic filtering/mobile agenda is verified by these source and native runtime cases. Full grids/operating-day/period presentation remains CAL-01, now in progress. Existing CAL-04 separately tracks default/saved view/room, week boundaries, hidden days and presentation settings; those options are not silently counted as completed by the basic filters. Matrix: 57 unique rows, 10 verified, 32 in progress, 12 pending and 3 blocked. The earlier 115-test combined checkpoint predates this batch and must be repeated against final Phase 2. Full parity is still open and PR #15 stays draft.


Custom room-field audit: baseline-custom-room-fields-results.json records five
further pinned runtime comparisons using temporary synthetic room-table columns
in the isolated reference database, removed in finally. Source boolean, nullable
and nonnullable integers, decimal scale, limited text and textarea values round
trip; ordinary users see escaped values and disabled controls. Blank nullable
integers become NULL, while nonnullable integers become zero. Source silently
truncates long character values; the native implementation should disclose
validation rather than lose text. The source generator uses schema types and
optional translated labels, not the select/mandatory settings of custom booking
fields. ADMIN-15 now records that distinction explicitly and remains pending
until a structured native equivalent has runtime evidence. A helper identifier
regex initially excluded digits in its own synthetic names; it was corrected
before the five successful comparisons. Production schema/data was untouched.

Backlog validation: scripts/check-parity.mjs now rejects duplicate IDs, malformed rows and unknown statuses. Its --gate mode exits unsuccessfully while any row remains unverified; this is a structural/completion check, not automatic evidence verification. It found the newly appended calendar-settings row duplicated the existing richer CAL-04. The entries are consolidated without dropping timeline/minicalendar/week-number/year-start options. The matrix has 57 unique capabilities, with 47 unresolved; the completion gate correctly fails. A repeated generated report section was removed too.


## December 8 offline source and migration rehearsal

The documented backup share was accessible. Its December 8 qcow2 was copied to
private repository tmp storage and matched the share manifest SHA256
23aee2f9611db963cc0382c24be05142ccf86652df62df78ad0c0c5640af3357.
libguestfs 1.52 inspected it read-only in a network-disabled container. The
original guest was never booted; only the tool's appliance kernel ran against
an overlay. No source PHP/configuration was executed. Application files and an
opaque database copy stayed private. A separate new offline MariaDB 11.8.6
volume recovered that copy with networking, replication auto-start and scheduled
events disabled, read_only=ON; existing native/production databases were untouched.
Only area, room, entry and repeat tables were exported for the data-only converter.
No MRBS account/password table was queried, converted or imported.

dec8-source-review.json records source version 1.12.2, the application path,
fifteen nonsecret overrides and comparison against pinned upstream 1.12.2.
All upstream web files are present. Four changed files contain a custom Email
receipt recipient, company names/mail subjects, removal of Help from the header,
and a comment-only edit. The only additional file is the private configuration.
SMTP credentials, actual addresses, booking details and raw source/config/export
are not committed. The custom receipt handler is an explicit MAIL-03/AUTH-04
native-equivalence requirement, not silently treated as standard upstream mail.

dec8-reconciliation.json records 1 area, 6 rooms, 1,533 bookings and 17 recurring
series, with zero native reservation writes. A synthetic local administrator
surrogate permits complete structural/conflict rehearsal: zero errors/conflicts,
weekly/monthly patterns and Person/Email/Department fields preserved in the plan.
This does not resolve ownership. All 1,550 entry/series owner records are unmatched
to seeded native accounts; 924 entries have blank account owners. 1,466 entries
have 51 distinct custom Email values, which may support a reviewed account match.
The requested owner rule is pending. No surrogate or archive records were applied.

This snapshot is newer evidence than August, not proof that production has not
changed since December 8. DEPLOY-01/02 and AUTH-04 remain blocked on the precise
current-drift/suitability and identity decisions recorded in the matrix; all
independent implementation continues. The full parity gate and draft PR remain open.
