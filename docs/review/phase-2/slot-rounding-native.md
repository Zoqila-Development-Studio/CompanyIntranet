# Native submitted-time rounding: independent acceptance

The final backend candidate `b045c43ff0fbbbe3f4196b2165f1c5a59d287058` passes **207/207 registered booking test groups** across 22 files and **12/12 independent acceptance groups**, with zero skips, cancellations or TODOs. Both native and booking schema migrations exit zero. These results qualify this backend batch; the full MRBS parity gate remains open.

## Scope and reference

The pinned upstream reference is MRBS **1.13.2**, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. Its [entry handler rounds starts down and ends up](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L567), then extends an aligned zero-duration request by one slot. [Its helpers](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L2381) define the slot arithmetic. Previously qualified [four real handler comparisons](resolution-write-source-results.json) cover off-grid create/edit, zero duration and normalized overlap rejection. No additional upstream runtime comparison ran in this batch. Reference and native file SHA-256 values appear in the [review manifest](slot-rounding-native/review-manifest.json); all tracked native backend runtime, test and package fingerprints appear in the [full final manifest](slot-rounding-native/final/manifest.json).

Read-only review covered `service.js`, `slot-rounding.js`, `calendar-import.js`, `importer.js`, the batch writer and effective-resolution helper. New clock reservations in explicit `slotAlignment: round` mode normalize before policy, quota and overlap checks. Legacy exact-time policy remains `free`; `forceSlots`/`strict` retains strict rejection. Administrators can explicitly select the MRBS entry policy; production policy is not inferred. Named periods retain ordinal scheduling, maintenance closures retain exact intervals, and MRBS historical imports map future entry policy to round without changing source reservation times.

The native writer, calendar apply and batch paths use MariaDB transactions and the existing global/area/room lock order. Conflict checks use strict interval overlap so adjacent intervals remain legal. Code inspection identifies the mechanism; the database races and rollback assertions below provide execution evidence.

## Defect found and fixed

Initial candidate `cd54231431ef5253815fa384c2bb7e84db2049a0` passed its 206 registered groups, but independent acceptance found **9/10 passing**. An explicitly selected first London fold, `2030-10-27T01:07+01:00` to `01:33+01:00`, with daily recurrence count1 returned `01:00–01:40Z` instead of `00:00–00:40Z`. Floating recurrence reconstruction discarded the selected UTC offset. The [original failure](slot-rounding-native/pre-fix/independent-acceptance.txt), [cleanup](slot-rounding-native/pre-fix/independent-cleanup.json), [exact failing harness](slot-rounding-native/pre-fix/independent-failing-script.cjs) and [initial manifest](slot-rounding-native/pre-fix/manifest.json) remain preserved.

The implementation owner fixed expansion to prefer the anchor offset when that offset is valid on an occurrence date; other dates still resolve in the area timezone. The final registered HTTP suite verifies both folds, the persisted canonical series anchor, and a weekly recurrence entering the repeated hour. The independent fold preview now passes for both offsets.

A preliminary rerun on the fixed code had an acceptance-fixture error: a static synthetic group name violated its unique key when reusing the dedicated database. The [preliminary log](slot-rounding-native/preliminary-fixed-candidate/independent-preliminary-fixture-name.txt) is retained and excluded from passing results. The owned harness now adds a UUID to that group name and caches one JWT per actor. Its final 12-group rerun exits zero; no product change was needed for the fixture correction.

## Environment and reproduction

Only the newly created loopback database `company_intranet_slot_rounding_acceptance_test`, port3317, was used. [Read-only identity](slot-rounding-native/final/database.json) confirms MariaDB12.2.2. The database was empty before the initial run and reused for the fixed candidate; migrations are additive/idempotent and fixtures have new IDs. Credentials came from the established isolated integration-test template and remain private under ignored `tmp/`. No production endpoint/database was used, no persistent API was launched, no service was restarted and no rate limit changed. HTTP groups start and close their own loopback listener on an assigned ephemeral port.

Node22.12.0 executes every registered `test:booking` file serially with `--test-concurrency=1`. The runner checks the exact candidate commit and clean tracked backend before each file and compares backend fingerprints before/after. The [manifest](slot-rounding-native/final/manifest.json) records exact commands and exit codes. Independent [command/exit](slot-rounding-native/final/independent-exit.json), [TAP](slot-rounding-native/final/independent-acceptance.txt) and [cleanup](slot-rounding-native/final/independent-cleanup.json) bind that runner to the same commit.

From the repository root with the prepared private environment, local orchestration was:

```powershell
python tmp/phase-review/run-slot-rounding-fixed.py b045c43ff0fbbbe3f4196b2165f1c5a59d287058
python tmp/phase-review/run-slot-independent-fixed.py
```

To reproduce without the private orchestration helper, check out the exact candidate, apply both migrations and run each registered file using the argument arrays in the manifest. Then run the tracked independent harness with that environment, `CANDIDATE_ROOT` set to the candidate checkout, `CANDIDATE_COMMIT` set to the full tested hash, and `SLOT_ACCEPTANCE_CLEANUP` set to a private output path:

```powershell
& $reviewNode "--env-file=$reviewEnv" --test --test-concurrency=1 tmp/phase-review/phase2-parity/scripts/review/slot-rounding-acceptance.cjs
```

The independent harness SHA-256 is `bd18c6fee81cfddcba0dfcfb308df95ce9483fbfaf19ed1bd60321b88244729d`. Private wrappers stay under `tmp/`; the tracked harness contains no credential, session token or production address.

## Registered suite results

Every row has zero failures, skips, cancellations or TODOs and terminal exit zero.

