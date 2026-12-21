# Native calendar printing (CAL-03 partial)

This contained batch implements shared Day, Week, Month and Year printing. It does not close the whole CAL-03 accessibility row. The reference is pinned MRBS 1.13.2 (`87e8b90a77554915cf0386fae1abd343e01969b3`), specifically its print stylesheet, Month unclipping and hidden application/create/resize controls, as documented in the central accessibility/locale read-only audit. Production settings are not inferred from the local fixture.

## Native behaviour

The actual calendar has a keyboard-reachable Print action and also handles the browser's print menu. Preparation is temporary and isolated to the displayed calendar. The shell, filter/action controls, mini calendars, creation targets, drag previews and resize handles disappear only while printing. Every previous marker/style attribute is restored after print, unmount or an exception. Repeated beforeprint events restore the previous preparation before building the next one.

Print uses the existing authorized rooms and already-redacted reservation collection; it performs no extra privileged request. Inactive rooms/areas and reservations outside the current room/date/search selection are excluded. A Busy reservation stays Busy and prints only its reserved time and room context. Notes and organiser information are never copied into the print projection. Current API permissions remain responsible for obtaining the collection.

A neutral monochrome surface preserves reservation types through text and border styles. Horizontal lanes retain their proportions at page width. Vertical overview lanes fit one landscape sheet, with a reduced axis-label density when needed; the full reserved-time list retains all times and labels. All-room Month is tiled into groups of up to seven displayed dates with repeated room/end labels. Dense Month cells expand rather than silently clipping entries. A chronological, readable detail table follows every overview; its repeated header includes the view/date context, and it retains permitted headlines, type/state, room, area and timezone. Long and dense calendars can span several sheets.

## Verification and evidence

Final immutable revision, curated result files and screenshot handoff are recorded in the accompanying artifact manifest after the final browser continuation. No database/schema, booking transaction, permission, route or global shell changes are included in this branch.

The model tests cover current room access/activation and selection; cancelled/rejected/superseded exclusion; Busy minimization even when the test input contains extra metadata; overnight de-duplication and local timezone; pending/tentative/recurring labels; search versus operating-window boundaries; and named-period/maintenance labels.

Actual browser acceptance uses an isolated loopback MariaDB database, real persisted users, login, current room grants, server-redacted calendars and the repository's real app. It exercises Day clock, horizontal period Week, dense single-room Month, tiled all-room Month, Year and a saved dark user theme. A real Print-button Enter interaction observes reversible preparation. Controlled print/preparation failures, repeated beforeprint and disposal run against the actual browser DOM and verify exact attribute/style restoration and listener cleanup.

Actual Chromium PDF output is rendered page by page and inspected, including dense long labels, repeated context, monochrome readability and Busy visibility. Text checks reject the synthetic secret title/notes and the ungranted-room sentinel. The artifact package retains six full PDFs, page contact sheets, result metadata and representative repeated screenshots; private fixtures, tokens, browser profiles and HAR files remain under tmp/ and are excluded.

The screenshot-loop skill is used with a repository-local copy of its runner. Environment adaptations select the installed Edge executable for both Playwright and Puppeteer and capture the viewport; full multi-page output is covered by the PDFs. The first tablet continuation reached the unchanged API's ordinary 1000-request/15-minute limit. It is retained as a failed preliminary run; no service was restarted and no cap was changed. The final continuation waits for the observed natural reset. A preliminary 5px Year-header overflow was corrected by wrapping labels and reserving both label-column widths. The frontend uses a dedicated Vite cache and artifact-only watcher exclusions because the inherited **/tmp/** exclusion covers this worktree.

## Reproduction

Use an isolated loopback review database and unchanged production API middleware/limiter, with frontend origin 5206 and API 3205. `scripts/review/serve-calendar-print.cjs` bypasses the application's startup-only port-killing routine and binds a new unused loopback port; it does not replace or relax any middleware or route. Apply ordinary repository migrations to the owned review database. Do not target production.

1. Run Node 22.12+ with `--experimental-strip-types --test scripts/review/booking-calendar-print.test.ts`.
2. Run TypeScript separately: `node node_modules/typescript/bin/tsc --noEmit`.
3. Run Vite separately: `node node_modules/vite/bin/vite.js build` (after browser contexts using this tree close).
4. Supply the guarded private environment in `tmp/print-private-env.json`, then run `scripts/review/calendar-print-browser.mjs`. The script creates only owned synthetic actors/areas/rooms/reservations, writes its private fixture under tmp, and generates its six PDFs there. Set PRINT_REUSE=1 only to reuse its own still-active local fixture for a controlled continuation.
5. Use the screenshot-loop runner with `scripts/review/calendar-print-loop-setup.mjs`, two repeats per engine, at desktop 1440x1050 and tablet 1024x1366. Set PRINT_LOOP_VIEW to month or year as appropriate. Login and saved theme state are recorded separately from print media, which intentionally uses neutral colours.
6. Run `scripts/review/calendar-print-fixture.mjs cleanup` to restore the original local calendar configuration and retire only the fixture's synthetic actors/areas after captures. Reservation history is preserved. The same helper accepts company/dark to select the saved theme before each batch.

## Exact remaining CAL-03 scope

Automatic-refresh focus restoration, focus after replacement IDs/edits, dialog return focus, wider keyboard create/resize/save/retry/conflict coverage, full dense-grid reading order, RTL rendering and screen-reader qualification remain open independent work. This print packet does not establish translation parity, real physical-printer/device compatibility, Firefox/Safari pagination, every axes/periods/settings cross-product, or current production theme/configuration equivalence. No whole parity row is marked verified from this implementation or these checks.
