# Native advanced report batch

Runtime source: **356e7d727a7d351eab926eae596e60c18e699763**; the two dark date-control classes are **7ac2795e853a916e3aabaec6b9afe3d792deeb54**. This isolated implementation branch starts at booking `b7074f2`. It changes the report router and adds an isolated report pipeline, React component and review harnesses. Shared booking transactions, schema, ownership and permission logic are unchanged. It has not been pushed, deployed or merged into a feature PR by this agent.

This is a qualified subset of **REPORT-01/02/04**, and a regression of the existing **REPORT-03** server guarantees. No whole parity row is declared verified here. The integrator owns Admin Panel wiring, the full combined build and matrix updates.

## Reference and native equivalents

The behavioural reference is MRBS **1.13.2**, pinned at `87e8b90a77554915cf0386fae1abd343e01969b3`. The independent read-only comparison report is [MRBS runtime evidence](mrbs-comparison-2026-12-15.md). Its real source requests prove the separate Detail/Summary outputs, title/creator/type room cross-tabs, clipped summary duration versus original detailed intervals, substring filters, exact type matching and default file characteristics. Nondefault source settings in that report remain source review where no runtime fixture was available.

| Scope | Native behaviour and evidence |
|---|---|
| Grouping and units | `sumby=title/creator/type`; stable owner IDs distinguish owners with identical names. Authorised rooms form columns in JSON/UI. Active per-room and group counts, minutes and named-period units are separate. Summaries clip to each area's local report dates; detail preserves original start/end and duration. The API fixture includes two 25-hour reservations, a multi-day named-period reservation and cancelled history. |
| Filters | Area/room/title/notes/creator substrings; exact single or multiple booking types; explicit privacy/confirmation/approval selectors; visible custom-field substring filters. All filtering happens after the existing server redaction. Hidden values cannot become a search oracle. |
| Presentation | Separate inclusive first/last date controls, room/start ordering, detail/summary mode, title/creator/type controls and selectable ordered columns. The UI retains last-run result labels, clears failed results and offers retry. XLSX values retain numeric metric types. |
| Files | CSV supports UTF-8/UTF-16LE/UTF-16BE, optional BOM, comma/semicolon/tab/pipe and LF/CRLF/CR. Formula/control prefixes remain literal. HTML escapes values and has print headings and page CSS. PDF/XLSX accept A3/A4/Letter/Legal and portrait/landscape. Detailed iCalendar retains the existing escaped/folded generator; a summary iCalendar request is rejected explicitly. |
| Source defaults | New native report defaults are room ordering, UTF-8, **no BOM** and **LF**, matching the observed server CSV. This deliberately replaces the old fixed native CSV's BOM/CRLF defaults. Explicit options still generate the old format when needed. The new component sends its selected options explicitly. |
| Protected access | MRBS's default report page requires its administrator level. The native equivalent keeps the intranet Admin Panel/scoped management entry and existing current availability/detail grants on direct report requests. An editor role alone does not grant room access or administration. The authenticated report API retains this explicit room-grant mapping instead of importing MRBS levels or opening public reports. |
| Privacy and membership | Availability-only users get Busy cells and no private title/notes/organiser/custom-field matches. The same JWT loses all restricted-room report rows immediately after group membership is deleted. JSON/CSV/XLSX/HTML/PDF/iCalendar are checked. The integrator identified additional frontend cache invalidation on detail-grant changes; that follow-up and its main-SPA test are outside this branch's qualified baseline. |

The source summary is a room cross-tab; native JSON/UI provide that view. This batch's file summaries use a flat group/room/count/minutes/periods table for portable numeric exports. Exact source cross-tab file presentation, separate count totals for clock versus period modes and the wider report options remain open below.

## Checks and review artifacts

