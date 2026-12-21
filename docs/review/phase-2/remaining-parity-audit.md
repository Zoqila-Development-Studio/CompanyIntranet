# Remaining MRBS parity audit

Audited 2026-12-21 at native `75e5593bfe295b4fec466a0f74025fd98cd2916c` against pinned MRBS `87e8b90a77554915cf0386fae1abd343e01969b3` (1.13.2). This is a read-only product/source/historical-evidence audit. Only this Markdown packet and its JSON companion are written. No current browser/API/test run, source/config/data/service change, matrix edit or new verification claim is made. Existing untracked report reference evidence is preserved.

**Gate remains false: 59 rows, 12 historically verified, 36 in progress, eight pending, three blocked; 47 unresolved.** No new whole-row closure is justified by this pass. The 12 verified rows are retained as historical qualified scope; this audit does not re-execute or requalify them. Source/code correspondence is not runtime proof.

`parity-gate.json` is stale (58 rows/11 verified). The matrix is authoritative. Its report rows also retain historical `isolated implementation batch` wording despite quota/report integration at75e5593. The lead should regenerate the structural gate and replace obsolete descriptions without changing statuses until row-wide evidence exists.

[Machine-readable row audit and source/packet fingerprints](remaining-parity-audit.json). Every row includes its existing source/settings/roles/expected/native/evidence, current status, remaining work and local/external dependency. Listed packet existence and content hashes were checked; historical runtime results were inspected through their curated reports, not re-run.

## Findings that change implementation priorities

- **BOOK-05:** `service.js:1297-1298,1511-1514` forces private=true whenever privateMandatory is enabled. Pinned `areadefaults.inc.php:275-296` says mandatory uses private_default, which can be false. Confirm/implement the complete truth table; native read access is intentionally owner/details/manage rather than source per-field visibility, so existing-record override changes require an explicit mapped contract and runtime proof.
- **BOOK-06:** source `search.php:243-272` searches configured character custom fields and associative-choice display labels. Native `service.js:1083-1093` searches title/notes/type/owner identifiers/name/email, omitting custom fields. Add permitted-field search after redaction and actual hidden/private non-oracle cases.
- **ADMIN-03/AUTH-05:** fixed clock opening, absolute booking dates, admin-must-obey and configurable simultaneous count/scope remain implementation work. Native preventSimultaneous boolean does not express all source settings.
- **REPORT-01/04/ADMIN-10:** integrated table search/paging/reorder/fresh exports are now substantial runtime-qualified subsets. The new frozen read-only report packet proves title links and separate admin all-form-results organizer Copy scope. Native detail action, organizer Copy, typed filters and report-specific reviewed bulk cancellation remain local work.
- **MAIL-01/02/03:** actual source helper/MIME evidence already identifies native event-history/recipient/scheduling discrepancies. Reusing generic METHOD:PUBLISH exports for notification attachments and rereading latest booking state do not meet event fidelity.
- **KIOSK-01, REG-01/02, LOCALE-02, CAL-03:** area kiosks/QR/operator exit, complete registration settings, localization/RTL and shared print/focus remain implementation work. They are not blocked by missing production settings.

## Ten concurrent verification tracks

These are ten independently scoped assignments to rotate through available worker slots, not a claim that ten workers ran. Verification agents must write only their own scripts/evidence. Shared transaction/schema/permission changes stay with the integrator. Synthetic fixtures must use guarded local databases; current services are not asserted available. Each acceptance packet must record tested commit/source hashes, command, environment, terminal result, actual assertions, cleanup and remaining limits.

### 1 Booking and recurrence

**Rows:** BOOK-01, BOOK-02, BOOK-03, BOOK-04, BOOK-07, BOOK-08.

