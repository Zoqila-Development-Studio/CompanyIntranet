# Current-authority report interactions

Frozen product: `c1d139c1683ff5516a08e92a97e3e1d132a58b05`, base `d20ea90`. This batch qualifies the **REPORT-01** booking-detail opening and **REPORT-04** administrator organiser-copy interaction subsets. REPORT-02 export generators are unchanged; the full matrix rows remain open for their other combinations. Booking write/copy actions and report bulk cancellation remain separate obligations.

## Source contract and native mapping

Pinned MRBS 1.13.2 is `87e8b90a77554915cf0386fae1abd343e01969b3`. The prior [read-only interaction packet](../report-interactions-readonly.md) provides eleven actual source checks and three helper checks. This batch uses that frozen source evidence, rather than claiming a new source browser run.

| Source | Expected behavior | Native equivalent and authority |
|---|---|---|
| `web/report.php:1099–1110`; `view_entry.php:795–837` | Detailed title opens the individual booking detail page and resolves current booking/room/private authority. | Accessible title button opens a shadcn dialog and requests the existing `/booking/reservations/:id` endpoint. If title is omitted from selected form columns, the first selected field provides the detail action. The table remains mounted, retaining search, sorting, column order, page and keyboard return target. |
| `report.php:1082–1096`; `js/report.js.php:346–363` | Organiser mail links and email Copy are administrator-only and use nonempty emails from persisted accounts. | Utility appears only for the current administrator. It re-fetches the completed report and resolves persisted `/auth/me` last, immediately before copying. Only fresh authorised rows with a stable owner ID and a nonempty returned email qualify. Editor room managers retain their room-granted detail access without the administrator utility. |
| `js/datatables.js.php:88–143` | Exact-case deduplication, ordinary JavaScript sort, comma-space joining; complete server/form results, unaffected by client search, hidden columns or page. | `reportOrganiserEmails` preserves those semantics. The label and description explicitly identify **all report results**. The completed form query has no table modifiers; `listBookings` returns the complete authorised date range with no row LIMIT, and report preparation preserves the complete filtered detail set. Dates are limited to the existing one-year request policy. No partial response is relabelled as all results. |

Native room/area grants replace the source's default global administrator-only report access, as already documented in the report baseline. Server redaction governs every detail payload. The dialog clears fields before loading/retrying/resuming; it checks fresh room grants/settings after the booking response, then current account/group identity. A changed room authority discards the response and removes stale report results; explicit retry obtains the new redacted payload. Missing availability is denied. Wrong booking/room IDs or revisions older than the selected/highest-confirmed revision are rejected. Closing, account/token changes, report scope/request changes and current permission metadata fence pending work. Clipboard additionally aborts if form settings change while its refresh is pending.

This is a read-only report dialog. It displays area-local clock times or named-period dates/labels, with notes, organiser, privacy, confirmation and server-permitted custom fields only when returned by the detail endpoint. Availability-only entries display Busy and reserved time information. Current room metadata supplies labels/timezone. No booking core, transaction, schema, permission implementation, API route or `Boardrooms.tsx` is changed.

## Verification

Seven action model groups pass: exact-case contact ordering/deduplication, omission of missing/redacted contacts, complete-form scope, stable identity, role/group/account changes, stale/misdirected revision rejection, and changed room grants/policy/timezone.

**Seventeen actual SPA groups pass** with the unchanged full Express middleware, current persisted-user authentication and MariaDB. The browser uses successful native clipboard writes and reads, rather than a success stub. Coverage includes all-form source scope despite local search/hidden organiser columns/page two; narrowed server-form recipients; changed-form and persisted-administrator-demotion aborts; preserved page/search/order/keyboard return; refreshed notes/revision; failed detail and clipboard retry; stale revision/late-close fencing; Busy-only standard staff; explicit editor room manager; held private response followed by direct grant revocation and safe Busy retry; named-period detail; tablet and saved-dark phone layouts. The fixture's initial HTTP checks separately confirm private redaction, explicit manager access and same-token group removal returning403.

Two preliminary runs timed out in one-shot fault-injection inspector waits (four and five preceding groups passed). Their result snapshots remain in this packet; private DOM diagnostics remain ignored locally. The final harness restricts injected faults to GET requests, serializes the stale JSON response explicitly, and keeps each fault active until its assertion before restoring transport. The frozen product did not change between those attempts and the final17-group pass. A single clipboard rejection and detail503/stale-response faults are deliberate test injection; successful clipboard operations use the browser's real API. The final SPA run has zero page exceptions, two expected503 console entries and one resource404 during the bare-SVG authentication bootstrap. The final visual runs use the ordinary HTML shell and have zero severe console errors. This packet does not claim the fault-injection run is console-error-free.

**Twelve repeated frames pass**, two per framework at desktop1440×1000, tablet768×1024 and saved-dark phone390×844. All are nonblank and visually inspected. Controls fit horizontally, the dialog fits the viewport with internal scrolling on phones, Tab remains inside the dialog and the focus ring is visible. Both Playwright and Puppeteer use the installed Edge binary; this is not alternate-engine or physical-device evidence. The four standalone captures show actual report Copy, keyboard-return dialog, tablet detail and dark phone detail. Browser contexts were closed before release to the integrator.

Separate TypeScript and production Vite checks both exit0. Vite completed in50.28s using Node22.12 with `--no-experimental-require-module` for the repository's existing CommonJS Tailwind configuration. Existing chunk/Browserslist/empty-route notices remain. An initial worktree setup pointed at root dependencies without Luxon; the isolated dependency overlay was corrected before final checks and browser execution. No package/lockfile change was needed.

## Reproduction and evidence

Local guarded database: `company_intranet_report_actions_review` on127.0.0.1:3317. Own API3214 and Vite5214 have separate environment/cache/watch configuration; user preview3210/5210 is untouched. Apply existing native and booking migrations to a fresh dedicated database, then run:

```text
node --env-file=tmp/report-actions.env scripts/review/report-actions-fixture.cjs
node --experimental-strip-types --test scripts/review/report-actions.test.ts
node --experimental-strip-types --env-file=tmp/report-actions.env scripts/review/report-actions-browser.mjs
node node_modules/typescript/bin/tsc --noEmit
node --no-experimental-require-module node_modules/vite/bin/vite.js build
node <local-screenshot-loop.mjs> --repo . --url http://127.0.0.1:5214/admin?section=boardroom&view=reports --loops 2 --viewport 1440x1000 --selector body --setup scripts/review/report-actions-loop-setup.mjs
node --env-file=tmp/report-actions.env scripts/review/report-actions-fixture.cjs cleanup
```

Use desktop/tablet/phone viewports and persist the desired company/personal palette before each repeated batch. The local screenshot helper is the skill copy with installed Edge paths and viewport capture; global skill files are unchanged. The test environment preserves the ordinary request limiter and existing services. Private environment, passwords, JWTs, HARs, browser profiles, intercepted response bodies and private failure diagnostics stay under ignored/local `tmp/` and are excluded here. Screenshot contact addresses are synthetic `.invalid` fixtures only. Cleanup deactivated all five owned accounts, removed both groups' memberships and restricted both owned rooms/area, with database readback; fourteen historical bookings are preserved. There is no merge, deployment or production query/change.

`checks.json` records canonical Git source hashes and executed working-file hashes; `evidence-sha256.json` verifies curated bytes. The packet uses `-text` so the same artifact bytes survive checkout. Browser scripts in the evidence commit contain the final inspector corrections; the product code remains the frozen `c1d139c` snapshot.
