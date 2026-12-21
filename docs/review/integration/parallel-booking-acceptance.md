# Combined booking and Whiteboards backend acceptance

All **191 registered backend test groups pass**, with zero failures,
skips, cancellations or TODOs, against combined integration commit
`c6883ccf21779aee54289612684b4f346751d425`. This qualifies the tested backend workflows; it does not
close the full MRBS parity gate or replace frontend/browser acceptance.

## Environment and reproduction

The database was initially empty and belongs only to this independent acceptance
run: `company_intranet_parallel_acceptance_test` on loopback MariaDB 3317. Private
credentials came from the established local integration-test environment; their
values are excluded from the evidence. Native, booking and Whiteboards schema
migrations each completed successfully in this dedicated database. No persistent
preview service was started, restarted or stopped, no production endpoint was contacted and no
other database was used by this runner. Each test file starts its own loopback
HTTP listener where required and closes it on completion.

A read-only server identity query confirms MariaDB `12.2.2-MariaDB`, port
3317 and the dedicated database name; see [database identity](parallel-booking-acceptance/database.json).
This does not qualify a production database/runtime combination.

The Node 22.12.0 runtime runs every currently registered file
from the combined `test:booking`, `test:whiteboards` and `test:auth` scripts.
Files run serially with `--test-concurrency=1`; the runner records every exact
command and confirms the combined commit and backend bytes did not change during
execution. See [manifest and runtime/test fingerprints](parallel-booking-acceptance/manifest.json).
The private environment remains under ignored `tmp/` and is never copied to the
review directory.

From the repository root, reproduce with the prepared local runtime/environment:

```powershell
python tmp/phase-review/run-parallel-acceptance.py c6883ccf21779aee54289612684b4f346751d425
```

The runner applies the three migrations, then issues the exact equivalent of:

```powershell
$reviewRoot = Join-Path (Get-Location) 'tmp/phase-review'
Push-Location (Join-Path $reviewRoot 'integration')
& "$reviewRoot/node-runtime/node-v22.12.0.exe" "--env-file=$reviewRoot/parallel-acceptance.env" --test --test-concurrency=1 backend/test/booking.test.js
Pop-Location
```

Repeat that command with each registered file in the table below. The manifest
includes the exact absolute arguments used for every file and migration.
TypeScript, the Vite production build, models and browser
coexistence are separate acceptance checks owned by the integration lead.

## Suite and file results

| Registered script | Files | Groups | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- | --- |
| `test:booking` | 20 | 182 | 182 | 0 | 0 |
| `test:whiteboards` | 1 | 7 | 7 | 0 | 0 |
| `test:auth` | 2 | 2 | 2 | 0 | 0 |