Reference/native evidence to inspect: [README.md](../../../docs/review/phase-2/README.md), [slot-rounding-native.md](../../../docs/review/phase-2/slot-rounding-native.md), [series-integrity.test.js](../../../backend/test/series-integrity.test.js), [batch.test.js](../../../backend/test/batch.test.js).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| BOOK-01 | in progress | Current core create/edit/copy/cancel exists; complete source/native action comparison across owner, scoped manager, disabled room, changed permissions, old/new policy windows, stale revision, occurrence/series and dialog cancellation. Report-title detail navigation is a separate concrete REPORT-01 UI gap. BOOK-08 owns extended copy/on-behalf policy. | local work; deployment-specific evidence separately identified |
| BOOK-02 | in progress | Expose/configure source max_rep_entrys equivalent rather than relying on current expansion bounds; finish daily/weekly intervals and all monthly ordinals/yearly, short-month skip/clamp, leap dates, until/count and DST fold/gap comparisons. Preserve disclosed fixes for upstream ordinal defects. | local work; deployment-specific evidence separately identified |
| BOOK-03 | in progress | Finish source/native exception and changed-pattern comparisons including imported patterns, detached/moved/deleted dates, mixed owners, restore, recurrence replacement, stale cohort and changed timezone. Current preserve_schedule proof does not establish translating every imported recurrence rule. | local work; deployment-specific evidence separately identified |
| BOOK-04 | verified | No new gap identified in stated room-overlap/adjacency invariant. Retain races for singles, series, edits, approvals, maintenance and imports on the integrated commit; quota races are additionally ADMIN-04. | historically verified; affected regression only |
| BOOK-07 | in progress | Finish role/source multiroom/multiday combinations, named periods, closed dates, recurrence, explicit denial and conflicting-batch previews. Keep atomic preview/correction as documented replacement for optional source skip-conflicts partial writes. | local work; deployment-specific evidence separately identified |
| BOOK-08 | pending | Implement explicit owner/target selection for authorized on-behalf work, current target account/room access and copy-others policies; enforce server-side on every path. Current service derives new owner from session or previous record; hidden ownership input is not a substitute. | local work; deployment-specific evidence separately identified |

### 2 Permissions, privacy and employee search

**Rows:** BOOK-05, BOOK-06, AUTH-02, REPORT-03.

Reference/native evidence to inspect: [README.md](../../../docs/review/phase-2/README.md), [booking-http.test.js](../../../backend/test/booking-http.test.js), [report-table.test.js](../../../backend/test/report-table.test.js), [service.js](../../../backend/src/booking/service.js).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| BOOK-05 | in progress | Implement/disclose full private setting semantics and execute truth table for private_enabled/default/mandatory/override, owner/detail/availability/manage, existing records after override changes, direct detail/search/export and immediate grant removal. Concrete static mismatch: native privateMandatory forces true; source mandatory uses private_default even when false. Native grant-based all-detail redaction differs deliberately from source per-field privacy and needs an explicit contract. | local work; deployment-specific evidence separately identified |
| BOOK-06 | in progress | Native employee search omits visible custom-field values while source search includes character fields and associative-choice labels. Implement permitted custom-field search and label mapping, source date/count/navigation/download presentation equivalents, and actual owner/type/text/custom search including hidden/private non-oracles and Unicode. | local work; deployment-specific evidence separately identified |
| AUTH-02 | verified | No new gap identified in current-membership and editor restriction scope. Reuse direct API/report/import/kiosk provisioning tests and run affected integrated regressions; do not use browser visibility as permission proof. | historically verified; affected regression only |
| REPORT-03 | verified | No new gap identified in current report/calendar export privacy scope. Preserve redaction before filtering/grouping/table projection and same-JWT revocation for all formats on the integrated source. | historically verified; affected regression only |

### 3 Calendar, URL, keyboard and print

**Rows:** CAL-01, CAL-02, CAL-03, CAL-04, CAL-05.

