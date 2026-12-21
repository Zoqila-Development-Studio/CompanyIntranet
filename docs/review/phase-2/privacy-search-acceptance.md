# Independent privacy and employee-search acceptance

The immutable native candidate **`75e5593bfe295b4fec466a0f74025fd98cd2916c`** has **nine passing and three failing acceptance tests** in this batch. There are no skipped, cancelled or TODO tests. The Node test process exits **1**; this is an incomplete parity result, not a green gate. The failures preserve the pinned source expectations and require implementation work.

[Terminal output](privacy-search-acceptance/acceptance.txt), [execution manifest](privacy-search-acceptance/manifest.json), [runtime/source fingerprints, observations and cleanup](privacy-search-acceptance/source-cleanup-manifest.json), [packet hashes](privacy-search-acceptance/evidence-manifest.json), [exact runner](../../../scripts/review/privacy-search-acceptance.cjs).

## Exact environment

The new worktree `tmp/phase-review/privacy-search-acceptance`, branch `review/privacy-search-acceptance`, remains clean at the tested commit. The new owned database is `company_intranet_privacy_search_acceptance_test` on **127.0.0.1:3317**, MariaDB **12.2.2**, with Node **22.12.0**. Both migrations completed successfully; their logs are preserved in the initial run directory. All fixtures are synthetic and created with new stable IDs.

Tests mount the real booking routes and persisted-user `verifyToken` middleware on an ephemeral loopback HTTP port. The same JWT is retained while grants, group membership and account status change. The outer login/global middleware/rate limiter is deliberately excluded. This is API/generator evidence, with no browser, user-preview, production, SMTP or physical-device claim. The shared user preview and the print agent's browser service were not accessed.

All tracked backend source, tests and package files have identical SHA-256 maps before and after both runs. The source checkout is pinned to MRBS **1.13.2**, **`87e8b90a77554915cf0386fae1abd343e01969b3`**. Its relevant inspected files remained unchanged. Source expectations in this batch come from **read-only source inspection**, not a newly executed MRBS handler or a live installation setting. [Reference digests](privacy-search-acceptance/source-reference-digest.json).

## Passing native scenarios

| Test | Actual checks |
| --- | --- |
| Owner/detail/manage/admin matrix | Real private list and direct-detail requests reveal content to the owner, explicit detail grantee, explicit room manager and administrator. Ordinary viewers and ungranted editors get Busy with the exact reserved UTC interval. Hidden custom fields remain owner/manager-only; a details-only grantee receives visible custom values without hidden values. |
| Private search oracles | Hidden title, notes, owner ID/name/email and custom values do not match employee search or report search for a viewer. Title, notes, creator, type, private flag and both visible/hidden custom report filters also return no private match. Busy search retains the reserved interval; `mine=true` is scoped to the current account. |
| Positive employee search | An authorised detail viewer finds the reservation by title, notes, type, stable owner ID, persisted owner name and email. An adjacent area-local date range excludes it. This passing test intentionally does not claim custom-field search. |
| Every report generator | Actual JSON, CSV, XLSX, PDF, HTML and iCalendar responses contain Busy without private title, notes, owner ID/email or custom values. XLSX bytes are parsed with ExcelJS. The PDF response has a valid PDF header, and text emitted through the actual PDFKit generator is inspected through a temporary test-only observer; raw compressed PDF-byte absence alone is not used as proof. |
| Same-session detail-group removal | The existing editor JWT immediately loses private direct, report and calendar-export content after its detail-group membership is removed; hidden-title search then returns no result. |
| Area plus room gates | A room detail grant alone cannot bypass a restricted area's availability requirement. Area availability permits Busy, while area details enables the existing room detail grant. Removing area details immediately restores Busy. Audit/device management remains forbidden to the ungranted editor. |
| Subscription permissions and lifecycle | A room-scoped subscription initially has current detail access. Removing its group detail grant produces a Busy feed; removing the membership removes all events. An inactive account loses both its feed and authenticated API access. Reactivating the account does not undo explicit subscription revocation. The URL credential and JWT never enter the evidence. |
| Direct unauthorised writes | A viewer cannot modify another owner's private booking. An ungranted editor cannot cancel, approve, reject, request more information or provision a device. Unauthenticated direct-detail/report requests fail; the original pending booking remains unchanged. |
| `private_override` API configuration | All three values, `none`, `private` and `public`, persist through the actual administrator area-policy endpoint and are returned in the effective room policy. This corrects an overbroad suspicion that the backend setting was absent. It does **not** verify a structured UI control or every effect on existing entries. |

## Preserved parity failures

### BOOK-05: mandatory/default privacy semantics