| Script | Registered file | Groups | Passed | Failed | Skipped | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| test:booking | `test/booking.test.js` | 17 | 17 | 0 | 0 | [log](parallel-booking-acceptance/booking.test.js.txt) |
| test:booking | `test/booking-http.test.js` | 9 | 9 | 0 | 0 | [log](parallel-booking-acceptance/booking-http.test.js.txt) |
| test:booking | `test/calendar.test.js` | 10 | 10 | 0 | 0 | [log](parallel-booking-acceptance/calendar.test.js.txt) |
| test:booking | `test/mrbs-import.test.js` | 10 | 10 | 0 | 0 | [log](parallel-booking-acceptance/mrbs-import.test.js.txt) |
| test:booking | `test/display.test.js` | 5 | 5 | 0 | 0 | [log](parallel-booking-acceptance/display.test.js.txt) |
| test:booking | `test/reports.test.js` | 1 | 1 | 0 | 0 | [log](parallel-booking-acceptance/reports.test.js.txt) |
| test:booking | `test/approvals.test.js` | 3 | 3 | 0 | 0 | [log](parallel-booking-acceptance/approvals.test.js.txt) |
| test:booking | `test/batch.test.js` | 10 | 10 | 0 | 0 | [log](parallel-booking-acceptance/batch.test.js.txt) |
| test:booking | `test/policy.test.js` | 9 | 9 | 0 | 0 | [log](parallel-booking-acceptance/policy.test.js.txt) |
| test:booking | `test/series-integrity.test.js` | 18 | 18 | 0 | 0 | [log](parallel-booking-acceptance/series-integrity.test.js.txt) |
| test:booking | `test/notice.test.js` | 4 | 4 | 0 | 0 | [log](parallel-booking-acceptance/notice.test.js.txt) |
| test:booking | `test/lifecycle.test.js` | 9 | 9 | 0 | 0 | [log](parallel-booking-acceptance/lifecycle.test.js.txt) |
| test:booking | `test/metadata.test.js` | 8 | 8 | 0 | 0 | [log](parallel-booking-acceptance/metadata.test.js.txt) |
| test:booking | `test/inactive.test.js` | 4 | 4 | 0 | 0 | [log](parallel-booking-acceptance/inactive.test.js.txt) |
| test:booking | `test/room-fields.test.js` | 6 | 6 | 0 | 0 | [log](parallel-booking-acceptance/room-fields.test.js.txt) |
| test:booking | `test/calendar-settings.test.js` | 9 | 9 | 0 | 0 | [log](parallel-booking-acceptance/calendar-settings.test.js.txt) |
| test:booking | `test/periods.test.js` | 26 | 26 | 0 | 0 | [log](parallel-booking-acceptance/periods.test.js.txt) |
| test:booking | `test/resolution.test.js` | 12 | 12 | 0 | 0 | [log](parallel-booking-acceptance/resolution.test.js.txt) |
| test:booking | `test/resolution-boundaries.test.js` | 3 | 3 | 0 | 0 | [log](parallel-booking-acceptance/resolution-boundaries.test.js.txt) |
| test:booking | `test/reports-advanced.test.js` | 9 | 9 | 0 | 0 | [log](parallel-booking-acceptance/reports-advanced.test.js.txt) |
| test:whiteboards | `test/whiteboards.test.js` | 7 | 7 | 0 | 0 | [log](parallel-booking-acceptance/whiteboards.test.js.txt) |
| test:auth | `test/auth-sessions.test.js` | 1 | 1 | 0 | 0 | [log](parallel-booking-acceptance/auth-sessions.test.js.txt) |
| test:auth | `test/groups-validation.test.js` | 1 | 1 | 0 | 0 | [log](parallel-booking-acceptance/groups-validation.test.js.txt) |

## What these checks prove

The booking service/HTTP/batch/series suites use real MariaDB transactions and
concurrent promises to exercise simultaneous singles and recurring series,
adjacency, conflicting edits, opposite-order room batches and bulk
approval/cancellation decisions. Import tests cover concurrent identical reruns
and import/native collisions; employee booking and maintenance race against the
same room. Rejected recurring or multi-room writes are checked for partial
changes. Series tests retain source exceptions/anchors and verify current group
membership, per-occurrence ownership and revision races.

The room/HTTP tests verify restricted area and room grants, editor-role denial,
current group removal on the same JWT and direct booking/detail/report requests.
Report privacy covers JSON, CSV, HTML and ICS bodies, decoded XLSX cells, and the
actual PDF response header plus captured PDF-generation text. These cases
exercise visible Busy entries, omitted owner/notes fields, search redaction and
area-local timestamps; the new registered reporting suite is included in the
per-file evidence above. These assertions are not a claim that every unimplemented
MRBS reporting option has parity.

Wall-tablet HTTP tests verify single-use pairing, room scoping, credential rotation
and revocation, minimal private-safe status, future bookings, deactivation and
maintenance. The display client tests execute the actual script in a simulated
DOM with controlled monotonic/device clocks and responses: expiry, offline late
responses, cached/non-advancing verification, resuming a suspended display and
untimed unverifiable status. Those tests **do not** constitute a new real-browser
restart, physical tablet, stylus, Safari or Firefox qualification; earlier actual
browser restart evidence remains separately scoped to its recorded source.

Whiteboards tests verify server-derived ownership, owner-only list/read/write,
duplicate/delete/image denial for second users and administrators, persisted
scene/settings/image bytes, compare-and-swap conflicts, duplicate file independence,
scene/image validation and immediate inactive-account denial. Auth tests verify
independent sessions and malformed group membership validation.

## Remaining gate

This run uses synthetic local fixtures, not production users or a representative
MRBS account mapping. Current production drift, approved stable and anonymous
owner mapping, real SMTP and physical devices remain external dependencies. The
full matrix still controls implementation completion. Production booking deployment,
MRBS migration/cutover and PR merges remain separate decisions.
