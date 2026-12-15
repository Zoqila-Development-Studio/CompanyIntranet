# Native detailed-report presentation batch

This isolated batch implements the detailed-report client table and its current-access exports. It does not close every REPORT or ADMIN parity row. The integrator owns the central matrix and completion gate.

## Reference and deliberate mappings

The behavioural reference is MRBS 1.13.2, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. The read-only source packages `docs/boardroom/report-client-state-audit.md`, `docs/review/phase-2/report-client-state-readonly/` (20 checks) and `docs/review/phase-2/report-smart-search-readonly/` (six checks) record the actual comparisons. Reported production MRBS 1.12.2 has different bundled DataTables/Buttons versions; live local settings and browser assets remain unverified.

| Source capability | Native behaviour and scope |
| --- | --- |
| Detailed page length 25; 10/25/50/100/All; numbered paging | Same initial size and choices, first/previous/numbers/next/last; pagination operates on all authorised report records. |
| Smart global search, including hidden original columns | Literal words in any order, straight/curly quoted phrases, `!` exclusions longer than one character, case and accent normalization. No regular-expression execution and no per-column search UI. |
| Form-selected default sort; heading sort; multi-sort | Area/room/start or start/area/room defaults; heading ascending/descending/unsorted cycle; Shift adds keys; typed UTC/duration/period sorting and stable ties. |
| ColReorder and column visibility | Pointer drag plus labelled keyboard move buttons; ordered stable column IDs; original first chosen field remains visible but may move. Source fixes the first field in its visibility menu, not in ColReorder. |
| Report `stateSave=false` override | Reload defaults to page 25, empty table search, visible form columns and form sort. Optional native per-account saved layout stores only validated column IDs, order, page size and sort mode. It is off by default, disabled without an owner ID, and never stores report rows, tokens, search or page offsets. |
| Client Copy/CSV/Excel/PDF/Print use filtered, ordered, visible-column data across all pages | Native table actions re-fetch through the existing authenticated/current-room-permission/redaction chain before output. File outputs apply strictly validated `table_*` options after redaction; clipboard and print use the same generated search/sort core over freshly redacted rows. Form exports remain independent when `table_*` is absent. |
| Static summary cross-tab | Summary retains form-only static behaviour and rejects detailed table parameters. Report totals are explicitly labelled separately from table matching/page counts. |
| Export settings and spreadsheet safety | Table CSV is UTF-8 without BOM; table Excel/PDF have independent paper/orientation controls. Spreadsheet formula text is escaped; print HTML is escaped. Source fixture actual PDF/Excel defaults were A4 portrait. |

Upstream reports default to MRBS administrator level 2. Native Admin Panel entry and existing room-scoped management/availability/detail mappings remain unchanged; the editor role grants no new room authority. Existing role/grant checks are not replaced by browser controls.

## Implementation boundary

`BookingReportTable.tsx` owns table interaction. `booking-report-table.ts` is the shared pure model. `scripts/review/sync-report-table.mjs` generates a CommonJS copy of that pure core into `backend/src/booking/report-table.js`; `--check` detects drift without adding a TypeScript backend runtime dependency.

The only insertion in `reports.js` validates the optional detailed table query and applies it **after** the existing `listBookings` authorization/redaction and report form filtering. Column IDs must be a unique subset of already validated form columns; sorting and search sizes are bounded; client-supplied rows are never accepted. JSON/CSV/XLSX/PDF/HTML all follow that same chain. Unknown `table_*`, summary table parameters and table iCalendar output are rejected.

Exports fence the completed report scope, current owner, request generation and authentication token before file/clipboard/print output. Cache invalidation includes current room availability/detail/manage permissions and custom-field visibility. Fresh current-access export responses update the displayed report. User-entered search text remains a user input when details disappear; it is not returned booking data.

## Verification

Product core: `371d8e4`, pending-response fix `799296d`, own-field lookup fix `be8c423`, and parent-provided owner wiring cherry-picked as `502216c`. Reproducer snapshot `a254ca4` includes all four changes. Browser evidence is recorded separately so the runtime identity is explicit. All checks use isolated MariaDB `company_intranet_report_client_review` on localhost port 3317, API 3203 and native Vite SPA 5203; no production connections, imports or cutover.

- Ten model groups pass, including source smart-search examples, hidden-field search, Unicode/literal handling, frontend/server equality, typed sorting, multi-sort/reorder, malformed/revoked-column/owner preferences, query scoping, output escaping, and missing/provided reserved-name custom fields.
- Eighteen focused API groups pass across the existing basic/advanced reports and new report-table suites. They exercise actual JSON/CSV/XLSX/PDF/HTML routes, strict validation, current group/detail removal with the same JWT, restricted rooms, private/custom-field search oracles, formula protection, unchanged form exports and pure own-field lookups. PDF verification instruments actual PDF text calls and verifies the PDF header; the browser additionally extracts downloaded PDF text and paper dimensions.
- TypeScript ran separately and passed. The generated-core consistency check passed. The integrator runs the production Vite build and broader combined suite.