Reference/native evidence to inspect: [calendar-readonly-comparison-2026-12-15.md](../../../docs/review/phase-2/calendar-readonly-comparison-2026-12-15.md), [calendar-url-readonly.md](../../../docs/review/phase-2/calendar-url-readonly.md), [accessibility-locale-readonly-audit.md](../../../docs/boardroom/accessibility-locale-readonly-audit.md), [calendar-year.md](../../../docs/review/phase-2/calendar-year.md).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| CAL-01 | in progress | Implement remaining all-room Week/Month occupancy/drilldown geometry and Month slot/title/both, clipping/scrolling options; compare dense, overnight, period and DST/extreme-resolution fixtures in every view. Year evidence does not qualify Week/Month. | local work; deployment-specific evidence separately identified |
| CAL-02 | verified | No new gap identified in the stated basic filter/agenda scope. Retain current-room/group-removal, inactive selection and phone agenda regressions after integration; no fresh execution in this audit. | historically verified; affected regression only |
| CAL-03 | pending | Shared Day/Week/Month print treatment is absent; Year print CSS alone is insufficient. Implement focus restoration after refresh/replacement reservation IDs and qualify keyboard create/edit/retry/conflict/dialog return, dense reading order and actual multipage monochrome print output. | local work; deployment-specific evidence separately identified |
| CAL-04 | in progress | Incoming URL hydration/history/authorized selection candidate remains outside central branch. Finish native URL validation/precedence and navigation acceptance, remaining Month content/clipping/autoscroll/all-room drilldown labels plus nondefault-source settings. Current defaults/Year/owner preference packets are partial. | local work; deployment-specific evidence separately identified |
| CAL-05 | in progress | Implement/qualify cross-room/day/corner resizing and full source role policies, extreme-resolution/DST scale. Time-edge and mouse/pen/keyboard selection subset is verified in earlier packets; continuous focus restoration remains CAL-03. | local work; deployment-specific evidence separately identified |

### 4 Administration, policies and lifecycle

**Rows:** ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04, ADMIN-05, ADMIN-06, ADMIN-07, ADMIN-08, ADMIN-09, ADMIN-11, ADMIN-12, ADMIN-13, ADMIN-14, ADMIN-15, ADMIN-16.

