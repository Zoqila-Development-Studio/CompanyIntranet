# CompanyIntranet delivery checklist

Last reviewed: 2026-12-21. The goal remains **active**. The user-authorized Phase 1/Excalidraw release is deployed to the portal; booking, MRBS import/cutover and feature-PR merges remain excluded. All three PRs are open drafts and unmerged. A temporary local integration worktree combines the features for verification. Existing untracked local files and runtime PID changes remain preserved. The detailed [MRBS matrix](boardroom/PARITY.md) remains the full Phase 2 backlog.

| Condition | Current evidence | Status / next action |
|---|---|---|
| Correct separate branches and Phase 1 base | Draft [Phase 1 PR #17](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/17), [Phase 2 PR #15](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/15), [Phase 3 PR #16](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/16). Phase 2 and 3 independently include Phase 1's theme fix. | Implemented; recheck branch/draft state before final delivery. |
| Phase 1 approved centred sign-in and Quick Access interface | [Phase 1 screenshots/results](review/phase-1/README.md); configured company logo, admin theme and saved user overrides verified. Desktop/mobile, keyboard/focus and repeated browser captures; shared semantic contrast and dark surfaces corrected; 28 supplied presets and real profile/admin theme workflows pass. | Available-environment checks pass. |
| Phase 1 existing authentication, resources/search, news, notifications, profile/admin workflows | Phase 1 review report, separate TypeScript/build checks, role-specific local browser smoke checks. | Local checks pass; actual password-reset email delivery remains unverified because local SMTP is not configured. |
| Phase 2 complete pinned product/settings audit and full native parity | [Pinned baseline](boardroom/baseline.json), 417 default/sample assignments in upstream-settings.json, [capability matrix](boardroom/PARITY.md), source and local MRBS runtime comparisons. | Incomplete. Continue every pending/in-progress matrix row; inventory/code alone is not verification. |
| Phase 2 administrator management and employee day/week/mobile workflows | [Phase 2 review report](review/phase-2/README.md), API/browser screenshots, register/policy/approval/calendar-import batches. Room setup, approvals and reports are native sections under Admin Panel → Boardroom; employee navigation retains Availability and My Bookings. | Full-horizon future review, timezone-safe room moves and history-safe empty deletion pass (ADMIN-13); custom room fields and reviewed period-history remapping also have verified rows. Remaining policy, period import, reporting, registration, localisation and calendar presentation parity stays open in the matrix. |
| Phase 2 permissions/private visibility and booking integrity | MariaDB tests cover current users/groups, direct APIs, private details/search/exports, atomic simultaneous singles/series/edits/approvals/imports/closures/bulk actions and adjacency. Mixed-owner series checks and schedule-preserving detail edits pass, including cohort revision races and current group removal (158 booking groups in the latest combined 167-pass suite). | Tested cases pass; complete matrix scope and end-to-end cross-setting comparisons remain. |
| Phase 2 paired wall tablets | Static room shell, stable URL, room credential separation/revocation, minimal API, stale/cached/offline handling, fullscreen, portrait/landscape and actual browser-process restart evidence in review/phase-2. | Dedicated room display lifecycle verified in Chromium. MRBS area kiosk/QR parity remains open. Physical tablet/Safari qualification is unavailable. |
| Phase 2 representative migration rehearsal | [December 8 reconciliation](boardroom/dec8-reconciliation.json): 1 area, 6 rooms, 1,533 bookings, 17 series, zero errors/conflicts under a synthetic local surrogate, zero native reservation writes. August rehearsal remains separately documented. | Real stable owners and anonymous/Email ownership rule remain unresolved (DEPLOY-02/AUTH-04); 924 entries have blank account owners. Never apply the surrogate. Confirm snapshot suitability/current drift before cutover. |
| Current production MRBS identity/settings/account mechanisms | Live Help and verified December 8 backup identify 1.12.2; [source/config review](boardroom/dec8-source-review.json) inventories four local changes and fifteen nonsecret overrides. Backup copied/read via read-only filesystem tools; source PHP/config never executed. | Need confirmation of post-snapshot drift/current deployment and approved owner/anonymous mapping. The custom Email receipt mechanism is explicit MAIL-03 work. Native development continues independently. |
| Phase 2 runtime qualification | Current maintained sanitizer requires Node 22.12+; engine/setup instructions are explicit, and installer rejects an older existing runtime. The combined source passes 167 backend groups (158 booking, 7 Whiteboards, 2 authentication/group validation) on checksum-verified Node 22.12. See review/integration/booking-defaults-checkpoint.md for the latest combined checks. | Local minimum-runtime checks pass. Portal Node 20.19.2 is now verified and does not meet the booking minimum; booking deployment requires a separate runtime decision. No production runtime upgrade performed. |
| Phase 3 editor/library/navigation and owner-only persistence | [Draft PR #16](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/16) contains Excalidraw 0.18.0, self-hosted assets, library/editor screenshots and docs/review/phase-3 evidence on its branch. | Local implementation and available checks pass. |
| Phase 3 cross-browser reopen, files/ownership, autosave/retry/revisions, duplication/deletion, import/export | Seven Whiteboard API groups plus the independent-session group, sixteen browser checks, fresh Edge reopen after sign-out, slow/failing writes, concurrent editing, separate-copy recovery, private file denial including admins, .excalidraw round trip and PNG. Separate TypeScript/build pass. | Verified in available Chromium/Edge environments; physical tablet/stylus and Safari unavailable; Firefox attempt was inconclusive. |
| Temporary integration of all three feature branches | [Latest combined checkpoint](review/integration/booking-defaults-checkpoint.md): runtime 1d1ec13 includes booking 1eb9443, Phase 1 99bed94 and released Whiteboards a0e43c5; 167 backend groups, 24 models, separate TypeScript/Vite and 44 current browser flows. | Available-environment coexistence checks pass; full parity and device/production dependencies remain open. |
| Final review artifacts and zero unresolved gate | Three draft PRs and phase screenshots/results exist. Full MRBS matrix still contains unfinished rows. | Not complete. Refresh PR descriptions/results, audit every completion condition against current evidence, and leave PR #15 draft until all parity rows are verified. |

External evidence needed: confirm current production has not drifted from the
December 8 source/config/export or provide the newer differences; approve stable
native owners and the anonymous/Email mapping (924 entries have blank create_by);
qualify production runtime/SMTP and actual devices. These dependencies do not stop
independent native implementation or local comparisons.

## December 14 steering and active batch

- The user explicitly requires the native booking calendars to follow the look and feel of the installed `http://boardroom.darlingromery.com/`. Read-only local-browser inspection succeeded. Private day/week/month captures remain under `tmp/`; staff booking text is not copied into public evidence. The live desktop uses a time-by-room day timetable, time-by-day week timetable, Sunday-first month cells, two mini calendars, compact previous/Today/next and Day/Week/Month controls, banded slots and a booking-type legend. Implement this presentation inside the Phase 1 intranet shell; an agenda alone does not satisfy the request.
- Typed custom room metadata is implemented with six passing field test groups, two SQL-converter regressions, separate TypeScript/build checks and a 118-test full-suite checkpoint. ADMIN-15 is now verified for typed field controls/data/access after 16 native browser checks, 8 repeated frames and 5 extended pinned runtime comparisons. Per-language labels stay explicitly open in LOCALE-02. See review/phase-2/room-fields-verified.md.
- The user separately authorized Phase 1 plus Excalidraw deployment, completed after correcting SSH access. Phase 3 release a0e43c5 preserves production dependencies/branding/environments, includes the session fix and HTTP image fallback, runs only the additive Whiteboards migration, and passes live health/static/anonymous-access checks. See the Phase 3 branch's production-deployment.md. Authenticated production account workflows remain unverified. Booking and MRBS cutover are not deployed.

## Native MRBS calendar presentation checkpoint

The installed Day/Week/Month layouts are implemented with 18 browser checks, eight edge checks (also rerun with the saved Dark Professional theme), six freshness/failure regressions, five time-model tests and eight final screenshot loops. Separate TypeScript/build pass. See [calendar review](review/phase-2/calendar-grid.md). CAL-01 and CAL-04 remain in progress; CAL-05 range selection/resizing was pending at that presentation checkpoint and is now in progress with the time-axis gesture evidence below. The full parity gate remains open. A parallel local screenshot-login failure exposed a suspected existing same-second JWT/session collision; AUTH-01 records the required deterministic reproduction/fix. That initial SSH blocker was subsequently resolved for the separately authorized Phase 1/Whiteboards release; booking remains undeployed.

The suspected parallel-login failure was reproduced deterministically (HTTP 500/200). The independent-session correction now passes its HTTP/MariaDB regression on both feature branches; see review/phase-2/auth-session.md. AUTH-01 stays in progress for its remaining session/reset/account/source scope. The final Phase 3 release a0e43c5 subsequently deployed with preserved company logos, only the additive Whiteboards table and no booking files. Production health and read-only checks pass; authenticated application flows are not claimed.

## Released-source coexistence and room-field qualification

The preceding combined source 87591a1 passed 126 backend groups and 62 UI flows with TypeScript and Vite checked separately. All three PR draft/unmerged states were revalidated. ADMIN-15 now has six native API groups, sixteen fresh browser checks, eight repeated desktop/tablet captures and five real pinned comparisons covering the documented types plus date/time/large-integer extensions. Locale-specific labels are explicitly left in LOCALE-02. At that checkpoint the matrix had 58 capabilities, 11 verified, 33 in progress, 11 pending, 3 blocked (47 unresolved); the completion gate remains false.

Continue CAL-05 cross-axis/period/orientation gesture parity and CAL-04 calendar state/presentation settings, followed by the remaining policy/report/registration/mail/localisation/import/authentication rows. The three external blocked rows still need current MRBS drift evidence and approved stable owner/anonymous/custom-Email mapping. The newly known portal Node 20 runtime is recorded explicitly; booking's Node 22.12 minimum remains enforced.

Local previews are running at http://localhost:5189 (combined) and http://localhost:5188 (booking). Both APIs now load the independent-session fix. Six additional health/session and browser-profile watcher checks pass after fixing the local temporary-directory exclusions. These probes made no production requests.

## Calendar gestures and latest coexistence checkpoint

Booking source 9be8991 implements time-mode mouse/pen range creation across rooms or days, real top/bottom occurrence resizing, slot snapping and neighbor clamping, current revision/group checks, visible pending/failure states and keyboard one-slot changes. Employee repeat policy is enforced server-side for previews and single/batch writes; editor alone grants no bypass. A malformed membership harness request exposed an existing SQL validation omission, fixed separately in 264d7f6 with an administrator-only HTTP regression. See [native gesture review](review/phase-2/calendar-gestures.md).

All 122 standalone backend groups pass (120 booking, two authentication/group validation), along with nine time-model tests and separate TypeScript/Vite. Eighteen gesture browser flows pass under both the company palette and saved Dark Professional; grid/edge/freshness regressions pass (18/8/6). Five real pinned MRBS browser comparisons and eight repeated Chromium/Edge desktop/tablet frames provide source/visual evidence. Original preferences are restored and owned synthetic fixture areas restricted without removing history.

Temporary integration source 61aedcf combines these runtime changes with Phase 1 99bed94 and released Whiteboards a0e43c5. Separate TypeScript and Vite pass; all 129 backend groups and all 80 browser flows pass, including fresh Edge drawing reopen, owner-only boards, resource/news/notifications/profile/admin coexistence and current membership/revision failures during gestures. Runtime hashes match the booking branch. See [combined evidence](review/integration/calendar-gestures-checkpoint.md).

The matrix remains open: 58 capabilities, 11 verified, 35 in progress, nine pending, three blocked (47 unresolved). CAL-05 and AUTH-05 moved to in progress, not verified. Remaining gesture scope includes cross-room/day/corner resizing, period-mode and orientation/scale/role-setting comparisons. Continue those and calendar settings, then the other policy/report/registration/mail/localisation/import/authentication items. DEPLOY-01/02 and AUTH-04 still need exact current MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email evidence. The production portal was only checked read-only during this batch (frontend/API HTTP 200, database connected); no new release, booking deployment, import or feature PR merge ran.

## Boardroom Admin Panel and calendar preferences checkpoint

Booking af70ee8 moves room/area/policy/kiosk setup, approval management and reports into Admin Panel → Boardroom; employee navigation retains Availability and My Bookings. Standard users enter only the scoped booking shell. Current grants still control reports, details and management, including zero-room editor direct links and same-session group removal. Revision-checked audited calendar configuration, owner-only remembered choices and nondefault MRBS display options are implemented. The local minimum Node runtime now builds with the existing Tailwind configuration expressed as a native ES module.

All 128 standalone backend groups, 12 models, 18 settings flows, 11 administration flows, 10 pinned MRBS comparisons, eight repeated Chromium/Edge frames and three read-only settings layout checks pass. Separate TypeScript/Vite pass. Temporary integration bb6580e passes 135 backend groups and 75 browser flows with separate TypeScript/Vite; it preserves Phase 1/Whiteboards navigation, private report visibility, owner-only drawings and explicit current room access. See [native evidence](review/phase-2/calendar-settings-and-admin.md) and [combined checkpoint](review/integration/calendar-settings-checkpoint.md).

The gate is still open: 58 rows, 11 verified, 35 in progress, nine pending, three blocked (47 unresolved). CAL-04 remains in progress; DataTables state_save is explicitly distinguished from native calendar owner preferences. Continue alternate calendar orientation/per-area presentation and remaining cross-axis/period gestures, then the other policy/report/registration/mail/localisation/import/authentication rows. DEPLOY-01/02 and AUTH-04 still need current live drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. Production booking/cutover remains excluded; all PRs remain draft and unmerged.

## Calendar orientation and labels checkpoint

Booking runtime 142f3b4 adds area-specific time-across-the-top Day/single-room Week, new-area-only global orientation defaults, slot end labels and repeated row/column labels. The existing traditional layout remains the default. Both axes share authorised lanes, actual UTC interval geometry and room-locked writes. Horizontal pointer/keyboard range and resize controls retain revision, adjacency, pending/failure and private Busy behaviour. Changing the axis during an active gesture cancels stale coordinates rather than opening a replacement selection. MRBS source All-room Week/Month repeats two header rows; the native matrix repeats its consolidated weekday/date heading. Single-room Month ignores these header-repeat settings in both applications.

All 130 standalone backend groups, 12 models, 21 native browser flows per company/saved-dark theme, 13 pinned MRBS browser comparisons and 16 repeated desktop/tablet Chromium/Edge frames pass. Traditional 18 grid, 18 gesture, eight edge and six freshness checks pass. The edge harness now explicitly selects Day after another suite saved Week; the observed initial assertion was diagnosed and all eight rerun successfully. TypeScript and Vite run separately. See [native/source evidence](review/phase-2/calendar-orientation.md).

Combined runtime 742f202 passes all 137 backend groups, 12 models, separate TypeScript/Vite and 50 browser checks (21 orientation, 15 shared navigation/permissions, 14 workspace). The workspace test navigates from a saved Excalidraw drawing to the horizontal calendar in the same page while the editor CSS stays loaded, then reaches the Boardroom Admin category and owner-only library. See [coexistence evidence](review/integration/calendar-orientation-checkpoint.md). No booking deployment, import/cutover or feature-PR merge occurred.

The gate stays open: 58 rows, 11 verified, 35 in progress, nine pending, three blocked (47 unresolved). CAL-04/05 remain in progress. Continue named-period and cross-room/day/corner gestures, extreme-resolution/DST scale and remaining month/Year/detail/clipping/autoscroll settings, then policy/report/registration/mail/localisation/import/authentication rows. DEPLOY-01/02 and AUTH-04 still need current MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. Actual SMTP delivery and physical tablet/stylus/Safari remain unverified. All three PRs remain open drafts and unmerged.

## Named-period booking and current review checkpoint

Booking 9bc8648 implements native named scheduling units with optional separate clock mappings; 8a18c29 protects existing indices/history and shows period names in future reviews. Areas/rooms expose structured controls in **Admin Panel → Boardroom → Room setup**. Employee booking navigation remains Availability and My Bookings, with the scoped administration entry for authorised users. Both orientations, pointer/keyboard unit actions, private Busy visibility, period duration/notice policies, reports/mail, source import and paired displays are covered in the [native/source report](review/phase-2/calendar-periods.md). Untimed displays retain room/time/reserved units but never claim Available.

Current isolated booking passes **150 backend groups**, **18 models**, separate TypeScript/Vite, **22 period flows per company/saved Dark Professional palette**, **71 clock regressions**, four inherited-policy draft checks and 16 repeated Chromium/Edge desktop/tablet frames. Fourteen actual pinned MRBS runtime comparisons pass; source configuration is restored exactly. The retained employee-grid frames qualify unchanged calendar code from 9bc8648; current guarded dark/combined runs and a read-only scrolled capture verify the follow-up history/future-review changes. These are local evidence, not production or physical-device qualification.

Combined b0fad1a passes **157 backend groups** (148 booking, seven Whiteboards, two auth/group checks), **18 models**, separate TypeScript/Vite and **51 browser flows** (22 periods, 15 navigation/permissions, 14 workspace). A saved Excalidraw drawing navigates to a horizontal period calendar in the same SPA page while editor CSS remains loaded, then reaches Boardroom administration and the personal library. The detailed editor suite retains earlier unchanged-source evidence; it was not rerun in this batch. See the [combined checkpoint](review/integration/calendar-periods-checkpoint.md). Latest qualified local previews: **http://localhost:5189** combined and **http://localhost:5190** booking-only. The older 5188 backend has not been qualified for this period checkpoint.

The pinned INSTALL.md audit adds **ADMIN-16**: source deployments manually adjust entry/repeat/end-date indices when periods are inserted/reordered. Native history guards now prevent unsafe transitions and permit append-only changes, compatible moves and clock-map updates; a reviewed atomic preview/apply/remap workflow is still required. **First next action: implement and verify that workflow**, including series/exceptions, conflicts, current grants/revisions and rollback. Do not treat rejection alone as parity. Continue period default-duration/all-day settings, policy/quota combinations, period-aware calendar imports and optional gap bridging, then all other unresolved presentation/policy/report/registration/mail/localisation/authentication rows. CAL-03 also needs continuous keyboard-focus qualification after replacement reservation IDs, plus full printable/accessibility evidence.

The gate remains false: **59 capabilities, 11 verified, 36 in progress, nine pending, three blocked (48 unresolved)**. DEPLOY-01/02 and AUTH-04 still require current MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. SMTP delivery, physical tablet/stylus/Safari/Firefox and authenticated production workflows remain unverified. All feature PRs remain open drafts and unmerged. No booking deployment, source password import, production data import or MRBS cutover occurred; production remains on the separately authorised Phase 1/Whiteboards release.

## Reviewed period-history changes verified

Booking **2cd94bb** implements ADMIN-16's full native reviewed remapping path; **072944c** adds native date-control dark styling and a saved-theme harness. Admin Panel → Boardroom → Room setup now previews all affected rooms, retained history and repeat anchors; supports name suggestions and explicit choices; binds settings/history/anchors/choices to a fresh review; and applies settings, coordinates, revisions, anchors and audit atomically under the shared locks. Conflicts list dates; stale saves retain drafts and refresh future review. Current group management/removal, pending approvals, maintenance, private visibility, source identities, recurrence exceptions and post-write rollback pass. [Native/source report](review/phase-2/period-remap.md).

Four actual pinned MRBS comparisons exercise the documented entry/repeat/end-date adjustment and reopen real occurrence/series forms. Source fixtures are removed and configuration is unchanged. The final isolated native source passes **157 backend groups**, the combined core **164** (155 booking, seven Whiteboards, two auth/group groups), with no failures/skips. Both final styling sources pass separate TypeScript and Vite plus **18 models**. Eight native browser checks, four history-pagination checks, four actual saved-dark checks (14.48:1 selector contrast and visible native date icons) and eight repeated Chromium/Edge desktop/tablet frames pass. The pagination case verifies choices survive reviewing more than ten history records. Original limits are unchanged; an exhausted local review API was restarted only after its rate-limit response was verified.

Combined core **91bbe3f**, styling **c3d7e32**, passes **36 current browser flows**: seven remap, 15 navigation/permissions and 14 workspace. A saved Excalidraw drawing still navigates to a horizontal period calendar with its editor CSS loaded. Earlier complete editor and employee-period UI runs retain unchanged-source evidence; they were not rerun in full in this batch. [Combined evidence](review/integration/period-remap-checkpoint.md). Latest qualified previews remain **http://localhost:5189** (combined) and **http://localhost:5190** (booking-only).

**ADMIN-16 is verified. The gate is still false: 59 rows, 12 verified, 35 in progress, nine pending, three blocked (47 unresolved).** First next independent action: implement and compare remaining named-period default-duration/all-day controls and new-area defaults from ADMIN-02/CAL-04; continue period-aware calendar imports/gap handling, complete calendar gestures/presentation/keyboard/print qualification and every remaining policy/report/registration/mail/localisation/import/authentication row. Keep CAL-03 pending until continuous focus after replacement IDs and the complete accessible/print workflow are verified. DEPLOY-01/02 and AUTH-04 still require current MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. Actual SMTP, physical devices/Safari/Firefox and authenticated production workflows remain unverified. All feature PRs stay draft/unmerged; production remains the separately authorised Phase 1/Whiteboards release. No booking deployment, production import or cutover occurred.

## Booking defaults and All Day checkpoint — December 15

Booking **1eb9443** implements stored clock-duration/All Day preferences, global period default length and copied new-area scheduling/policy defaults. Structured and staged advanced controls are under **Admin Panel → Boardroom → Room setup**. Existing policies remain unchanged when defaults change; new forms respect current bounds/duration, clicked starts and explicit dragged ranges. All Day handles full named-period and overnight days, editable first/last dates and restoring the previous range. Invalid advanced JSON preserves the draft and blocks stale saves. [Native/source evidence](review/phase-2/booking-defaults.md).

Ten actual pinned MRBS comparisons confirm configuration scope, default caps, explicit selections and All Day behaviour. One source defect mixes seconds with period counts; the native equivalent consistently uses period units and documents the difference. The current native suite passes **160 backend groups**, combined **167** (158 booking, seven Whiteboards, two authentication/group checks), no failures/skips. Separate TypeScript/Vite and **24 models** pass in both trees. **15 flows per company/saved-dark palette**, **16 repeated frames**, **71 calendar regressions** and **44 combined browser flows** pass. Current source identities and evidence are in the [combined checkpoint](review/integration/booking-defaults-checkpoint.md). Detailed unchanged Whiteboards behaviour retains prior evidence rather than a new full-suite claim.

Interrupted processes were confirmed absent before restoring the isolated review database/API/frontend services. Repeated browser runs hit the unchanged 1,000-request limit; failed attempts are not counted. Owned interrupted fixtures were restricted, actors deactivated and the original configuration restored from its exact preceding audit revision. The orientation runner now persists its original configuration privately and reports cleanup/restoration. Automatic approval review rejected stopping the local API; it was left running while the limit reset. No production service restart or rate-limit increase ran. Qualified previews remain **http://localhost:5189** combined and **http://localhost:5190** booking-only.

The December 8 **1.12.2** representative export dry run again reconciles **1 area, 6 rooms, 1,533 bookings, 17 series**, zero structural/conflict errors and **zero reservation writes** under a synthetic local surrogate. Clock defaults map as 60 minutes/All Day false. All 1,550 entry/series owner records remain unmatched to real stable users. No account/password data was imported; the surrogate must never be applied.

The gate remains **59 capabilities: 12 verified, 35 in progress, nine pending, three blocked (47 unresolved)**. ADMIN-02/CAL-04 remain in progress. **Next independent action: implement and verify MRBS force_resolution**, a global override of stored area resolution distinct from native slot-alignment enforcement. Then continue period-aware calendar imports/gap bridging, calendar presentation/gestures and role-policy combinations, and all remaining policy/report/registration/mail/localisation/authentication/import rows. CAL-03 still requires continuous keyboard focus after replacement IDs and full print/accessibility evidence. DEPLOY-01/02 and AUTH-04 need current MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. SMTP, physical hardware/Safari/Firefox and authenticated production workflows remain unverified. All feature PRs remain draft/unmerged; production stays on its separately authorised Phase 1/Whiteboards release. No booking deployment, production runtime change, import or cutover occurred.

## Global resolution source comparison underway

The next independent batch now has **twelve actual pinned MRBS comparisons**: [source audit and observations](boardroom/resolution-override-audit.md). The stopped local source containers were inspected and started without changing production. Four owned areas and a real form-created reservation prove global override on/off behaviour, unchanged SQL, period exclusion, rounded new defaults and administrator presentation. Existing clock/overnight calendars can disagree with their own booking forms about the closing boundary; an existing 09:00–10:30 reservation's edit form can display 09:00–09:20 while SQL is unchanged. Invalid global default hours fail before login. Original source configuration is restored exactly and fixtures removed.

These checks establish the reference, not native implementation or parity closure. ADMIN-02 remains in progress, with source unconditional write rounding versus native rejection now explicit. Continue the single effective scheduling model, preserved raw policy and confirmed intervals, current permissions and shared-lock configuration/write races; then qualify source/native off-grid writes, approvals/imports and combined UI. The gate remains 59/12 verified/47 unresolved; all feature PRs stay draft. Existing native 160/combined 167 backend and build/browser evidence is unchanged because this follow-up changes documentation only.


## Parallel MRBS resolution, reports and reference checkpoint

The requested parallel tracks preserved existing local work. The read-only comparison agent completed **24 report/registration/default-print comparisons** and **19 calendar comparisons** against pinned MRBS 1.13.2 without changing source configuration or booking data. The implementation agent used an isolated reports branch/worktree. The verification agent used separate allowlisted local databases. Shared transaction, schema and permission changes remained with the lead; this batch adds no migration.

Booking **915d0b8/9c71166** implements the global shared-clock resolution while preserving raw policies and confirmed/pending UTC intervals. A single effective model fixes the reference's form/calendar closing inconsistencies. Native evidence includes **172 full regression checks** before the final defensive guard, **15 focused checks** covering that guard, **28 models** across the calendar and new resolution suites, ten browser flows per company/saved Dark Professional palette and sixteen repeated frames. Browser API 915d0b8 and later guard 9c71166 are distinguished explicitly in the [resolution evidence](review/phase-2/resolution-verification.md). Four additional ordinary source-handler checks qualify outward rounding; native submitted-time equivalence remains open.

Booking **7892c86** integrates configurable grouped reports into **Admin Panel → Boardroom → Reports**, retaining private-safe exports and calendar subscriptions. It removes the duplicate calendar date/view and unrelated register/summary from Reports, and invalidates cached or pending output when current room permissions change. The isolated implementation has nineteen backend groups, fourteen actual component UI checks and sixteen repeated frames; a focused Edge follow-up classifies the temporary harness favicon noise. Main SPA privacy/cache acceptance is a separate ongoing check. [Report evidence and remaining scope](review/phase-2/reports-parity.md).

Combined **c6883ccf21779aee54289612684b4f346751d425** passes **191/191 backend tests**: 182 booking, seven Whiteboards and two authentication/group checks, with zero failures/skips/cancellations/TODOs. All three migrations pass only against the dedicated empty local acceptance database; source/test fingerprints remain unchanged. Native TypeScript and Vite and combined TypeScript and Vite run separately; both trees pass **28 models**. [Independent backend acceptance](review/integration/parallel-booking-acceptance.md), [build records](review/phase-2/parallel-builds/parallel-build-checks.json). The combined source retains the previously approved Phase 1/Whiteboards runtime; independently added work in the Phase 3 checkout is preserved and is not claimed as newly verified here.

The gate remains **59 capabilities: 12 verified, 36 in progress, eight pending, three blocked (47 unresolved)**. REPORT-04 moves from pending to in progress, with typed custom filters, complete DataTables presentation/state and independent format/source options still open. Actual source calendar evidence identifies Year occupancy geometry/thresholds, Month presentation/scrolling, all-room drill-down and corner/cross-axis changes as independent implementation work. The next isolated agent batch targets Year fidelity; lead-owned settings are prepared separately before integration. Source refresh losing keyboard focus is a documented defect to improve, not reproduce. CAL-03 and the complete keyboard/print gate remain open.

DEPLOY-01/02 and AUTH-04 still require current production MRBS drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping. Actual SMTP, physical devices and remaining browser/deployment mechanisms are unverified. Feature PRs stay draft and unmerged. No booking deployment, production runtime change, source password import, production reservation import or MRBS cutover ran.


## Parallel acceptance and read-only kiosk/import follow-up

The final actual combined application at **c6883cc** passes **44 browser flows**: fourteen Admin Panel/report checks, fifteen navigation/permission checks and fifteen workspace checks. These include retained reserved times with Busy after details-group removal, rejection of delayed private responses, report failure/retry, saved user theme/keyboard controls and Excalidraw to the actual Boardroom reports in the same page. All three qualifying runners exit zero. Owned fixture cleanup is confirmed and configuration is unchanged. [Exact commit, commands, results and twelve captures](review/integration/parallel-admin-browser.md). These qualify that combined source, not later independently edited Whiteboards code.

The read-only reference track also packages [submitted-time and import semantics](boardroom/submitted-time-rounding-audit.md): eleven actual pure PHP helper observations, three actual read-only import-form checks and source/version review, separate from the earlier four source-handler writes. It records source signed-negative/fold rounding defects, import identity limitations and source/native differences that must remain explicit. Historical migration must preserve materialized UTC values. No new reference/native records or production data were changed by this pass.

[KIOSK-01 now has twenty actual pinned runtime comparisons](boardroom/kiosk-area-audit.md), including room/area layouts, normal employee QR target, exit-password/timeouts and session reload. Session-only changes leave source configuration unchanged. No current Busy/private fixture was available, and generated refresh settings are not a five-minute offline test. Native area overview, explicit bounded room provisioning, QR and operator exit remain implementation work; the existing verified minimal room DTO, credential scope and stale/restart protections must remain stronger than source query-based pinning.

The gate remains **59 capabilities: 12 verified, 36 in progress, eight pending, three blocked (47 unresolved)**. No broad capability is newly verified by these partial comparisons. Independent Year occupancy implementation and lead-owned outward slot normalization are in isolated branches and are not counted as integrated or fully qualified yet. All feature PRs remain draft/unmerged; production is unchanged.


## Integrated Year occupancy and submitted-time checkpoint

Phase2 **b608b85** integrates source-style single/all-room Year occupancy, audited slot-threshold administration, both navigation controls, saved/configured Year retention, mobile agenda and correct overnight query tails. [Year review](review/phase-2/calendar-year.md) has21 actual native flows,36 models and16 repeated Chromium/Edge company/saved-dark desktop/tablet frames. [Twelve additional actual controls checks](review/phase-2/year-navigation-acceptance.md) qualify selected-room threshold scope, zero/max limits, saved/current/mobile Year, unchanged My Bookings navigation and the effective December31 overnight booking that requires fetching January1. Incoming URL selection and wider Week/Month/print/gesture options remain open.

The same batch adds explicit free/round/strict submitted-clock policies and visible reserved-start/end previews. Changed clock reservations normalize before limits, quotas, overlap checks and atomic writes; existing schedules/history and approvals retain confirmed instants. Migrated MRBS areas map future entry policy to rounding, without rounding historical SQL/JSON reservations. [Independent backend acceptance](review/phase-2/slot-rounding-native.md) passes207 registered booking groups and12 independent groups. It found and retained the initial recurring-first-fold failure, then qualified the explicit-offset fix at **b045c43**. [Actual form acceptance](review/phase-2/slot-rounding-browser.md) passes five grouped checks and four inspected company/dark desktop/phone frames, including keyboard preview and failed-save retry. Physical hardware and other browser engines remain separate qualification.

Combined **fc14fef** passes **218/218 backend groups**:209 booking, seven Whiteboards and two authentication/group checks, no failures/skips/cancellations/TODOs. All three migrations run on a new dedicated local database. [Exact commands, runtime versions, hashes and results](review/integration/year-rounding-acceptance.md). The temporary integration package conflict was resolved to retain all booking/Whiteboards commands and the existing newer Whiteboards multer dependency. Separate TypeScript, production Vite and **42 calendar models** pass in both native and combined trees. [Build records](review/phase-2/year-rounding-builds/manifest.json). New combined browser coexistence checks are running on separate local services; prior44-flow evidence at c6883cc remains tied to that earlier source.

Further read-only source tracks package [27 registration form/helper observations](boardroom/registration-readonly-audit.md) and [twenty report client/state/export comparisons](boardroom/report-client-state-audit.md). They reveal concrete local implementation work, not external blockers. Source detailed reports reset state; shared room tables persist browser-local state. Filtered report bulk deletion remains explicit ADMIN-10 scope, and admin email-address copying remains REPORT-04 scope. Client table search/paging/sort/reordering and fresh authorised filtered exports are now an isolated agent implementation batch; lead-owned quota interval fidelity is next.

The matrix remains **59 capabilities:12 verified,36 in progress,eight pending,three blocked(47 unresolved)**. No entire broad row is newly verified from partial batches. DEPLOY-01/02 and AUTH-04 still require current source/configuration drift and approved stable owner/anonymous/custom-Email reconciliation. Source-only fixtures and nondefault policies, SMTP delivery, physical tablet/stylus and broader browser qualification remain open. Preserve all existing work; keep every feature PR draft/unmerged and leave production/cutover unchanged.


## Policy/quota comparison and next isolated batches

The read-only comparison track adds [54 actual upstream policy/quota helper and SELECT cases plus seven unsaved policy-form checks](boardroom/policy-quota-readonly-audit.md). The adapter permits SELECT only inside a READ ONLY transaction and rolls back; the role classifier is an explicit stub, so these are arithmetic/query and form comparisons, not actual authenticated source writes. Three helper/query blocks are byte-identical to the reported production 1.12.2 tag. A separate [six-case smart-search comparison](review/phase-2/report-smart-search-readonly/README.md) supplements the report-client reference packet.

The implementation agent continues source-style report search, paging, column order/visibility and fresh filtered exports in an isolated worktree. The lead's separate quota candidate corrects overlapping civil intervals, clipped durations, configured week starts, ongoing future use, enabled zero/second precision and separate exemptions, retaining the shared transaction locks. Its initial registered backend run passes 227 checks; additional focused timezone/status and structured Admin Panel checks are in progress. Neither isolated batch is counted as integrated or fully verified here. Combined Year/rounding browser acceptance remains tied to fc14fef, with the final screenshot loop pending; its preliminary phone overflow was a resize-animation timing assertion, resolved without a product change.

The matrix remains **59 capabilities: 12 verified, 36 in progress, eight pending, three blocked (47 unresolved)**. No broad row is closed from source/code evidence alone. Current production drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping remain DEPLOY-01/02 and AUTH-04. All feature PRs remain draft and unmerged; production is unchanged.


The follow-on [read-only mail packet](boardroom/mail-workflow-readonly-audit.md) adds 19 actual recipient/body/queue/calendar helper checks and three actual MIME compositions behind a disabled transport seam. No email, database write or configuration change occurred. It identifies actionable native gaps in event-time snapshots/decision reasons, old/new recipient classes, per-series scheduling envelopes, REQUEST/CANCEL attachments, correspondence and actor/template preferences. Actual SMTP/calendar-client and deployment-specific Email mapping remain unverified. MAIL-01/02/03 retain their existing statuses; source-only evidence does not close them.


## Civil quota integration and independently verified series fix

Phase2 now integrates overlapping civil day/week/month/year/future quotas, clipped elapsed durations, configured week starts, independent count/time type exemptions, enabled zero and second precision, with structured Admin Panel controls. The global/area/room transaction lock order is retained. An independent preserved-series metadata test found a real exemption-to-charged-type bypass; the lead fixed it using each planned occurrence's own type before preview/write. The original failing run remains in the evidence.

[Native quota checkpoint](review/phase-2/quota-native.md):232 registered backend checks pass at c8e97f7 with no skips, plus15 independent checks at8ec83c9, including area/global races, current group removal, private payload fences, DST and preserved mixed-type cohorts. Seven actual UI checks at5637d17 cover failed-save/retry, exact90-second limits and saved-dark desktop/phone controls; the service fix is separately qualified and the unchanged UI source boundary is explicit. Repeated quota screenshot loops are a separate final visual check. [Arithmetic differential](review/phase-2/quota-source-differential.md) has64 matches and one deliberate period-clock divergence across65 cases,68 decisions and81 windows, with zero unexpected mismatches.

[Combined fc14fef acceptance](review/integration/year-rounding-browser.md) now has16 actual workspace flows and16 repeated company/dark desktop/phone frames, including saved Excalidraw, Year drilldowns, actual reports, detail-group removal, rounded failed-save retry and editor-role denial. Sixteen Edge/Puppeteer unload-policy console observations are preserved; no uncaught page errors or other console errors were observed. This packet remains tied to that frozen integration source, before quota/report follow-ups.

Read-only [calendar URL comparisons](review/phase-2/calendar-url-readonly.md) add35 actual GET contexts,nine helper cases and seven pin checks. [Accessibility/locale audit](boardroom/accessibility-locale-readonly-audit.md) adds52 source helper cases,five public locale DOM checks,12 runtime/pin checks and13 static-file reviews. Native URL hydration is in a separate implementation batch; shared print/focus and translation/RTL remain actionable local work.

The gate remains59 capabilities:12 verified,36 in progress,eight pending,three blocked (47 unresolved). No broad row is closed by partial/source evidence. DEPLOY-01/02 and AUTH-04 need current production drift/snapshot suitability and approved stable owner/anonymous/custom-Email reconciliation. All feature PRs remain draft/unmerged; no production changes or cutover ran.


## Ten-track verification rotation and integrated quota/report checkpoint

At fixed75e5593, [independent registered acceptance](review/phase-2/quota-reports-acceptance.md) passes240 booking plus two authentication tests, no failures/skips/cancellations/TODOs, with unchanged source fingerprints. Four supplementary real-route policy scenarios qualify explicit management-grant bypass versus editor, same-session revocation, held approval charging, recurring calendar imports, migration opt-in/production denial, stable source owners and private report re-redaction. Both preliminary fixture failures are preserved separately. The existing owned MariaDB datadir was safely reopened after authoritative process/TCP checks established that the interrupted service had stopped; no database deletion or reinitialisation occurred.

The integrated detailed-report table has23 actual SPA checks,10 models,18 focused API groups and16 reviewed company/dark frames, recorded at5c60c2d. Its source and report-owner wiring are integrated on Phase2. The [source interaction packet](review/phase-2/report-interactions-readonly.md) has11 actual UI and three helper checks; detail links, admin email copying and safe report-specific bulk actions remain explicit local work. Quota controls also have [eight repeated company/dark desktop/phone frames](review/phase-2/quota-ui-loop.md), separate from the seven original interaction checks and later backend fix.

The [full59-row audit](review/phase-2/remaining-parity-audit.md) assigns every capability exactly once to ten focused verification tracks. This session permits three workers concurrently, so the ten assignments rotate through available slots. Shared transaction/schema/permission changes stay with the lead. The audit identified locally actionable privacy-setting semantics and custom-field employee-search gaps; current-route independent checks preserve failures rather than narrowing expected behaviour. CAL-03 print implementation and its actual PDF review remain in an isolated branch. Incoming calendar-link implementation is isolated and not yet fully qualified/integrated.

Additional user requests are tracked separately: fix/signature-image-previews corrects hard-coded localhost image previews and copied-HTML URLs; feat/quick-access-preferences adds company defaults and personal overrides without expanding resource access. Neither change is a substitute for MRBS parity. A separate local-preview checkout combines current Phase2 and Phase3 plus the signature fix, served at localhost5210/API3210 against company_intranet_local_preview; no verification suite uses that user-preview database. Production and cutover remain unchanged.

Gate remains59 capabilities:12 verified,36 in progress,eight pending,three blocked (47 unresolved). The audit does not close rows from code alone. Current production drift, representative snapshot suitability and approved stable owner/anonymous/custom-Email mapping remain the three external blockers; all other independent work continues. Feature PRs remain draft and unmerged.


## December21 print and privacy/search acceptance

Phase2 integrates reversible Day/Week/Month/Year printing, including read-only
interval labels and repeated Year headings. [Print evidence](review/phase-2/calendar-print-native.md)
qualifies five model groups, nine actual browser groups, eight repeated desktop/tablet
frames and six PDFs/30 visually inspected pages. CAL-03 moves from pending to in
progress; focus restoration, wider keyboard flows, RTL and screen-reader work remain.
The new print model runner is registered in the main frontend model command.

The independent privacy/search batch first preserved nine passes and three real
failures at75e5593. The lead corrected enabled/mandatory/default semantics,
read-only display overrides and permitted custom-value search. [Fixed acceptance](review/phase-2/privacy-search-fix-acceptance.md)
then passes19 independent real-route tests and246 booking plus2 authentication
registered tests at47b8493, with exact source fingerprints and owned-fixture cleanup.
[Executed pinned source branches/helpers/import parser](review/phase-2/privacy-source-readonly.md)
confirm separate interactive-save/import rules and non-destructive overrides; this
is explicitly not full authenticated-handler E2E. Native updated UI/editor verification
and associative-choice labels remain actionable under BOOK-05/06. Original failures
remain intact. The shared transaction locks and native availability/detail grants
are preserved; no schema migration is introduced.

The signature image fix has eight actual upload/save/clipboard/profile checks and
eight repeated desktop/phone frames, with separate TypeScript/Vite checks. Quick
Access has company defaults in Admin URLs and personal override/reset in Profile,
retaining current resource permissions. The separate user preview atlocalhost5210
now combines both; six actual preview coexistence checks pass without writes to
user data. Its owned API3210 and private local environment remain independent of
all acceptance databases. An initial stale Vite source cache and missing preview
API-origin environment after restart were corrected; fresh actual screens now pass.

Current gate:59 capabilities,12 verified,37 in progress,seven pending,three blocked
(47 unresolved). No broad row is closed from partial evidence. Current production
drift/snapshot suitability and approved stable owner/anonymous/custom-Email mapping
remain the three external dependencies. Independent work continues. Draft feature
PRs remain unmerged; production/cutover unchanged by this batch.

At c69be80, integrated generated-report core synchronisation, all57 registered
frontend models (including the five print models), TypeScript and the separate
Vite production build pass. [Exact commands and logs](review/phase-2/integrated-print-privacy/manifest.json).
This is Phase2 integration evidence; the combined Whiteboards/Quick Access
preview's six actual smoke checks do not replace its next full coexistence run.

The fresh combined [748813d checkpoint](review/integration/quick-access-checkpoint.md)
now passes all 255 registered backend tests (246 booking, seven Whiteboards, two auth),
62 frontend models, generated report-core synchronisation and separately run
TypeScript/Vite checks. All tracked source/test/package fingerprints remain
unchanged; migrations use a new owned loopback database. Existing user preview
data and the main Whiteboards checkout remain preserved. Quick Access is in
[draft PR19](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/19);
signature images in [draft PR18](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/18).
No feature merge, deployment or cutover ran. Broad MRBS gate remains 12/59 verified.


The independent settings audit found a pre-existing public-read configuration
leak. A scoped correction now exposes only an explicit public-key allowlist;
private/unknown keys remain excluded while existing administrator mail routes
remain intact. Eight actual route/current-user/MariaDB groups, a baseline
negative control and consumer inventories pass. [Evidence](review/settings-privacy/README.md),
[draft PR20](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/20).
The combined preview's additional Boardroom route-logo consumer is also covered
by the inventory. The owned preview API was refreshed to serve this correction;
no unrelated service, production setting or rate limit changed.

Qualified incoming calendar URL selection is now integrated without replacing
the newer privacy form: explicit native stable IDs and native/source-style
dates/views override saved defaults after current-resource validation. Browser
Back restores incoming selection. Eleven models, eleven actual groups and
eight repeated desktop/tablet frames pass, with separate TypeScript/Vite.
[URL subset evidence](review/phase-2/calendar-url-native.md) states UUID/strict-date
and permission adaptations; broader CAL-04 remains in progress.

Integrated calendar URL/settings checkpoint b899c26 passes all 68 registered
frontend models, report-core synchronisation, TypeScript and the separate Vite
production build. [Exact commands/logs](review/phase-2/calendar-url-integration/manifest.json).
The combined preview at ebe14ce then passes six actual read-only screens after
the settings filter and URL updates: sign-in/dashboard, personal preferences,
phone bounds, company preferences, Boardroom Admin navigation and Whiteboards.
No user-preview data was changed. Native privacy adds eleven actual UI groups,
eight repeated frames and eleven ordinary-edit tests with ten conflict rollbacks;
[UI](review/phase-2/privacy-policy-ui.md), [occurrence acceptance](review/phase-2/privacy-occurrence-edit-acceptance.md).
BOOK-05 remains pending final pinned-source full-handler/view/import reconciliation.

## December 21 report actions and source custom-field contracts

Fresh booking details from report rows and administrator organiser-email copying are integrated from frozen `c1d139c`/`53744db`. Seven model groups,17 actual SPA groups and12 repeated frames passed, with separate TypeScript and Vite checks. Details recheck current room/session authority, preserve report table state and restore keyboard focus; copying uses all authorised records from the completed report form query and rechecks the persisted administrator role. [Evidence](review/phase-2/report-actions/README.md). Whole report rows remain open.

Two read-only source audits now provide explicit contracts and independent fixtures for [custom entry choices](review/phase-2/custom-choice-source-readonly.md) and [on-behalf booking, copying and repeat limits](review/phase-2/ownership-copy-repeat-readonly.md). They identify implementation gaps rather than mark them verified. Custom-choice implementation is underway in isolated `review/booking-custom-choices`; its unqualified changes are not in the preview. The gate remains12/59 verified until the independent privacy comparison review completes.

The integrated report-action tree at `711734b` passes75 registered models, generated report-core consistency, TypeScript and the separately run Vite production build. [Check logs](review/phase-2/report-actions-integration/results.json). Existing chunk-size warnings remain. Backend is unchanged by this frontend batch.

## December 21 configured-privacy capability verified

BOOK-05 is now **verified** after the pinned application's actual authenticated handlers/UI and the native route/UI/ordinary-edit packets passed independent review. The integrator reran the read-only evidence assessment successfully and verified40 canonical source artifact hashes; the independent assessment also reconciles86 retained native evidence artifacts. [Completion assessment](review/phase-2/privacy-row-closure-review.md).

The gate is now **13 verified,36 in progress,7 pending,3 blocked:46 of59 remain unresolved**. The three observed CLASS/X-MRBS property-order/case differences remain explicit ICAL-02/IMPORT-03 ingestion obligations. Fresh production configuration, owner reconciliation and the overall gate remain open. Report detail/admin-copy subsets are integrated and qualified; custom choices and global/history search are the current independent implementation scopes.

The combined user preview at `6b44f63` passes six additional read-only actual smoke checks after the report integration: sign-in/dashboard, personal and company Quick Access, phone selector bounds, Boardroom admin navigation and the Whiteboard library. API/service environments and existing local changes are preserved.

## December 21 global Search and report-management contracts

The [authenticated pinned Search baseline](review/phase-2/search-ui-readonly.md) is now integrated: seven actual HTTP groups, eight browser groups and14 actual MariaDB literal comparisons, with18 independently checked canonical artifact hashes. It distinguishes source-wide historical Search from bounded calendar filtering, optional blank From, mapped-label matching, four-column table state and primary ICS versus secondary-filtered table exports. BOOK-06 remains open while its isolated native backend/UI are qualified and integrated.

The [read-only report bulk policy handoff](review/phase-2/report-bulk-policy-readonly.md) identifies exact current-filter/all-page occurrence targets, stable metadata before export projection, room-scoped management checks,100-item atomic capacity, retained audit/outbox differences and safe reconciliation after an uncertain network response. It is implementation guidance, not runtime evidence or a row closure. No capability status changed; the gate remains13 verified/36 in progress/7 pending/3 externally blocked.

## December 21 custom booking choices integrated

The qualified custom-field batch is integrated at `af8cd1f`. The backend source tree matches immutable `3990667e01bc11be8fa256e6e3cdfbdad46a8f44`; frontend source matches the combined checked `b5b39a0` candidate. Required/hidden text, multiline, select/datalist definitions, defaults/help, current labels, immutable stored identifiers, retirement/history and room/area inheritance are available through the Admin Panel, employee editor and reports.

Evidence combines257 registered booking tests/two auth tests, nine independent actual-router groups/144 HTTP requests, eleven employee/report workflows plus a settled read-only check and24 repeated frames,23 actual admin groups/12 repeated frames, and75 frontend models/report-core/TypeScript/separate Vite. [Core](review/phase-2/custom-choice-core/README.md), [API](review/phase-2/custom-choice-acceptance/README.md), [employee/report](review/phase-2/custom-choice-ui/README.md), [admin](review/phase-2/entry-field-policy-native.md), [combined checks](review/phase-2/custom-choice-admin-integration/README.md). Initial product findings, corrected harness expectations and ordinary rate-limit attempts remain in the packets. These counts describe different scopes and are not added together as independent capabilities.

The [fresh pinned MRBS handler comparison](review/phase-2/choice-handlers-source.md) qualifies11 actual handler cases,11 read/search/report groups,three raw custom calendar roundtrips,four rename/history groups andthree actual browser groups. All2095 source files match the pin;42 canonical artifact hashes were independently checked. Omitted-required/unknown-choice acceptance, per-field private detail visibility and CLASS-loss on source reimport are explicit safer native mappings. Unknown live settings remain unknown. BOOK-06/ADMIN-09 and wider import/report rows remain open for their other obligations; gate remains13/59 verified.


## December21 combined custom-field checkpoint and real ownership handlers

The corrected immutable combined preview8853 passes266 backend tests (257booking+2auth+7Whiteboards),75 models, report-core, TypeScript, self-hosted Excalidraw assets and a separate Vite build. All tracked source/package fingerprints stay unchanged; six actual read-only preview smoke checks pass with no browser errors. [Combined checkpoint](review/integration/custom-fields-checkpoint.md). Global Search and all-room overview candidates are newer isolated scopes and are not counted in that checkpoint.

The pinned [actual ownership/copy/repeat handler packet](review/phase-2/ownership-handlers-source/README.md) adds22 real HTTP/SQL groups with75 independently verified canonical artifact hashes and2095 unchanged source files. It establishes selected creator charging under admin-must-obey, new-versus-existing self-only behavior, direct copy-policy bypass, single-occurrence detachment and ordinary3/4 recurrence boundaries. Native stable-account validation, actor audit, server-enforced copy origin, linked exceptions and atomic conflicts must remain stronger than the unsafe source omissions. BOOK-08 remains pending; BOOK-02/03 and AUTH-05 remain in progress. The gate stays13 verified/36 in progress/7 pending/3 externally blocked.


## December21 global/history Search integrated

Global/history Search and the shared row-aware PDF formatter are integrated at16d7991. The backend source/test trees exactly match finalf6f3975:269 booking tests and two auth tests pass. Current integrated frontend passes76 models/report-core/TypeScript; separate combined Vite remains to be recorded with the qualifying all-room overview batch. [Implementation and remaining scope](review/phase-2/global-search-plan.md).

Independent evidence includes15 full-application API groups/116 requests,18 main UI groups+7 delayed-authority+6 control+3 actual HTTP groups,12 repeated desktop/tablet/phone frames and six final API PDF downloads. The formatter adds12 parsed before/after PDF cases, preserved long-description text, unchanged fitting-row grouping and retained first field-call regression plus subsequent environment pool-timeout attempt. Completed owned review services were retired to relieve MariaDB151-connection exhaustion; no database/API cap changed, and preview3210/5210 was preserved. [UI](review/phase-2/booking-search-native.md), [PDF](review/phase-2/search-pdf-pagination/README.md).

BOOK-06 remains in progress: explicit50,000-match/12MiB result bounds, extreme-scale behavior and the source username/preferred-report shortcut mapping are not silently treated as parity. The gate stays13 verified,36 in progress,7 pending and3 externally blocked.


## December 21 Search and all-room overview combined qualification

Feature product **3b0a648** passes **270 booking tests, two authentication tests, 87 registered frontend models**, report-core, TypeScript and a separate Vite build. The new all-room models are registered. Source/package fingerprints remain unchanged throughout each pipeline. [Combined feature checkpoint and nine preview smoke checks](review/phase-2/search-overview-integration/README.md). Preview **ede05fa** preserves Whiteboards dependencies/security overrides and serves confirmed new Search/normalized overview source at localhost:5210; no preview bookings or preferences were changed. A frozen three-phase checkpoint has separately passed 279 backend tests, 92 models and TypeScript; its production build and evidence packet are still pending.

The [overview packet](review/phase-2/calendar-overviews.md) has 111 independently verified canonical artifacts, 18 actual pinned source groups, 52 model checks, 20 initial application groups plus recovery, eight final affected groups, 16 inspected frames and readable Week (one page) and Month (two pages) PDFs. Original dense-pixel and malformed Month-print artifacts remain. The persisted force-Day setting has eight canonical artifacts and ten API tests. CAL-01/03/04 stay in progress for their remaining scopes; independent accessibility has reproduced focus-return defects, now assigned to an isolated implementation branch.

The [actual MRBS mail pipeline](review/phase-2/mail-handlers-source/README.md) adds 28 real handler groups, 23 loopback SMTP MIME captures and 121 verified canonical artifacts, with all 2,095 pinned source files unchanged and synthetic actors retired. No external mail was sent. Native snapshots, recipients, series/delivery options and external mailbox/client/deployment comparisons remain open. The [ownership hash sidecar](review/phase-2/ownership-handlers-source/capture-hash-clarification/README.md) preserves all 75 original files and verifies 47 decoded-text versus saved-byte mappings; source HTTP/SQL outcomes are unchanged. Gate remains **13 verified, 36 in progress, seven pending and three externally blocked**.
