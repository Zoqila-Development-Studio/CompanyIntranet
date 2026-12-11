# CompanyIntranet delivery checklist

Last reviewed: 2026-12-11. The goal remains **active**. No production deploy,
MRBS import/cutover or feature-PR merge has been performed. A temporary local
review branch combines the features solely for integration verification. Existing
untracked local files remain preserved. This checklist tracks completion
conditions; the detailed [MRBS matrix](boardroom/PARITY.md) remains the Phase 2
implementation backlog, including independent unfinished work.

| Condition | Current evidence | Status / next action |
|---|---|---|
| Correct separate branches and Phase 1 base | Draft [Phase 1 PR #17](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/17), [Phase 2 PR #15](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/15), [Phase 3 PR #16](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/16). Phase 2 and 3 independently include Phase 1's theme fix. | Implemented; recheck branch/draft state before final delivery. |
| Phase 1 approved centred sign-in and Quick Access interface | [Phase 1 screenshots/results](review/phase-1/README.md); configured company logo, admin theme and saved user overrides verified. Desktop/mobile, keyboard/focus and repeated browser captures. | Available-environment checks pass. |
| Phase 1 existing authentication, resources/search, news, notifications, profile/admin workflows | Phase 1 review report, separate TypeScript/build checks, role-specific local browser smoke checks. | Local checks pass; actual password-reset email delivery remains unverified because local SMTP is not configured. |
| Phase 2 complete pinned product/settings audit and full native parity | [Pinned baseline](boardroom/baseline.json), 417 default/sample assignments in upstream-settings.json, [capability matrix](boardroom/PARITY.md), source and local MRBS runtime comparisons. | Incomplete. Continue every pending/in-progress matrix row; inventory/code alone is not verification. |
| Phase 2 administrator management and employee day/week/mobile workflows | [Phase 2 review report](review/phase-2/README.md), API/browser screenshots, register/policy/approval/calendar-import batches. Admin Panel links to native management. | Implemented core; remaining policy, period, reporting, registration, localisation, presentation and lifecycle parity is open in the matrix. |
| Phase 2 permissions/private visibility and booking integrity | MariaDB tests cover current users/groups, direct APIs, private details/search/exports, atomic simultaneous singles/series/edits/approvals/imports/closures/bulk actions and adjacency. Mixed-owner series regression checks pass. | Tested cases pass; complete matrix scope and end-to-end cross-setting comparisons remain. |
| Phase 2 paired wall tablets | Static room shell, stable URL, room credential separation/revocation, minimal API, stale/cached/offline handling, fullscreen, portrait/landscape and actual browser-process restart evidence in review/phase-2. | Dedicated room display lifecycle verified in Chromium. MRBS area kiosk/QR parity remains open. Physical tablet/Safari qualification is unavailable. |
| Phase 2 representative migration rehearsal | Checksum-verified August application/SQL archives; [sanitised reconciliation](boardroom/archive-reconciliation.json): 1 area, 6 rooms, 1,256 bookings, 16 series, zero conflicts after synthetic local owner substitution, zero archive writes. | Real owner assignments and current export/settings confirmation blocked: DEPLOY-02. Never substitute the synthetic owner in a real migration. |
| Current production MRBS identity/settings/account mechanisms | Read-only live Help reports 1.12.2; historical August archive is 1.11.6; main reference is pinned 1.13.2 with a separate 1.12.2 fixture. | DEPLOY-01/AUTH-04 blocked on current source/config/extensions and account/session mapping. Await the requested read-only connection or export location; do not guess credentials. |
| Phase 2 runtime qualification | Current maintained sanitizer requires Node 22.12+; engine/setup instructions are explicit, and installer rejects an older existing runtime. Node 24 checks and all 87 current tests on checksum-verified Node 22.12 pass (review/phase-2/short-month-tests.txt). | Local minimum-runtime verification passes; production Node version remains unknown. No production upgrade performed. |
| Phase 3 editor/library/navigation and owner-only persistence | [Draft PR #16](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/16) contains Excalidraw 0.18.0, self-hosted assets, library/editor screenshots and docs/review/phase-3 evidence on its branch. | Local implementation and available checks pass. |
| Phase 3 cross-browser reopen, files/ownership, autosave/retry/revisions, duplication/deletion, import/export | Seven API test groups, sixteen browser checks, fresh Edge reopen after sign-out, slow/failing writes, concurrent editing, separate-copy recovery, private file denial including admins, .excalidraw round trip and PNG. Separate TypeScript/build pass. | Verified in available Chromium/Edge environments; physical tablet/stylus and Safari unavailable; Firefox attempt was inconclusive. |
| Temporary integration of all three feature branches | [Integration checkpoint](review/integration/README.md), local review commit 80f0fb6: separate TypeScript/build pass, 94 backend tests, 15 navigation/permission checks, 13 workspace checks, 16 Whiteboard browser checks and theme/account-switch observations. | Current checkpoint passes. Repeat against the final Phase 2 state; this does not close outstanding MRBS parity rows. |
| Final review artifacts and zero unresolved gate | Three draft PRs and phase screenshots/results exist. Full MRBS matrix still contains unfinished rows. | Not complete. Refresh PR descriptions/results, audit every completion condition against current evidence, and leave PR #15 draft until all parity rows are verified. |

External evidence needed: current MRBS source/configuration and extension
inventory; current representative export confirmation; approved stable native
owners for the three historical source owner keys (818 entries have blank
create_by); current anonymous/external authentication mapping; production
runtime/SMTP and actual device qualification. These dependencies do not stop
independent native implementation or local comparisons.
