# Independent integrated quota/report acceptance

At immutable native commit **`75e5593bfe295b4fec466a0f74025fd98cd2916c`**, all **240 registered booking tests and two registered authentication tests pass**, with zero failures, skips, cancellations or TODOs. Four supplementary independent policy tests also pass at the same commit. These are separate runs and distinct suites; the earlier quota passes are not added again to these totals.

The booking and authentication commands are taken from the candidate's actual `backend/package.json`, rather than a hand-selected subset. [Registered manifest](quota-reports-acceptance/manifest.json), [supplementary manifest](quota-reports-acceptance/policy/manifest.json), [supplementary terminal](quota-reports-acceptance/policy/quota-report-policy-acceptance.txt), [source and cleanup read-back](quota-reports-acceptance/policy/quota-report-policy-manifest.json), [packet fingerprints](quota-reports-acceptance/evidence-manifest.json). The manifests record exact commands, per-file counts, timestamps and every tracked backend source/test/package SHA-256 before and after; the fingerprints match.

## Environment and boundaries

The frozen worktree is `tmp/phase-review/quota-reports-acceptance` on `review/quota-reports-acceptance`. It remained clean at the tested commit. Node **22.12.0** runs against the existing dedicated local database **`company_intranet_quota_reports_acceptance_test`**, MariaDB **12.2.2** on **`127.0.0.1:3317`**. Native and booking migrations both exited zero before the registered suites. The private environment stays under the main repository's `tmp/phase-review`; no credentials, sessions or employee data are included in this packet.

Following the interruption, process and TCP inspection established that the former MariaDB process and port were absent. The existing datadir was then reopened with its original configuration, bound to loopback; normal crash recovery completed and the server reported ready. There was no deletion, reinitialisation, rate-limit change, unrelated process stop, production request, merge or deployment.

The supplementary runner mounts the real booking router, including persisted-current-user `verifyToken`, on an ephemeral loopback HTTP port. It retains the same JWT while grants and group membership change. It excludes the outer application's login flow, global middleware and rate limiter. Full-middleware UI qualification remains separate; this packet does not claim a browser, visual, production SMTP/calendar client or physical tablet check.

## Supplementary independent scenarios

| Scenario | Observed result |
| --- | --- |
| Room management versus role and overlap | An editor without a management grant is rejected by enabled zero area/global count and time quotas. An explicit room `manage` grant permits the reservation. An overlapping second reservation is still rejected. Removing that grant makes the same JWT subject to quota again. An administrator can create an adjacent reservation under the default management exemption. |
| Approval-only permission and held quota | A private pending reservation consumes the configured count/time allowance. An ungranted editor cannot approve it. An explicit `approve` grant permits approval but does not permit that actor to create a new booking against zero quota. Lowering the limits to zero does not charge the already-held pending reservation a second time on approval. The approved row remains a single active reservation; cancellation releases its usage. |
| Managed iCalendar import and current identity | An editor without `manage` cannot dry-run or apply an import. An explicit group management grant permits a three-occurrence private series import despite zero quotas, through the intentional manager exemption. Dry-run writes no reservation; imported occurrences belong to the mapped persisted owner, and an identical rerun skips rather than duplicates them. Their owner's next normal booking is refused after the limits are raised to exactly the imported usage. Removing the group membership immediately denies further imports with the same JWT and re-redacts the already imported private report rows to Busy. |
| MRBS migration and historical quota usage | A non-admin cannot use the migration dry-run. An administrator's dry-run creates no reservation. Apply is refused when disabled and also when `NODE_ENV=production`, even when explicitly enabled. A temporary opt-in **in this owned local database only** imports the synthetic record under its stable mapped owner and source ID. A rerun skips it, the imported enabled-zero monthly quota persists, and the mapped owner's next booking is rejected. The opt-in/environment variables are restored in `finally`. |

