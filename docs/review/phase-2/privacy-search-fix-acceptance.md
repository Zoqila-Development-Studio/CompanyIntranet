# Independent privacy/search fix acceptance

At immutable candidate **`47b84937d97dd36005fa784f98b0c1cb52f30978`**, all **19 independent real-route acceptance tests pass**. Every test registered in its actual backend package also passes: **246 booking tests plus two authentication tests**, **248 total**. Both runs have zero failures, skips, cancellations or TODOs. The wrapper exits zero.

The [original nine-pass/three-failure packet](privacy-search-acceptance.md), its exact runner, logs and frozen `75e5593` worktree remain unchanged. This packet qualifies the subsequent fix; it does not replace or relabel the original failures.

[Independent terminal](privacy-search-fix-acceptance/acceptance.txt), [registered suite manifest and per-file commands](privacy-search-fix-acceptance/manifest.json), [source fingerprints, detailed observations and cleanup](privacy-search-fix-acceptance/source-cleanup-manifest.json), [packet hashes](privacy-search-fix-acceptance/evidence-manifest.json), [new runner](../../../scripts/review/privacy-search-fix-acceptance.cjs).

## Frozen environment and scope

The clean read-only verification worktree is `tmp/phase-review/privacy-search-fix-acceptance`, branch `review/privacy-search-fix-acceptance`, fixed at the commit above. The separate owned database is **`company_intranet_privacy_fix_acceptance_test`** on **127.0.0.1:3317**, MariaDB **12.2.2**, with Node **22.12.0**. Both native and booking migrations exited zero. Source/test/package hashes match before and after the entire registered run, and also match the independent runner's fingerprints. The independent harness bytes did not change during execution.

Tests mount the real booking routes and persisted-current-user authentication on an ephemeral loopback HTTP port. They retain the same JWT when permissions change. The outer login flow, application-wide middleware and rate limiter are deliberately excluded. No browser, user preview, print-agent browser, production server, email transport or physical device was accessed. No product or matrix files were edited by this verifier. TypeScript/build verification belongs to the lead's separately recorded checks, not this API packet.

Pinned MRBS remains **1.13.2**, **`87e8b90a77554915cf0386fae1abd343e01969b3`**. Its relevant inspected source files remain byte-identical before and after this run. This batch derives source contracts by read-only inspection; it does not claim a newly executed upstream handler or knowledge of live installation settings.

## Previously failing contracts

The extended runner retains all 12 original expected behaviours, without changing the assertions to fit the earlier implementation. Its enabled-mode fixtures now state `privateEnabled=true` explicitly, which matches both the original expected mode and the native compatibility default.

- **Mandatory/default privacy:** the seven original create/read-back cases now match the source rule, including employee forced-public defaults and enabled-mode administrator choice.
- **Custom-value employee search:** an authorised detail viewer now finds the visible stored custom value that its direct-detail response contains.
- **Privacy-enabled configuration:** the actual policy endpoint now accepts the setting. Separate disabled-mode booking requests below verify its effect, rather than treating schema acceptance alone as sufficient.

The original role matrix, private search-oracle checks, date/organiser search, all six export formats, same-session revocation, area-plus-room gating, subscriptions, direct unauthorised writes and all three override configuration values also remain green. XLSX is parsed, and actual PDFKit-emitted text is inspected alongside the valid PDF response header; compressed-byte absence alone is not the privacy check.

## Seven added independent scenarios