| Registered test file | Groups | Passed | Evidence |
| --- | --- | --- | --- |
| `test/booking.test.js` | 17 | 17 | [TAP](slot-rounding-native/final/booking.test.js.txt) |
| `test/booking-http.test.js` | 9 | 9 | [TAP](slot-rounding-native/final/booking-http.test.js.txt) |
| `test/calendar.test.js` | 10 | 10 | [TAP](slot-rounding-native/final/calendar.test.js.txt) |
| `test/mrbs-import.test.js` | 10 | 10 | [TAP](slot-rounding-native/final/mrbs-import.test.js.txt) |
| `test/display.test.js` | 5 | 5 | [TAP](slot-rounding-native/final/display.test.js.txt) |
| `test/reports.test.js` | 1 | 1 | [TAP](slot-rounding-native/final/reports.test.js.txt) |
| `test/approvals.test.js` | 3 | 3 | [TAP](slot-rounding-native/final/approvals.test.js.txt) |
| `test/batch.test.js` | 10 | 10 | [TAP](slot-rounding-native/final/batch.test.js.txt) |
| `test/policy.test.js` | 9 | 9 | [TAP](slot-rounding-native/final/policy.test.js.txt) |
| `test/series-integrity.test.js` | 18 | 18 | [TAP](slot-rounding-native/final/series-integrity.test.js.txt) |
| `test/notice.test.js` | 4 | 4 | [TAP](slot-rounding-native/final/notice.test.js.txt) |
| `test/lifecycle.test.js` | 9 | 9 | [TAP](slot-rounding-native/final/lifecycle.test.js.txt) |
| `test/metadata.test.js` | 8 | 8 | [TAP](slot-rounding-native/final/metadata.test.js.txt) |
| `test/inactive.test.js` | 4 | 4 | [TAP](slot-rounding-native/final/inactive.test.js.txt) |
| `test/room-fields.test.js` | 6 | 6 | [TAP](slot-rounding-native/final/room-fields.test.js.txt) |
| `test/calendar-settings.test.js` | 9 | 9 | [TAP](slot-rounding-native/final/calendar-settings.test.js.txt) |
| `test/periods.test.js` | 26 | 26 | [TAP](slot-rounding-native/final/periods.test.js.txt) |
| `test/resolution.test.js` | 12 | 12 | [TAP](slot-rounding-native/final/resolution.test.js.txt) |
| `test/resolution-boundaries.test.js` | 3 | 3 | [TAP](slot-rounding-native/final/resolution-boundaries.test.js.txt) |
| `test/reports-advanced.test.js` | 9 | 9 | [TAP](slot-rounding-native/final/reports-advanced.test.js.txt) |
| `test/slot-rounding.test.js` | 8 | 8 | [TAP](slot-rounding-native/final/slot-rounding.test.js.txt) |
| `test/slot-rounding-http.test.js` | 17 | 17 | [TAP](slot-rounding-native/final/slot-rounding-http.test.js.txt) |

The broad suite retains restricted-area/room permissions, current group removal, private report/calendar formats, approvals, quotas, recurrence/series integrity, imports, notification outbox behavior, kiosk credential revocation and simulated offline/stale-state checks. These backend/client-script assertions do not constitute a new real-browser kiosk restart or physical tablet qualification.

## Independent acceptance beyond registered tests

All twelve groups execute against the actual MariaDB-backed HTTP router, except historical MRBS import additionally invokes the actual importer directly with the persisted administrator actor.

| Group | Verified behavior |
| --- | --- |
| Off-grid series metadata | A daily exception and separately moved occurrence survive enabling rounding and a whole-series metadata update; IDs, exact times and exceptions remain intact. |
| Pending approval race | Approval retains an existing off-grid held interval after entry-policy change while a concurrent rounded employee write rejects. |
| Current group removal | A previously permitted editor loses import, approval, booking and detail access immediately using the same cached JWT. |
| Calendar recurrence identity | RRULE, EXDATE and moved RECURRENCE-ID round independently; source ID and recurrence keys survive higher-sequence replacement, idempotent rerun and metadata-only advance. |
| Mixed historical update | An unchanged off-grid occurrence remains exact; only the changed exception follows the new grid. |
| Import/import race | Different raw times from two UIDs normalize into one slot; exactly one source and reservation persist. |
| Edit/maintenance race | A rounded edit and exact closure serialize without overlap or loss of the losing original booking. |
| Recurring import/edit race | The winner reserves every date atomically; the losing series retains prior occurrences when applicable. |
| MRBS source history | Dry-run/apply retain exact off-grid UTC timestamps and source IDs; rerun does not duplicate and future-entry policy maps to round. |
| Explicit fold | First and second London repeated-hour offsets retain their distinct UTC identities in recurring previews. |
| Rounded batch | Internally conflicting normalized entries reject the complete preview/write; adjacent normalized entries succeed. |
| Multi-event import | One normalized conflict rejects all submitted UIDs without partial reservations or source identities. |

Finally, the independent harness restored the exact original calendar-settings payload, restricted all12 owned fixture areas and deactivated all3 synthetic actors. History/audit rows remain in this isolated database. See [cleanup](slot-rounding-native/final/independent-cleanup.json). No production settings, accounts or reservations changed.

## Limits and open gate

No unresolved backend defect remains from this acceptance batch. This report does not qualify frontend screenshots, TypeScript or Vite; the implementation lead owns those separate checks. No new browser, physical tablet, Safari/Firefox or production-runtime test ran here. Prior browser/combined-Whiteboards evidence remains tied to its own commits. The live MRBS version/configuration, employee-role source comparisons, representative production-export reconciliation and other pending matrix rows require their own evidence. This batch does not close ADMIN-02 or the full parity gate on its own; the pull request remains draft until the matrix gate passes.