Reference/native evidence to inspect: [policy-quota-readonly-audit.md](../../../docs/boardroom/policy-quota-readonly-audit.md), [quota-native.md](../../../docs/review/phase-2/quota-native.md), [quota-independent.md](../../../docs/review/phase-2/quota-independent.md), [period-remap.md](../../../docs/review/phase-2/period-remap.md), [room-fields-verified.md](../../../docs/review/phase-2/room-fields-verified.md).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| ADMIN-01 | in progress | Core metadata/order/activation and custom room fields have runtime packets, but complete area/room setup combinations and metadata presentation/source comparisons remain. Reconcile ADMIN-15 verified custom-field evidence with this row instead of treating its historical vague gap as proof of new missing code. | local work; deployment-specific evidence separately identified |
| ADMIN-02 | in progress | Rounding, force-resolution, defaults and periods are integrated. Finish all role/policy/hour/period/import combinations, extreme slot sizes and new-area inherited settings qualification. Keep ADMIN-16 history remapping separate; no claim that prior source helper cases prove native UI/runtime. | local work; deployment-specific evidence separately identified |
| ADMIN-03 | in progress | Implement fixed clock opening (times_booking_opens), absolute min/max dates and explicit admin_must_obey policy mapping; verify original edit/delete boundaries, signed notices, start/end measurement, period-day rounding and DST under real handlers. Existing signed notices and duration controls are partial evidence. | local work; deployment-specific evidence separately identified |
| ADMIN-04 | in progress | Civil interval implementation and 232 registered/15 independent/7 full-app UI cases exist. Finish repeated UI capture packet and integrated checks, plus explicit area/global inheritance/new-area-template and administrator policy mapping. Record named-period clock exclusion as intentional source-defect correction. Do not require a production snapshot to finish independent local qualification. | local work; deployment-specific evidence separately identified |
| ADMIN-05 | in progress | Complete invalid/admin-only/exempt type settings, room/day type exclusions, weekday/holiday role combinations and independent count/time exemptions through actual forms/handlers. Quota exemption tests alone do not prove all source type/holiday options. | local work; deployment-specific evidence separately identified |
| ADMIN-06 | in progress | Scoped queue and information-request workflow exist. Finish approval/rejection/reasons/reminders/source nondefault settings matrix, policy-after-pending changes, series scope and recipient receipt tests; MAIL-01/02 own actual message/MIME interoperability. | local work; deployment-specific evidence separately identified |
| ADMIN-07 | in progress | Compare tentative/confirmed enable/default/action semantics and role/policy boundaries under current grants, whole-series actions, stale revisions and disabled confirmation. Core confirmed flag/action exists but full source/runtime acceptance is not linked. | local work; deployment-specific evidence separately identified |
| ADMIN-08 | in progress | Maintenance/future review/retention packets exist. Complete source policy/lifecycle comparisons for closure edits/cancel, activation/timezone changes and approved/pending/history interactions. Reuse ADMIN-13/16 qualified evidence without conflating their scope with all maintenance cases. | local work; deployment-specific evidence separately identified |
| ADMIN-09 | in progress | Implement typed/default/choice custom booking definitions and server/form validation, hidden/required values and permitted patterns; current native custom booking fields are primarily text. ADMIN-15 typed room fields do not provide typed booking fields. | local work; deployment-specific evidence separately identified |
| ADMIN-11 | pending | Implement booking field ordering/help, safe permitted markup, validation patterns and associated settings UI/server rules. Typed room fields/notice safe markup are verified subsets elsewhere, not complete entry-form/help parity. | local work; deployment-specific evidence separately identified |
| ADMIN-12 | verified | No new gap identified in scoped information-request/booker response row; retain room/private conversation, revision/audit and unchanged pending interval regressions. Email event fidelity remains MAIL rows. | historically verified; affected regression only |
| ADMIN-13 | verified | No new gap identified in reviewed relocation/deletion/retained-history equivalent. Retain future digest/timezone/recurrence review, race and current grant tests after integration; native deactivation deliberately replaces destructive source history deletion. | historically verified; affected regression only |
| ADMIN-14 | verified | No new gap identified in scheduled notice/safe formatting scope; retain inclusive dates/timezone/restart/revision/retry and escaping regressions. Remaining arbitrary source markup is not permission to reproduce unsafe HTML. | historically verified; affected regression only |
| ADMIN-15 | verified | No new gap identified in typed room-field scope. Retain exact numeric/date/time/null/default/retirement/current-grant/server/UI/import tests; locale-specific labels remain LOCALE-02. | historically verified; affected regression only |
| ADMIN-16 | verified | No new gap identified in reviewed period-history remapping scope. Retain source-index/series/exception/source-ID preservation, digest freshness, conflicts, membership, audit and rollback regressions after shared changes. | historically verified; affected regression only |

### 5 Reports and report bulk administration

**Rows:** REPORT-01, REPORT-02, REPORT-04, ADMIN-10.

Reference/native evidence to inspect: [report-client-parity.md](../../../docs/review/phase-2/report-client-parity.md), [report-interactions-readonly.md](../../../docs/review/phase-2/report-interactions-readonly.md), [reports-parity.md](../../../docs/review/phase-2/reports-parity.md), [report-client-state-audit.md](../../../docs/boardroom/report-client-state-audit.md).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| REPORT-01 | in progress | Add an accessible current-authority booking-details action from detailed titles (source report.php1099-1110). Finish source/native grouped count/duration and all permitted filters across mixed rooms/clock/period/DST, plus retained history. Report-table presentation acceptance is substantial but not this entire row. | local work; deployment-specific evidence separately identified |
| REPORT-02 | in progress | Complete every form/client CSV/XLSX/PDF/HTML/ICS format/presentation combination and parse actual files, including locales, period mappings, statuses/recurrence identities and independent global file defaults. Current actual downloaded CSV/XLSX/PDF and private export tests qualify their named subsets. | local work; deployment-specific evidence separately identified |
| REPORT-04 | in progress | Implement admin organizer-email Copy with explicit all-form-results scope and fresh persisted-account/current room/private authorization; generic table Copy is different. Complete typed custom filters, independent global export defaults and localized presentation/source nondefault comparisons. Integrated client search/paging/sort/reorder/fresh exports supersede historical matrix wording that still calls that batch isolated. | local work; deployment-specific evidence separately identified |
| ADMIN-10 | in progress | Implement report-specific exact current-target bulk cancellation with all-matching-page/filtered scope, fresh count confirmation, progress/queued cancellation and room-level current authority. Existing register batch actions are separate. Preserve atomic reviewed scope, CAS/history/audit and do not copy source cached-filter selection or partial chunk hazards. | local work; deployment-specific evidence separately identified |

