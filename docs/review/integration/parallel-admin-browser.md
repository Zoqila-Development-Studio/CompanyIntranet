# Actual combined Admin Panel and workspace browser acceptance

**44 browser flows pass** against combined integration commit
`c6883ccf21779aee54289612684b4f346751d425`: fourteen actual Admin Panel/report
flows, fifteen navigation/permission flows and fifteen workspace flows. Every
qualifying runner exits zero; no uncaught page errors occurred. See the
[manifest](parallel-admin-browser/manifest.json), [report results](parallel-admin-browser/results.json),
[navigation results](parallel-admin-browser/navigation-results.json) and
[workspace results](parallel-admin-browser/workspace-results.json).

These checks use the actual combined application at loopback 5196 and its API
at 3196, backed only by `company_intranet_parallel_integration_review` on MariaDB
3317. The private environment stays under ignored `tmp/`; no tokens, credentials,
browser profiles or HARs are included. All main-report requests remained on
loopback. The worktree stays at the recorded commit throughout. This report
qualifies that source, including released Whiteboards; later independent
Whiteboards changes are not included.

## Current permissions and pending-response acceptance

A fresh standard user signs in through the real centred sign-in form. The user
has an individual manage grant on restricted room A; restricted room B has an
individual availability grant and a details grant through a current group. Both
belong to the same open area. An administrator creates a synthetic private B
booking. The actual Admin Panel Boardroom category shows its authorised details
and uses report First/Last date controls without the employee Calendar date/View
controls.

The test holds a real authorised B response after the server has produced its
private payload, changes the selected room to A, and then releases it. The old B
payload does not repopulate the new scope. The current A report contains its own
planning entry.

Next, group membership is removed through the real administrator HTTP endpoint
while the user's JWT remains unchanged. Refresh rooms clears the already-rendered
private report; the standard user remains in the scoped Admin Panel with room A
management. Generating again shows **Busy and the original 11:00–12:00 interval**,
with private title, notes and organiser absent. A second held-response check
captures an authorised B response, removes group membership, refreshes current
room permissions and releases the response. The access fingerprint prevents that
old private result from reappearing, and a new report remains Busy.

The same actual route verifies a controlled 503 clears previous rows and offers
a working Retry report action, inclusive one-day summaries, native keyboard date
segment traversal and visible focus, and a real UTF-16BE/semicolon/BOM summary
download containing Busy. Editor role alone cannot enter booking administration
or mutate room A directly; a general administrator can move from news management
to the Boardroom category and reports in the shared Admin Panel.

## Rendered review frames and coexistence

The company theme and real persisted Dark Professional override are captured at
1440×1050 and 820×1180. Date icons, focus, text and report controls were inspected;
the document does not overflow horizontally, and the summary remains readable.
These are Chromium viewport checks, not physical tablet/stylus qualification or
a new Safari/Firefox comparison.

| Company | Saved user override |
| --- | --- |
| [Desktop](parallel-admin-browser/company-desktop.png) | [Dark desktop](parallel-admin-browser/dark-desktop.png) |
| [Tablet](parallel-admin-browser/company-tablet.png) | [Dark tablet](parallel-admin-browser/dark-tablet.png) |

The navigation run verifies current group access in the dashboard sidebar and
resource search, private Busy and owned calendar entries, immediate direct-API
denial after membership removal, the profile/library route and owner-only board
access independently of booking grants. The workspace run loads an existing
saved Excalidraw scene and keeps its stylesheet loaded while navigating through
Quick Access, permitted/restricted resources, news search/filter/expand actions,
notification read state, mobile navigation, the horizontal period calendar and
the **actual current Admin Panel report controls and generation in that same
page**. It also reaches room settings and an owner-scoped administrator library.
See [reports after Excalidraw](parallel-admin-browser/reports-after-excalidraw-desktop.png),
[calendar after Excalidraw](parallel-admin-browser/calendar-after-excalidraw-desktop.png),
[mobile dashboard](parallel-admin-browser/dashboard-after-editor-mobile.png) and
[combined administration](parallel-admin-browser/admin-combined-desktop.png).

## Cleanup, commands and limits

The main run deactivates all three owned synthetic actors and restricts its one
owned area while preserving booking history. It does not change global
configuration. Workspace cleanup removes its two resource categories and booking
membership and restricts its owned area. Existing seeded accounts and previous
evidence remain preserved. See [main cleanup](parallel-admin-browser/cleanup.json)
and [workspace cleanup](parallel-admin-browser/workspace-cleanup.json).

The main reproducible harness is `scripts/review/parallel-admin.mjs`; from the
Phase 2 worktree with the prepared ignored environment:

```powershell
& ../node-runtime/node-v22.12.0.exe --experimental-strip-types --env-file=../parallel-integration.env scripts/review/parallel-admin.mjs
```

The navigation/workspace copies under `tmp/phase-review/parallel-{navigation,workspace}.mjs`
adapt only local ports, output paths and cleanup, plus the added same-page report
check. Their SHA-256 fingerprints are retained in the manifest. Their actual
logs are [navigation](parallel-admin-browser/parallel-navigation.txt) and
[workspace](parallel-admin-browser/parallel-workspace-final.txt); the main log is
[report acceptance](parallel-admin-browser/parallel-admin-browser.txt).

Two preliminary harness issues were corrected without changing product code:
native date fields traverse segments before Tab reaches the next field, and a
cleanup PUT must omit read-only `id`/`source_id` response properties. The owned
preliminary fixture was repaired, its history retained, and only complete final
runs are counted. Further browser work waited for the existing local API limit's
reset; the limit was unchanged and no service restart was used for that wait.

The separate [191-test backend acceptance](parallel-booking-acceptance.md) records
the same combined commit. TypeScript, production build and models are separate
integration-lead checks. These browser flows do not close all MRBS parity rows,
rehearse production owner mapping, verify real SMTP or authorise any booking
deployment, import/cutover or PR merge.