The last case exercises the existing service-only migration apply path; it does not add an HTTP apply endpoint, perform production migration or resolve deployment owner mappings. The iCalendar import is the existing room-manager workflow, with overlaps checked independently of policy exemptions. Private titles/notes are asserted absent from quota errors and from the report after detail access is revoked.

The new run restored and read back the exact original global/calendar settings, restricted all four owned synthetic areas and deactivated all three owned actors. Booking/audit history is retained solely in the dedicated local database. Registered suites have their own existing fixture lifecycles; this four-area cleanup claim applies to the supplemental run.

## Preserved preliminary harness failures

Two initial supplemental attempts each passed the first three scenarios and failed in the final migration scenario before reaching its quota check. The fixture initially inherited the normal 365-day advance limit, so a 2030 proposal correctly returned 400. After disabling that limit in the source export fixture, the proposal still used native default type `Internal` against imported source type `I`, again correctly returning 400. The final fixture explicitly disables those source notice limits and submits allowed type `I`; all four tests then pass. No product code changed.

The [advance-window failure](quota-reports-acceptance/policy-fixture-window-failure/quota-report-policy-acceptance.txt) and [source-type failure](quota-reports-acceptance/policy-fixture-type-failure/quota-report-policy-acceptance.txt), including their own script fingerprints and cleanup records, remain in the packet. They are not represented as product defects or additional passing tests.

## ADMIN-04 closure assessment

This batch closes the previously unqualified **native manager/import/approval** cases in the quota backlog, at the stated commit. Combined with [native interval quota evidence](quota-native.md), the [15-case independent quota acceptance](quota-independent.md) and the [65-case pinned arithmetic differential](quota-source-differential.md), it supports civil clipping, independent exemptions, enabled zero/seconds, current identity, area/global scope, recurrence edits/exclusions, active-status accounting and concurrent quota decisions.

**Do not mark the entire ADMIN-04 row verified from this packet.** The pinned upstream quota evidence currently executes actual helper/SELECT behaviour and inspects the forms without submitting them. The user's completion gate additionally requires enabled full-handler/end-to-end source comparisons. A local MRBS fixture with quota settings enabled must still exercise persisted create/edit/recurring quota outcomes against the equivalent native fixture. This is local verification work, not an unavailable production dependency.

The source `auth['admin_must_obey_policies']=true` option also remains an unimplemented native setting under **ADMIN-03**. This batch verifies the native default management exemption only. If that option is included in the ADMIN-04 contract, its quota effect must stay explicitly open with ADMIN-03. Live installation settings/version drift belong to the deployment rows and do not prevent the remaining independent local tests. The documented named-period clock-duration correction remains a disclosed difference rather than a claim of identical source-handler behaviour.

Reports' existing privacy protections are reconfirmed here through one imported private series and same-token group removal. This does not close REPORT-01/02/04 typed-filter, formatting, email-copy or other presentation gaps.

## Reproduce

The checked-in runners are [quota-reports-acceptance.py](../../../scripts/review/quota-reports-acceptance.py) and [quota-report-policy-acceptance.cjs](../../../scripts/review/quota-report-policy-acceptance.cjs). Prepare the frozen worktree and its established dependencies, then privately create `tmp/phase-review/quota-reports-acceptance.env` with the owned loopback database connection and a synthetic JWT secret. The runner refuses another database name, host, port, dirty backend or commit mismatch.

From the main repository root:

```powershell
python tmp/phase-review/phase2-parity/scripts/review/quota-reports-acceptance.py 75e5593bfe295b4fec466a0f74025fd98cd2916c
```

The default command now runs both migrations, all registered booking/auth files and the four supplemental scenarios. To rerun only the supplemental cases against the already migrated owned database, add `--policy-only`. The published registered suite was executed before the supplemental scenarios were appended to the reproducer; exact original per-file commands are retained in its manifest. Keep prior results before reproducing because the runner writes to the same ignored results location.