### 6 Calendar integration and migration

**Rows:** ICAL-01, ICAL-02, ICAL-03, IMPORT-01, IMPORT-02, IMPORT-03.

Reference/native evidence to inspect: [submitted-time-rounding-audit.md](../../../docs/boardroom/submitted-time-rounding-audit.md), [dec8-reconciliation.json](../../../docs/boardroom/dec8-reconciliation.json), [archive-reconciliation.json](../../../docs/boardroom/archive-reconciliation.json), [calendar.test.js](../../../backend/test/calendar.test.js), [mrbs-import.test.js](../../../backend/test/mrbs-import.test.js).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| ICAL-01 | in progress | Finish actual calendar-client subscription/export interoperability, stable UID/sequence/series/exception/cancellation semantics, mapped versus untimed periods and current user/room revocation. Source report-key/public open-room mechanism needs an explicit native protected-feed mapping, not silent omission. | local work; deployment-specific evidence separately identified |
| ICAL-02 | in progress | Core UID/sequence/rerun/native-change protection exists. Finish source/native recurrence overrides, EXDATE/RDATE, owner/location/type/participant mapping, cancellation and changed-source resolution combinations with real files and atomic rollback. Imported-pattern translation remains shared BOOK-03 work. | local work; deployment-specific evidence separately identified |
| ICAL-03 | in progress | Core bounded plain/ZIP/gzip/bzip2 and strict allowlisted URL imports exist. Complete real compressed-source/encoding/redirect/error/nondefault-source comparisons and URL policy/permission regression. Security hardening is a disclosed stronger equivalent, not justification for omitting supported benign formats. | local work; deployment-specific evidence separately identified |
| IMPORT-01 | in progress | Finish source-change settings/custom/recurrence mapping and dry-run source/native comparison; current August/December snapshots prove structure with an unapproved synthetic owner surrogate only. Approved real owner reconciliation remains DEPLOY-02/AUTH-04 and cannot be claimed from zero conflicts. | local work; deployment-specific evidence separately identified |
| IMPORT-02 | in progress | Implement explicit changed-source reconciliation decisions rather than only unchanged rerun identity. Verify source deletes/moves/owner/rule changes, conflicts and concurrent native/import writes atomically; preserve source IDs/history and report exact unchanged/changed/rejected counts. | local work; deployment-specific evidence separately identified |
| IMPORT-03 | pending | Implement/report source custom/type/location/participant/inactive-owner options and unambiguous field-label/account reconciliation. Existing metadata/rounding mapping and strict envelopes are subsets; compare supported benign formats rather than dropping them for easier validation. | local work; deployment-specific evidence separately identified |

### 7 Notifications and mail

**Rows:** MAIL-01, MAIL-02, MAIL-03.

Reference/native evidence to inspect: [mail-workflow-readonly-audit.md](../../../docs/boardroom/mail-workflow-readonly-audit.md), [mail.js](../../../backend/src/booking/mail.js), [service.js](../../../backend/src/booking/service.js), [approvals.test.js](../../../backend/test/approvals.test.js).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| MAIL-01 | in progress | Implement configurable recipient classes including admin/area/room/old-room, actor suppression and explicit no-mail request authority. Qualify create/change/cancel/approve/reject/series recipients and private-safe subject/body under delayed delivery/current group changes; current owner/current-approver outbox only covers subsets. | local work; deployment-specific evidence separately identified |
| MAIL-02 | in progress | Replace generic report METHOD:PUBLISH attachments with event-appropriate REQUEST/CANCEL scheduling envelopes; omit attachments for correspondence such as more-info/remind. Finish working-time DST boundary/empty/all-days comparison, recipient-safe UID/sequence/organizer/attendee and received calendar-client tests. | local work; deployment-specific evidence separately identified |
| MAIL-03 | pending | Persist immutable event snapshots or deliberate documented coalescing; current worker rereads latest reservation and loses historical event title/state/note/actor. Add event/template/locale/HTML/recipient/opt-out/rate/retry ordering choices and native custom-Email receipt equivalent only after approved AUTH-04 mapping. | local work; deployment-specific evidence separately identified |

