# ADMIN-04 source/native quota arithmetic differential

Source: MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`. Native arithmetic module: `backend/src/booking/quota-intervals.js` from **`5637d171d087311857f9206fa642c4809e712974`**. The runner executes that worktree's actual module after comparing its bytes to the frozen Git blob. The integrator may edit `service.js` independently; this packet does **not** qualify any such service change.

Result: **64 matching arithmetic cases**, plus **one deliberately different named-period clock-duration control**. The complete run contains **65 cases, 68 prefix decisions and 81 source/native window comparisons**, with **zero unexpected mismatches**. The intentional period difference is recorded as two observations (quota decision and proposed usage), not silently counted as a match.

Evidence: [inputs](quota-source-differential/cases.json), [actual pinned helper/query results](quota-source-differential/source-results.json), [actual native module comparisons](quota-source-differential/native-results.json), [source probe](quota-source-differential/source-probe.php), [source reproduction](quota-source-differential/reproduce.py), [native reproduction](quota-source-differential/compare-native.cjs), [pins](quota-source-differential/pins.json), and [manifest](quota-source-differential/manifest.json).

## What actually ran

The source probe loads the actual pinned `check_interval`, `get_entry_times_by_user`, calendar boundary and vocabulary helpers. Its PDO adapter starts **`START TRANSACTION READ ONLY`**, allows only `SELECT`, captures executed SQL/bindings/returned synthetic rows, and rolls back. It reads the existing local source connection configuration privately; no credentials are emitted. `ReflectionFunction::getStaticVariables()` reads actual source existing/proposed quota accumulators after each proposal, including cases that stop early on violation. No source function body is copied or reimplemented to obtain expected arithmetic.

An explicit **process-local clock stub** supplies a fixed `MRBS\time()` instant, and the native `windows(...,now)` receives exactly that instant. This permits reproducible existing-ongoing future checks against existing2030 reservations without changing the source wall clock, settings or data. Timezones, thresholds, week starts and exemption lists are also process-local. No HTTP handler, native API, browser, account session, email, source write, database migration or service restart runs.

The native runner imports the actual frozen native module with `require()`, calls its exported `windows` and `usage`, and compares:

- UTC interval boundaries and each actual source-observed window;
- existing clipped usage from actual typed fixture inventory versus the source's real filtered `SELECT` and accumulator;
- cumulative proposed usage after each serial proposal;
- enabled count/second-limit decisions, including equality and zero.

Fixture owner/area/active/edit-exclusion selection in the runner is an explicit **test input mapping**, not execution of native `service.js` SQL. No permission, stable-ID mapping or native scope-filtering claim follows from those filters. Source early-return cases compare each window actually reached; successful cases also require the complete source/native window set to agree. The native output records this distinction instead of claiming later source windows ran after an earlier refusal.

The source configuration stays byte-identical. Its SHA-256 is `38f95146886eb2098afe6168d47312e6162d93e89813647045a0058a680a1728`. Runtime `functions.inc` and `mrbs_sql.inc` are separately checked against the pinned blobs, normalizing CRLF only. All owned new files are in this packet; the frozen earlier policy packet, native/source code, schema and central matrix remain untouched.

## Compared behaviour

| Coverage | Actual differential finding |
|---|---|
| Earlier quota packet | All **25 quota cases** from the earlier54-case policy/helper packet are reconstructed and rerun. The other29 earlier cases concern notice/date policy, raw queries or period notice adjustment and are outside this pure interval module's contract. |
| Existing overnight clipping | Two existing25-hour bookings count in each touched civil interval; only overlapping seconds consume that interval. Exact21-hour total passes and20-hour limit fails for the selected existing-data proposal. Native no longer selects only entries starting inside the interval or sums their full durations. |
| Multi-interval proposals | Day/month/year boundary crossings, exact-midnight adjacency and multiday proposal prefixes produce the same touched half-open intervals, overlap counts and clipped durations. Second-precision proposals ending exactly at midnight do not consume the following day. Multiple proposed occurrences accumulate before the aggregate decision. |
| Week convention | All seven configured week starts run in Johannesburg; earlier actual fixture cases additionally distinguish Sunday from Monday weeks. Native UTC bounds agree with the source's civil `mktime` bounds. |
| DST | Day/week/month/year cases cover London fall-back25-hour day, Lord Howe spring23.5-hour and fall24.5-hour days, and Johannesburg year crossing. Earlier source spring London23-hour exact/one-second-lower limits rerun. These compare elapsed quota usage, not nominal duration labels, recurrence generation or invalid-time submission handling. |
| Future | Ongoing proposals clip at the fixed current instant. Two existing25-hour bookings ongoing at `2030-02-15T12:00:00Z` are returned by actual source future queries and contribute remaining time only. Completely historical proposals produce no future windows. |
| Area/global and cross-zone inputs | Bob's existing bookings span areas; area-only and global totals differ as expected. Global inventory is evaluated with UTC, Johannesburg and New York proposal-area civil bounds. This verifies arithmetic over independently scoped fixture inputs; native persisted site/global policy routing still needs API evidence. |
| Existing named periods | Actual source duration queries exclude existing period-area records, while count queries include them. Native `usage` matches that distinction for the same mapped entries. |
| Type exemptions | Existing/proposed exemptions, separate count and duration lists and non-inheritance between the two are exercised. Native count and duration usage independently match actual source results. |
| Zero and second limits | Enabled zero count/duration reject positive nonexempt clock use. Exact seconds pass; one-second-lower limits fail. Schema/UI precision and round trips are outside this pure helper run. |
| Edit exclusion | Actual source query excludes entry1 and native arithmetic receives the correspondingly excluded fixture set. This does not prove native service exclusions, recurrence-ID replacement or series transaction integrity. |

## Explicit named-period difference

`period-clock-duration-intentional-difference` proposes ordinal `12:01-12:02` in source period room4 with an enabled zero clock-duration limit. Actual source `check_interval` adds **60 raw ordinal seconds** and reports a violation. Actual native `usage` adds **zero elapsed clock-duration use** for `period:true`; its service deliberately bypasses clock-duration quotas for period proposals. Count usage remains supported separately.

This is the previously documented source inconsistency: source UI/documentation calls these time totals clock-mode-only, and its query excludes existing period bookings, but the isolated source helper still adds proposed raw coordinates. This probe proves that helper discrepancy without submitting a period booking. The native behaviour is an explicit correction; it is not a claim that the source full-handler workflow was exercised or that every period policy matches.

## Completion boundary and reproduction

This packet supports **ADMIN-04 arithmetic only**. ADMIN-04 remains open for actual user/room-manager/admin policy paths; current group/owner identity; native room/area/global query selection; maintenance/cancelled/disabled/pending/tentative/private fixtures; stored recurrence exclusions; preserved-schedule edit paths; imports/approvals; concurrent cross-room quota attempts; atomic rejection/rollback and UI precision/configuration. Existing active fixture records have no pending/tentative/private/disabled alternatives, so those predicates remain code-reviewed or separately tested elsewhere, not proven here. The integrator's evolving `service.js` and its tests need their own tested commit and evidence.

From the main repository root:

```powershell
python tmp/phase-review/phase2-parity/docs/review/phase-2/quota-source-differential/reproduce.py
& 'tmp/phase-review/node-runtime/node-v22.12.0.exe' tmp/phase-review/phase2-parity/docs/review/phase-2/quota-source-differential/compare-native.cjs
```

The source must be the pinned checkout/container with the existing synthetic fixtures; the native `quota-parity` worktree must contain the frozen pure module bytes. A newer candidate HEAD is acceptable only when the imported module still exactly matches the frozen blob; it does not extend this verification to newer service changes. Results stay under the main repository's `tmp/phase-review/quota-source-differential`. No new external dependency blocks this arithmetic comparison. No TypeScript/build, native API/concurrency suite or whole parity-row verification is asserted.