| Scenario | Actual native result |
| --- | --- |
| Existing-entry effective override | For both stored flag values, the administrator cycles `private`, `public` and `none` through the actual area-policy API after reviewing/acknowledging future reservations. Owner/detail/admin direct responses and reports show the effective flag. Their iCalendar reports and a room subscription use the matching CLASS value. SQL read-back confirms that the reservation's stored flag, revision and times remain unchanged. Availability-only users retain Busy and reserved time through every override; public override does not grant a native detail permission. |
| Disabled-mode truth table | Twelve real create/read-backs cover employees, explicitly granted room managers and administrators. With privacy disabled and mandatory off, the stored flag is false even when the submitted flag/default is true. With mandatory on, all three actors use the configured default, including false. |
| Preserved-series employee edits | Two existing two-occurrence series exercise both mandatory-default directions. Changing current policy then editing the series metadata forces the current default, while preserving the exact original occurrence IDs, times and stable owner IDs. |
| Explicit manager choice and revocation | An ungranted account cannot edit another owner's series. An explicit room management grant permits choosing public in enabled mandatory mode; the owner remains unchanged. Removing that grant makes the same JWT unable to edit the series again. |
| Value-only authorised search | The current detail viewer can search a visible custom value, but cannot match the hidden value or the field's internal key. Its owner can search the owner's hidden value. Removing the detail grant immediately removes the visible-value search match with the same token. |
| iCalendar CLASS versus editor settings | Eight manager imports cover absent, PUBLIC, PRIVATE and CONFIDENTIAL classification under two enabled/mandatory/default/override configurations. Dry-runs write no reservation. Each actual two-occurrence import stores CLASS-derived raw flags under the mapped stable owner, independently of ordinary editor privacy rules. Direct/report reads use effective override privacy without changing raw flags or revisions. |
| MRBS data migration | A synthetic administrator dry-run writes no reservations. The guarded local service-only apply imports `private_enabled=false`, mandatory/default true and public override, while retaining historical raw entry bits `[false,true]`. Reads return effective public classification. Source IDs and owners persist, and a rerun skips both entries without rewriting them. The local apply opt-in is restored afterwards. |

The import distinction follows pinned [import.php:391](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/import.php#L391), [CLASS handling:492–494](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/import.php#L492) and [room-locked booking invocation:639–673](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/import.php#L639). That handler does not apply the ordinary [edit handler's enabled/mandatory/default rule](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L366). Read-time override is the separate [is_private_event helper](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L2771). These are static source references supporting actual native test expectations, not an upstream runtime-import claim.

The retained native permission model is deliberately explicit: availability and details are separate persisted grants. A source-style public classification does not automatically open content to an availability-only intranet account. This mapping is tested here rather than silently inferred from the raw privacy bit.

## Cleanup and limits on closure

The independent run restores and reads back its original global policy, makes **44** owned areas inactive/restricted, deactivates **six** owned accounts, removes their group memberships and revokes their subscriptions. History stays only in the owned local database. This cleanup count applies to the independent runner; the registered suites retain their existing fixture lifecycles. No database was dropped or reinitialised.

The three original native gaps are resolved for the tested server contracts. **BOOK-05** still needs the updated employee/admin controls and nondestructive editor interactions exercised in the actual application, plus the matrix's outstanding source end-to-end comparisons. This API-only packet does not qualify those UI workflows. **BOOK-06** still includes associative-choice label search and any remaining source filters/presentation; matching plain stored custom values is not a substitute for that capability. Existing **AUTH-02** and **REPORT-03** private-safe behaviour is reconfirmed, without declaring every cross-row source-setting combination complete.

No whole parity row is newly closed solely from this evidence. Production configuration, migration owner reconciliation and cutover remain separate decisions and evidence requirements.

## Reproduce

Prepare the exact fixed worktree and dependencies. Privately supply `tmp/phase-review/privacy-search-fix-acceptance.env` for the owned loopback database, `NODE_ENV=test` and a synthetic JWT secret. The [executed wrapper](privacy-search-fix-acceptance/reproduce.py) contains no credentials; copy it unchanged into the main repository's `tmp/phase-review` directory, then run it from the main repository root:

```powershell
python tmp/phase-review/reproduce.py 47b84937d97dd36005fa784f98b0c1cb52f30978
```

It runs both migrations, the 19 independent scenarios, then all booking/auth files registered in the candidate package. It checks commit/clean-backend identity before each operation and fingerprints runtime/tests/packages and the independent runner. It refuses a different database/host/port/environment and refuses to overwrite an existing results directory. Preserve the original results before a rerun. Exact native commands and their log filenames are retained in the manifest.