Pinned source: [edit_entry_handler.php:366–383](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L366), [area defaults:271–302](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/areadefaults.inc.php#L271). Its complete save rule is:

| Source mode | Ordinary employee | Booking administrator |
| --- | --- | --- |
| Privacy enabled; mandatory off | Submitted private value | Submitted private value |
| Privacy enabled; mandatory on | Configured default, including false | Submitted private value |
| Privacy disabled; mandatory off | False | False |
| Privacy disabled; mandatory on | Configured default | Configured default |

The separate source override subsequently treats every entry as private/public, or retains the stored flag for `none`; [functions.inc:2771](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L2771). The source form's default selection supplies the configured default in ordinary new-booking flows; this table concerns the actual submitted boolean handled by the server.

Seven real native create requests and database read-backs exercise the enabled-mode cases:

| Actor; mandatory; default; submitted | Source expected | Native stored |
| --- | --- | --- |
| Employee; off; false; true | true | true |
| Employee; off; true; false | false | false |
| Employee; on; true; false | true | true |
| Employee; on; false; true | **false** | **true** |
| Employee; on; false; false | **false** | **true** |
| Administrator; on; true; false | **false** | **true** |
| Administrator; on; false; true | true | true |

Native `privateMandatory` always forces true, including for an administrator. Its current structured UI calls this **Always private**, which describes that native behaviour but does not provide the source's mandatory-default workflow. The source importer maps `private_mandatory` directly to this field, so simply retaining that label does not reconcile source settings where the mandatory default is false. The lead must implement the source-equivalent controls/server rule or provide an explicit, verified native mapping. The failing truth-table assertion remains unchanged.

### BOOK-06: visible custom values absent from employee search

Pinned [search.php:247–273](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/search.php#L247) includes character custom-field values and matching labels from associative select-option configuration. An authorised native detail viewer receives `public_text=PVS_VISIBLE_CUSTOM_VALUE` from the direct booking API, but employee `search=PVS_VISIBLE_CUSTOM_VALUE` returns **zero** matches instead of one. The positive search assertion fails without exposing anything to an unauthorised viewer.

Native free-text search currently searches title/notes/type/organiser fields without permitted custom values. The inspected native booking custom-field schema also has no source-equivalent associative-choice configuration. That label-search gap is a **static configuration/model finding**, not a tested native configured-choice workflow. When implementing it, search only the currently authorised values and labels after redaction; the passing private-oracle cases must stay green.

### BOOK-05: missing privacy-enabled configuration

MRBS `private_enabled` controls whether employees can choose the private flag; when disabled, mandatory/default rules still apply as shown above. The proposed native equivalent `privateEnabled=false` is rejected by the actual policy endpoint with **400: Unrecognized key(s)**, and inspection of the strict policy schema and structured controls finds no alternative setting. The failing assertion expresses this missing capability; it is not a claim that `privateEnabled` was a previously supported public API property.

`privateOverride` is different: that backend configuration **does** round-trip successfully, and the importer maps it. The current structured Admin Panel lacks a dedicated override selector, leaving advanced policy JSON as its configuration route. Existing-entry override semantics and the choice between stricter native detail grants and source public visibility require explicit mapping and verification before full BOOK-05 closure. This batch does not label stricter native availability/detail separation as a private-content disclosure.

## Row recommendations

- **BOOK-05: remains in progress.** Preserve the mandatory/default and enabled-setting failures. The structured override workflow and effective treatment of existing entries also need qualification. Positive native access/redaction checks alone do not establish full privacy-settings parity.
- **BOOK-06: remains in progress.** The visible-custom-value search failure and associative-choice label capability remain unresolved, in addition to any broader search UI/format comparisons.
- **AUTH-02: existing verified status is supported by the additional actual current-grant/group checks.** This packet adds area-plus-room and subscription evidence; it does not independently retest every authorisation workflow.
- **REPORT-03: existing verified privacy status is supported for the tested native permission contract.** All six generators and same-session revocation remain private-safe. Missing source privacy configuration stays explicit under BOOK-05 rather than being silently represented as verified here.

No new row is recommended for closure. No product, matrix, schema or shared permission/transaction logic was edited by this verifier.

## Cleanup, initial run and reproduction

The final run restores the original global policy, deactivates and restricts all **17** owned areas, deactivates all **six** owned accounts, removes their group memberships and revokes their subscriptions. These states are read back. Synthetic booking/audit history remains only in the owned local database. The initial 11-test run had the same three genuine failures and eight passes; its [exact executed harness](privacy-search-acceptance/initial-11/acceptance-harness.cjs) and logs are preserved. The final run adds the successful override round-trip scenario. Do not sum repeated tests as extra passing coverage.

Prepare the frozen worktree, existing dependencies and a private `tmp/phase-review/privacy-search-acceptance.env` with only the owned loopback database and a synthetic JWT secret. Run the native and booking migrations against it if required. From the main repository root:

```powershell
$env:CANDIDATE_ROOT = (Resolve-Path -LiteralPath 'tmp/phase-review/privacy-search-acceptance').Path
$env:CANDIDATE_COMMIT = '75e5593bfe295b4fec466a0f74025fd98cd2916c'
$env:PRIVACY_ACCEPTANCE_OUTPUT = (Join-Path (Get-Location) 'tmp/phase-review/privacy-search-acceptance-rerun.json')
& '.\tmp\phase-review\node-runtime\node-v22.12.0.exe' '--env-file=tmp/phase-review/privacy-search-acceptance.env' --test --test-concurrency=1 'tmp/phase-review/phase2-parity/scripts/review/privacy-search-acceptance.cjs'
```

The runner refuses an unexpected commit, dirty tracked backend, different source pin, host, port or database. It must currently return exit 1 with the three documented failing assertions. Preserve that result until the lead supplies a separately committed fix; do not change the expected outcomes to make the current candidate green.