The final actual native Admin Panel browser pass at `5c60c2d` passes **23 grouped checks**, terminal exit 0 and no uncaught exceptions. It includes actual pointer and keyboard reorder, multi-sort, all-page/visible-column CSV, downloaded Excel/PDF, real clipboard Copy/Print, account-isolated/denied/malformed storage, current same-JWT detail/group removal, held export and ordinary-report responses across a real cached authentication-token change, and company/saved Dark Professional desktop/tablet/phone layouts. The held-response probes deliberately keep the same owner/scope so the credential fence is tested independently from remount effects. Pending controls become usable afterwards.

All **16 repeated company/saved-dark desktop/tablet frames pass** across Playwright and Puppeteer, with no console errors or page overflow. Captures include both the full authorised report and a one-record client filter. All 16 were visually inspected alongside the acceptance desktop/tablet/phone screenshots: controls remain readable, sort and count labels agree with the rows, and wide columns scroll inside the table. The first dark attempt stopped in Puppeteer when the unchanged native full-app request limit reached zero. An explicit health response confirmed HTTP 429; the existing limiter runs before CORS, so those blocked browser fetches appear as CORS errors. The ordinary reset was confirmed with HTTP 200/999 remaining; only dark batches resumed and passed. No service or request-limit changes were used.

Review [company desktop](report-client-parity/company-desktop-puppeteer-loop-02.png), [company tablet](report-client-parity/company-tablet-playwright-loop-01.png), [saved-dark desktop](report-client-parity/dark-desktop-puppeteer-loop-02.png) and [saved-dark tablet](report-client-parity/dark-tablet-playwright-loop-01.png). The [check manifest](report-client-parity/checks.json), [23 browser checks](report-client-parity/browser-results.json), [18 API checks](report-client-parity/api-checks.txt), [10 model checks](report-client-parity/model-checks.txt) and [actual export proof](report-client-parity/export-proof.json) provide exact evidence. Actual synthetic [all-page CSV](report-client-parity/client-all-pages.csv), [filtered CSV](report-client-parity/client-filtered.csv), [filtered Excel](report-client-parity/client-filtered.xlsx), [filtered PDF](report-client-parity/client-filtered.pdf) and [independent form CSV](report-client-parity/form-unfiltered.csv) are retained.

Early harness-only failures were classified explicitly: the deprecated `fitz` import emitted a non-JSON stdout warning; an overly broad HTML assertion counted a user-entered search input; the held-auth probe initially mutated localStorage instead of calling the application's cached `setAuthToken` API; PowerShell removed embedded quotes from a CSS selector before any visual frame. These did not identify product defects and their corrections are confined to the reproducer. The final CLI selector uses `section[aria-label^=Booking]` to avoid native-shell quoting ambiguity.

Lead review separately identified two product defects before the final acceptance snapshot: ordinary Run-report responses needed an authentication-token fence, and absent custom keys such as `constructor`/`toString` needed own-property lookups. The fixes retain the existing authorization chain. Loading/export flags clear only for their own unchanged request/scope, preventing a credential change from leaving controls disabled or clearing a newer request's state.

The earlier API 3200/Vite 5200 previews remain untouched. Final runtime uses fresh owned ports/cache for the committed snapshot after the old ordinary limiter window resets; full application middleware and the original request limits are retained. Browser sessions across this agent, the integrator and verification agent run sequentially.

To reproduce with a private local review environment, run TypeScript separately from the production build, then:

```powershell
& '../node-runtime/node-v22.12.0.exe' scripts/review/sync-report-table.mjs --check
& '../node-runtime/node-v22.12.0.exe' --experimental-strip-types --test scripts/review/report-table.test.ts
& '../node-runtime/node-v22.12.0.exe' --env-file=../report-client-final.env --test --test-concurrency=1 backend/test/reports.test.js backend/test/reports-advanced.test.js backend/test/report-table.test.js
$env:REPORT_CLIENT_KEEP_FIXTURES='1'
& '../node-runtime/node-v22.12.0.exe' --experimental-strip-types --env-file=../report-client-final.env scripts/review/report-client-browser.mjs
# Run sequential screenshot loops with report-client-loop-setup.mjs; persist each company/dark palette using report-client-fixture.mjs.
$env:REPORT_CLIENT_THEME='cleanup'
& '../node-runtime/node-v22.12.0.exe' --experimental-strip-types --env-file=../report-client-final.env scripts/review/report-client-fixture.mjs
```

The private environment, synthetic JWT fixture, browser profiles and HAR files stay under local `tmp/` and are excluded from the curated evidence. Cleanup passed and is recorded as `cleanup: true`: calendar configuration was restored, owned accounts retired and owned rooms/areas restricted; historical reservations were preserved. Both the earlier and final preview services remain running without stops or request-limit changes. The browser is closed and available to the other agents.

## Remaining parity obligations

This batch does not qualify admin Copy email addresses (REPORT-04) or report-specific filtered/all-page bulk deletion with progress/cancel (ADMIN-10). Source `report.php:1101–1109` also links the detailed title to the booking detail screen; the existing and refreshed native report render plain titles, so a current-permission booking-detail action remains an explicit REPORT-01 interaction obligation. Broader global export paper/settings defaults, every custom-field data type/filter combination, source runtime diacritic fixtures, human locale date/time presentation (the existing detailed values remain ISO strings with offsets), production-version/browser differences and representative production configuration remain separate obligations. No full matrix row is marked verified based on implementation alone.
