# Independent quota acceptance

**15 independent API checks pass** at native quota candidate `8ec83c94c280792944b68a0cdb8bb1aebf11c097`, with zero failures, skips or cancelled tests and process exit zero. The first run discovered a real whole-series metadata quota bypass; its failing result is preserved alongside the passing regression. This evidence qualifies the cases below, not the full MRBS parity gate.

The tracked runner is `scripts/review/quota-acceptance.cjs`, SHA-256 `4a2013e072aec6d6356a417903678517d7b56e07435ada4f63fadc17821254da`. See the [terminal result](quota-independent/acceptance-8ec83c9.txt), [before/after source fingerprints](quota-independent/acceptance-8ec83c9-manifest.json) and [summary manifest](quota-independent/manifest.json).

## Environment and reproduction

The new local database `company_intranet_quota_independent_test` uses MariaDB 12.2.2 on `127.0.0.1:3317`. The native and booking migrations each completed with exit zero before the first run. No Whiteboards schema, production database, fixed API service or browser was needed. The private environment is `tmp/phase-review/quota-independent.env`; it reuses only the local connection credentials and has a fresh test JWT secret. Credentials are excluded from this evidence.

The runner mounts the real booking router with its current persisted-user `verifyToken` checks on an ephemeral loopback port. It deliberately excludes the outer application's global middleware, rate limiter and login flow. Tokens are generated once per synthetic actor and retained through the membership-removal check. This supplements the separate full-middleware browser and registered backend evidence; it does not reproduce those checks.

The exact Node arguments and working-tree locations are recorded in the [exit record](quota-independent/acceptance-8ec83c9-exit.json). The executed wrapper was `python run-quota-independent-fixed.py` from `tmp/phase-review`; its [private-path-only reproduction copy](quota-independent/reproduce.py) contains no credential. Supply an equivalent private environment against a dedicated local database, run the native and booking migrations, then execute the wrapper. The runner rejects any other database name, host, port, commit or dirty tracked backend source. It hashes all tracked backend source, tests and package files before and after execution and requires equality.

## Findings and independent cases

| Case | Actual evidence |
| --- | --- |
| Area quota on metadata type changes | An exempt two-occurrence External series cannot become charged Internal when future count and duration limits are zero; HTTP 409 and both stored types remain External. |
| Edited series exclusions | Replacing the remaining cohort excludes exactly those rows. A detached occurrence still consumes quota; an oversized replacement rolls back and an allowed replacement preserves the detached row. |
| Area concurrency | Three simultaneous writes into three rooms under one area with count two persist exactly two reservations and reject one. |
| Global concurrency | Simultaneous writes into different areas under global count one persist exactly one reservation. |
| Pending and approval | A pending booking, approval and owner edit retain one charged reservation. Approval of the existing held booking remains possible after a lowered limit; a new booking is rejected. |
| Named periods and lowered limits | A named-period proposal bypasses clock-duration limits even when existing clock usage exceeds a newly lowered global duration limit. Count limits still reject the next period. |
| Independent exemptions | Explicit empty count or duration exemption arrays override the legacy type fallback. Being exempt from one constraint does not bypass the other. |
| Global fallback | A type previously exempt through the room fallback becomes charged when the global count-exemption list is explicitly empty. |
| Half-hour DST | A Lord Howe 23.5-hour day consumes exactly 1,410 elapsed minutes; another minute in that day is rejected, while an adjacent next-midnight minute is permitted. |
| Civil week boundaries | A London spring-DST booking combines with Monday usage under Sunday week start; changing to Monday week start separates the windows correctly. |
| Mixed area timezones | Global daily usage is clipped in the proposed area's timezone across New York, London and Tokyo. |
| Current group membership | The same editor JWT loses restricted-room writes and private detail access immediately after its group membership is removed. The editor role alone supplies no booking-management exemption. |
| Global metadata quota | Converting an exempt series to a charged type also rechecks the global quota and leaves the original series unchanged on rejection. |
| Metadata/write race | A simultaneous metadata conversion and new reservation serialize their shared area quota: exactly one charged reservation remains, with one request rejected. |
| Mixed historical cohort | A metadata-only series edit preserves different existing types and evaluates each planned occurrence's type, rather than charging every row as the selected/default type. The persisted mixed-type fixture is created directly for this test and does not claim importer parity. |

Quota failures are checked for private-title/note leakage. State is read back after rejected writes and races. The tests exercise the native area/global policy semantics; no new MRBS baseline run was performed in this batch, and deployment-specific policies remain subject to the central matrix.

## Preserved failure and fix boundary

At `5637d171d087311857f9206fa642c4809e712974`, the original 12-case run ended with 11 passes and one failure. A normal owner created an exempt External daily series, then used a revision-checked `scope: series` edit with `preserve_schedule: true` and type Internal. The request returned HTTP 200 and changed both rows despite future count/duration limits of zero. This was a product failure. See the [original terminal log](quota-independent/preliminary-5637d17.txt), [original exit](quota-independent/preliminary-5637d17-exit.json) and [exact original 12-case runner](quota-independent/preliminary-5637d17-harness.cjs), SHA-256 `d975b4ee5483c9ffa3513d90a549c6b9fb3edffa7ba0a427e6a57974f94d54c0`.

The lead's fix at `8ec83c94c280792944b68a0cdb8bb1aebf11c097` applies the same area/global quota path before preserved-schedule previews and writes, using each planned occurrence's type and kind. The independent rerun adds the global-only conversion, concurrent conversion/write and mixed-type cohort regressions. It passes all 15 cases without product edits by this verification agent. The original failure remains separate and is not counted as a passing result.

## Cleanup and limits

Cleanup restores the exact original global/calendar policy values and reads them back, restricts all 19 owned areas, deactivates all three synthetic actors and verifies those states. Booking/audit history remains only in the dedicated local database. The immutable commit and all tracked backend hashes match before and after the run.

There were no production requests, merges, deployments, service restarts, rate-limit changes or browser/device claims. This batch does not independently rerun every registered backend test, imports, reports or the full MRBS end-to-end comparison. Those remain governed by the separate evidence and central parity gate.