- **19/19 backend groups**, zero failures/skips: nine existing booking HTTP regressions, nine new advanced-report groups and the existing Unicode iCalendar round trip. These include actual database/HTTP requests and actual CSV/XLSX/PDF/HTML/iCalendar output, direct denied-room access, same-token group removal, literal/HTML escaping, selected PDF dimensions, XLSX page settings and numeric values. The DST case is elapsed-UTC arithmetic; it does not claim a full DST-area end-to-end comparison. [Backend output](reports-parity-evidence/backend-tests.txt).
- **TypeScript passes independently**. This agent did not run a production Vite build while other agents were using browsers; the integrator runs that separately. [TypeScript output](reports-parity-evidence/typescript.txt).
- **14 isolated component browser checks** pass: real local account/session/room/reservation data, inclusive dates, all three groups, combined content/privacy/custom filters, a real UTF-16BE CSV download, company and Dark Professional palettes, desktop/tablet layout, failure/retry and keyboard reachability. The final run asserts the dark date input's native colour scheme. These are component checks, not a claim that the main Admin Panel route or account preference workflow has been requalified. [Browser results](reports-parity-evidence/browser-results.json).
- **16 final repeated frames** across Playwright/Chromium and Puppeteer/Edge are nonblank and visually inspected; [visual results](reports-parity-evidence/visual-results.json) records both palettes and viewports. Inspection of earlier loops exposed black date icons, which were corrected before these final frames. Each final Puppeteer context emitted one generic resource-404 message. No Playwright HTTP request failed. The missing temporary `/favicon.ico` was independently confirmed; adding an inline icon produced [one focused Edge context with zero console/HTTP errors](reports-parity-evidence/favicon-check.json). Attribution of the earlier generic message to that icon is explicitly an inference because its URL was absent. The [focused tablet frame](reports-parity-evidence/tablet-dark-focused-final.png) also confirms the corrected date controls. Browser profiles, HARs, raw login data and private fixture tokens stay under the isolated worktree's `tmp/` and are excluded from this evidence package.

## Reproduction

Use Node **22.12+** and a local MariaDB on `127.0.0.1:3317`. The review scripts require exactly `company_intranet_reports_review`; do not point them at a production database. Supply a private environment file containing local database and JWT settings. Run the existing base and booking additive migrations against that database, then:

```text
node --env-file=<private-local-env> --test --test-concurrency=1 backend/test/reports.test.js backend/test/reports-advanced.test.js backend/test/booking-http.test.js
node node_modules/typescript/bin/tsc --noEmit
node scripts/review/reports-harness.mjs
```

In two local terminals, run the generated `tmp/reports-server.cjs` with the private environment and run Vite with `VITE_API_URL=http://127.0.0.1:3194/api`, `--config tmp/reports-vite.config.mts`. The generated shim binds only localhost API **3194**, Vite **5194**, and mounts the repository's real authentication and booking routes. It is deliberately an isolated component review shim; rate-limiter behaviour and application navigation are verified by the main application checks, not inferred from this shim. It changes no application/production limits.

Run `node --env-file=<private-local-env> scripts/review/reports.mjs`. The script creates synthetic owned fixtures, exercises actual UI and writes local evidence. For repeated screenshots, use the screenshot-loop-testing skill with `scripts/review/reports-loop-setup.mjs`, two repeats per engine, 1440×1000 and 820×1180. Read the generated private fixture's area ID locally for the harness URL; do not publish its token. Finish with `node --env-file=<private-local-env> scripts/review/reports-cleanup.mjs` to retire the actor and restrict its retained fixture area/rooms.

Main-SPA wiring is the integrator's change: render `BookingReports` with authorised `rooms` and the enclosing `query` function in the Reports tab, remove the old fixed export block and avoid simultaneously rendering the calendar's paged rows. Add `backend/test/reports-advanced.test.js` to the central booking test command.

## Remaining parity work

The report rows stay open until these independent items are implemented and compared; they are not external blockers:

- DataTables-equivalent client search, pagination (10/25/50/100/All), interactive ordering, persisted owner-specific report state, column reordering/visibility and copy/print/export of the exact current presentation. Checked-column order is currently the native server export order.
- Exact cross-tab file layouts, per-mode count totals, separate per-format default paper/orientation, the wider supported source paper sizes and nondefault source charset/separator/BOM runtime comparisons.
- Source configuration-driven search/presentation field ordering, complete typed custom-field matching, multiple-type UI selection, additional report fields (for example registrations and last update), full approval/confirmation/private source-fixture combinations, collation and localisation fidelity.
- Native reports retain the existing one-year query-range cap. Longer source date ranges need a safe native implementation; do not treat a validation error as parity.
- Source public-key reports need an explicit protected native feed/equivalent qualification. Existing authenticated/report and paired room-display credentials must remain separate.
- Full PDF Unicode/font and spreadsheet/calendar-client rendering, physical tablet use, complete print pagination and main-SPA accessibility/permission-refresh/revocation evidence. The isolated layout harness applies the real palettes directly; it does not prove saved account-theme preference persistence.

Production MRBS version/config drift, owner reconciliation and the three central external blockers remain the integrator's responsibility. This batch does not import source passwords/accounts or any production reservation data.