### 8 Authentication and role policy

**Rows:** AUTH-01, AUTH-03, AUTH-04, AUTH-05.

Reference/native evidence to inspect: [auth-session.md](../../../docs/review/phase-2/auth-session.md), [dec8-source-review.json](../../../docs/boardroom/dec8-source-review.json), [auth-sessions.test.js](../../../backend/test/auth-sessions.test.js), [groups-validation.test.js](../../../backend/test/groups-validation.test.js).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| AUTH-01 | in progress | Complete native/source account lifecycle, current session/logout/revocation and password-reset token expiry/reuse and delivered reset flow. Existing independent-login collision fix and reset navigation prove only subsets; administrator user/group workflow needs broader end-to-end coverage. | local work; deployment-specific evidence separately identified |
| AUTH-03 | pending | Inventory all pinned external auth/provisioning mechanisms and document accepted native equivalents, then implement/test applicable outcomes. Current deployment mechanism confirmation is external DEPLOY-01, but source inventory and local chosen-provider contract are independent work. | local work; deployment-specific evidence separately identified |
| AUTH-04 | blocked | Needs approved treatment of deployed anonymous/guest/external sessions, blank owners and custom Email receipt mapping into stable authenticated intranet identities. No automatic legacy email-to-account assignment or arbitrary relay is authorized. | external |
| AUTH-05 | in progress | Implement admin_must_obey, only-admin copy/on-behalf/multiroom/multiday/book/date choices, absolute min/max dates, fixed opening and configurable max simultaneous count/scope. Native preventSimultaneous boolean is not source max_simultaneous_bookings with area/global option. Verify current grants and editors explicitly. | local work; deployment-specific evidence separately identified |

### 9 Kiosks and wall displays

**Rows:** KIOSK-01, KIOSK-02, KIOSK-03, KIOSK-04.

Reference/native evidence to inspect: [kiosk-area-audit.md](../../../docs/boardroom/kiosk-area-audit.md), [display.test.js](../../../backend/test/display.test.js), [booking-http.test.js](../../../backend/test/booking-http.test.js), [README.md](../../../docs/review/phase-2/README.md).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| KIOSK-01 | in progress | Implement area overview with explicitly bounded included-room authority, admin provisioning/preview, local credential-free employee QR and operator exit/return mechanism. Verify QR decode/login/direct denial, room moves/revocation/mixed zones, after-close/overnight/period date handling, timeout/keyboard and nondefault source options. Do not widen existing room credential or minimal DTO. | local work; deployment-specific evidence separately identified |
| KIOSK-02 | verified | No new gap identified in minimal static room display/API scope. Retain absence of title/notes/organizer/owner fields in every status and direct response; new area/QR work must not weaken this verified boundary. | historically verified; affected regression only |
| KIOSK-03 | verified | No new gap identified in stable URL, pairing, rotation/revocation scope. Revalidate direct sibling-room attacks/current provisioning grants after new area-device work; never put pairing/device secrets in public stable URLs. | historically verified; affected regression only |
| KIOSK-04 | verified | No new gap identified in tested browser restart/offline/stale scope. Retain monotonic request freshness, visibility/resume fence and Unknown on failure. Physical-tablet/Safari/touch qualification remains a separately disclosed hardware/browser evidence need. | historically verified; affected regression only |

### 10 Integration, registration, locale and deployment

**Rows:** COMPARE-01, REG-01, REG-02, LOCALE-01, LOCALE-02, DEPLOY-01, DEPLOY-02, OPS-01.

Reference/native evidence to inspect: [registration-readonly-audit.md](../../../docs/boardroom/registration-readonly-audit.md), [accessibility-locale-readonly-audit.md](../../../docs/boardroom/accessibility-locale-readonly-audit.md), [baseline.json](../../../docs/boardroom/baseline.json), [dec8-source-review.json](../../../docs/boardroom/dec8-source-review.json), [dec8-reconciliation.json](../../../docs/boardroom/dec8-reconciliation.json).

