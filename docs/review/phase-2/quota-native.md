# Native civil booking quotas

The integrated implementation evaluates each touched half-open civil day/week/month/year interval in the proposed area's timezone and clips elapsed usage to that interval. Future usage begins at the current instant, including ongoing reservations. Configured week starts, enabled zero limits, second precision and independent count/time exemption lists are supported. Existing legacy exemption fallbacks remain until an administrator explicitly changes a list, including an explicit empty list. Named periods consume count quotas; their ordinal coordinates do not consume clock-duration quotas.

The shared global, area and room transaction lock order is unchanged. Active approved/pending reservations count, including private/tentative entries; cancelled/rejected reservations and maintenance do not. Edited cohort rows are excluded before all proposals are evaluated. Scope-filtered service queries and current membership checks remain server-side. Managers retain the existing policy bypass; the separate source administrator-obey-policy option is still ADMIN-03 work.

Structured controls appear under Admin Panel → Boardroom for global policy and area/room settings. Global save awaits confirmation, preserves the draft after a failed request and offers retry. Area/room controls retain the existing revision and save workflow. Advanced policy JSON remains available. Structured controls for new-area templates are not added by this batch.

## Exact verification boundaries

| Evidence | Tested source and result |
| --- | --- |
| Registered backend regression | [Manifest and source hashes](quota-native/manifest.json), **c8e97f78af36cc5084cafb5b0137f3e40540dad2**:232 checks across25 registered files, all pass; zero failures/skips/cancellations/TODOs. Node22.12.0 and MariaDB12.2.2 on the dedicated loopback database `company_intranet_quota_interval_test`. Actual per-file logs are colocated. |
| Independent service acceptance | [15 checks](quota-independent.md) at **8ec83c94c280792944b68a0cdb8bb1aebf11c097**. Covers separate-room/global races, lowered limits, pending/approval charging, detached cohorts, period rules, independent exemptions, London/Lord Howe DST, mixed zones, same-session group removal and private payload fences. |
| Actual Admin Panel/employee UI | [Seven checks](quota-native/browser/results.json), [terminal](quota-native/browser/browser.txt) at **5637d171d087311857f9206fa642c4809e712974**. Full Express middleware at3202/Vite5202, dedicated `company_intranet_quota_ui_review`, unchanged ordinary limiter. No uncaught page errors. |
| Separate frontend checks | [TypeScript](quota-native/typescript-final.txt) and [production Vite](quota-native/vite-final.txt) both exit zero at5637d17. These run separately; the package's combined script is not used. Standard Vite chunk-size advisory remains. The later fix only changes server logic and its tests. |
| Pinned source differential | [65 arithmetic cases](quota-source-differential.md):64 matches, one intentional named-period clock difference, zero unexpected mismatches. This imports the actual frozen native interval helper, unchanged by the later service fix, and executes actual pinned PHP helpers with disclosed time/DB seams. |

The independent verifier first found a real product defect: a preserved-schedule whole-series metadata edit changed exempt External occurrences to charged Internal despite zero quotas. The original failing12-case run is retained. Fix8ec83c9 applies the same quota path before preserved-schedule previews/writes and uses each materialized occurrence's own type/kind. The final registered c8e97f7 changes only a regression fixture to represent mixed imported history; it does not change product code. The final independent15-case pass covers the bypass and a simultaneous metadata-conversion/new-booking race. Two earlier lead regression attempts incorrectly modelled a materialized mixed-type series using occurrence edits, which detach by design; those harness failures remain in ignored local logs and are not counted as product passes.

## Actual UI checks and captures

The tracked runner is [scripts/review/quota-browser.mjs](../../../scripts/review/quota-browser.mjs). Run with Node22.12.0 `--experimental-strip-types --env-file=<private local environment>` from its candidate worktree against only the guarded UI database. The existing fixed API3202 remains cached at5637d17, while later service fixes are qualified by registered/independent tests. UI files are unchanged between these commits. No service was restarted or limiter changed.

The real global form receives a controlled503: the enabled-zero draft remains, no success is shown and server policy is unchanged. Keyboard retry persists zero count/time and a count-only External exemption. The area dialog persists90 seconds and the effective room policy reflects it. Employee preview rejects global zero without a write; after global policy is restored, it rejects120 seconds and accepts exactly90. Actual Save stores a90,000ms interval. The saved Dark Professional palette and keyboard controls fit desktop/390px phone with a bounded scrolling dialog.

- [Global controls, desktop](quota-native/browser/global-quotas-desktop.png)
- [Employee quota preview, desktop](quota-native/browser/employee-quota-preview-desktop.png)
- [Area controls, saved dark desktop](quota-native/browser/area-quotas-dark-desktop.png)
- [Area controls, saved dark phone](quota-native/browser/area-quotas-dark-phone.png)

The main UI run exits zero with seven checks. Two preliminary runs are retained locally: one stopped on an automation datetime formatting issue, and one passed interactions but captured the phone dialog above its quota controls. The final run scrolls/focuses the actual90-second field, asserts its viewport bounds and captures it. No product change resulted. Do not sum repeated runs as additional checks. A separate repeated-loop packet is pending and does not alter these seven interaction results.

[Cleanup record](quota-native/browser/cleanup.json) reports two owned actors inactive, one area inactive/restricted and global policy restored; full cleanup readback is independently covered by the15-case packet. Only local synthetic data was used. No SMTP, production, physical-tablet or cross-engine/device claim is made. This is partial ADMIN-04 evidence, not full MRBS parity. The matrix remains open for outstanding source/policy combinations and deployment settings. [Packet hashes](quota-native/evidence-manifest.json).