| Row | Current matrix state | Exact remaining implementation or evidence | Dependency |
| --- | --- | --- | --- |
| COMPARE-01 | in progress | Run end-to-end comparisons for every unresolved setting/role/format, including disabled options. Existing pinned reference/runtime packets are individual subsets; map each new result to exact row and tested source bytes before closing it. | local work; deployment-specific evidence separately identified |
| REG-01 | in progress | Implement independent limit/open/close enables, zero/unlimited capacity, signed closing offsets, separate cancellation boundaries, delegate/target eligibility and current room/privacy checks. Native initial registration controls do not cover these source switches; run actual enabled-source and native registration fixtures. | local work; deployment-specific evidence separately identified |
| REG-02 | pending | Implement complete delegates/registrar/time roster, name visibility per staff/public/details context, cancellation authority and registration exports/email Copy. Test capacity races, current target-account/group access and private visibility; do not copy source owner-button/handler inconsistency. | local work; deployment-specific evidence separately identified |
| LOCALE-01 | in progress | UTC storage/area-local/DST packets are substantial. Complete nonexistent/ambiguous local input policy, folds/gaps/half-hour changes across repeats, edits, reports/imports/reminders, period/noon modes and mixed area timezones; retain disclosed source arithmetic defect corrections. | local work; deployment-specific evidence separately identified |
| LOCALE-02 | in progress | Implement locale resolution, translated employee/admin/report/notification/validation/aria vocabulary, metadata labels/plurals and full RTL path. English labels/browser date defaults are not parity. Qualify source language aliases/fallbacks, week formats and representative RTL/LTR desktop/mobile/export output. | local work; deployment-specific evidence separately identified |
| DEPLOY-01 | blocked | Needs authorized current source/config/version/extensions and infrastructure comparison against December8 snapshot and reported1.12.2. Historical Help/version and offline image do not establish current drift. This is an external dependency; no production writes required. | external |
| DEPLOY-02 | blocked | Needs confirmation the representative snapshot is current/suitable plus approved stable native owner mapping and reconciliation of every area/room/booking/series. December8:1 area,6 rooms,1533 entries,17 series;1550 owner records unmatched to seeded accounts,924 blank. Synthetic surrogate is unapproved and never an import plan for production. | external |
| OPS-01 | pending | Expand mechanism-by-mechanism native mapping for every applicable database/session/logger/CLI/cache/transport/multisite setting and qualify selected choices. Booking Node22.12+ versus deployed portalNode20.19.2 needs an approved runtime plan; production cutover remains separate. | local work; deployment-specific evidence separately identified |

## Evidence and closure rule

Use the row expected behaviour plus enabled/default-disabled settings as the acceptance contract. First reproduce the relevant pinned handler/UI behaviour with controlled fixtures, then exercise the equivalent native employee/admin/direct API path. Preserve source defects as disclosed differences rather than weakening native current-grant, privacy, history or atomicity requirements. A source helper run, unit test, screenshot, green build or neighboring verified row cannot independently close an entire broad row.

For the next integrated checkpoint, run TypeScript separately from Vite, all affected registered tests without skipped cases, the ten track acceptances and employee/admin/tablet screenshots. Recheck all 12 historically verified invariants after shared changes. Record exactly which commit was served; absent services are not evidence of either failure or success. Keep PR15 in draft and leave deployment/cutover separate.

## Exact external dependencies

Only DEPLOY-01, DEPLOY-02 and AUTH-04 are formally blocked in the current matrix. Needed evidence: a fresh authorized production source/configuration/extension comparison; representative snapshot suitability/currentness; approved stable-account mapping for legacy/blank/anonymous owners and custom Email receipts. An approved test mailbox/calendar client and physical tablet/alternate-browser access are additional delivery/device sign-off evidence needs, not reasons to stop independent local implementation. Never apply the synthetic migration surrogate or import passwords.
