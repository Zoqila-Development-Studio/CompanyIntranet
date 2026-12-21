# Ordinary occurrence privacy edit acceptance

At immutable **`47b84937d97dd36005fa784f98b0c1cb52f30978`**, **11 additional real-router tests pass**, with zero failures, skips, cancellations or TODOs. This closes the precise ordinary-occurrence edit coverage gap left by the [19 route checks](privacy-search-fix-acceptance.md) and [11 UI checks](privacy-policy-ui.md). Neither frozen packet nor the registered suites was rerun or rewritten.

[Executed runner](../../../scripts/review/privacy-occurrence-edit-acceptance.cjs), [terminal](privacy-occurrence-edit-acceptance/acceptance.txt), [before/after source hashes, observations and cleanup](privacy-occurrence-edit-acceptance/source-cleanup-manifest.json), [packet hashes](privacy-occurrence-edit-acceptance/evidence-manifest.json).

## Tested obligations

Ten ordinary `PUT /api/booking/reservations/:id` scenarios first create a booking, change its current area's policy through the actual authorised policy endpoint, then edit the occurrence:

- The owner follows enabled mandatory-public and mandatory-private defaults despite a contrary submitted flag.
- Both owner and explicitly granted manager follow disabled-mode coercion: mandatory off yields public; mandatory on follows false or true configured defaults.
- An explicitly granted manager chooses either public or private when selection is enabled, despite the opposite employee mandatory default.

Each test reads the actual successful PUT response's new reservation ID. The superseded historical row becomes cancelled with its revision incremented; the replacement has current revision1, the expected raw stored flag, unchanged stable owner and unchanged interval. The actual direct response confirms its current revision and `stored_private`. A subsequent conflicting edit returns409; both the replacement and the neighboring reservation remain byte-for-byte unchanged. Ten such atomic rollbacks pass.

The eleventh test edits another owner's booking under an explicit manager grant, deletes that grant, then reuses the **same JWT** against the returned current booking ID. The request returns403, and current/historical/neighboring reservations remain unchanged. The editor role alone is never treated as a grant.

## Environment, cleanup and correction

The runner mounts the real booking router and current persisted-user authentication on an ephemeral loopback port. It deliberately excludes the outer login/application middleware, as the earlier19-test packet did. This is independent of the full UI API3212 and never changes or bypasses its request limiter. The exact database is **`company_intranet_privacy_fix_acceptance_test`**, loopback3317, MariaDB12.2.2, Node22.12.0. It reuses the previously migrated owned verification database and creates fresh UUID fixtures; it does not touch earlier fixtures, the user preview or production.

The first attempted harness incorrectly read the historical ID after a successful ordinary edit. That ID is intentionally superseded by this native workflow, unlike a preserved-series metadata edit. All11 initial assertions therefore failed before reaching their later checks. The [initial terminal](privacy-occurrence-edit-acceptance/initial-harness-error/acceptance.txt) and cleanup manifest are retained. The correction follows the actual API's returned IDs and checks both historical and replacement revisions; **privacy expectations were unchanged**, and no product code changed. Fresh fixtures then pass11/11. This is a documented harness correction, not a resolved product defect or a replacement of the original three genuine failures.

Both attempts completed guarded cleanup. Each restored/read back the original global policy, inactivated/restricted its11 owned areas, deactivated its six owned users, removed memberships and direct user grants, and revoked owned calendar tokens. History is retained. The successful run confirms **82** protected backend/test/package hashes and pinned MRBS source hashes unchanged. No source, schema, global cap, deployment or database initialization changed.

## Reproduce

Prepare the exact fixed candidate and owned migrated local database. Privately supply `tmp/phase-review/privacy-search-fix-acceptance.env` with the guarded database identity, `NODE_ENV=test` and synthetic JWT secret. From the main repository root:

```powershell
$env:CANDIDATE_ROOT=(Resolve-Path -LiteralPath 'tmp/phase-review/privacy-search-fix-acceptance').Path
$env:CANDIDATE_COMMIT='47b84937d97dd36005fa784f98b0c1cb52f30978'
$env:PRIVACY_ACCEPTANCE_OUTPUT='<new owned local output file>'
& '.\tmp\phase-review\node-runtime\node-v22.12.0.exe' '--env-file=tmp/phase-review/privacy-search-fix-acceptance.env' '--test' '--test-concurrency=1' 'tmp/phase-review/phase2-parity/scripts/review/privacy-occurrence-edit-acceptance.cjs'
```

The runner refuses another host/port/database, commit or modified backend. Its exact executed script hash is recorded in the manifest. Whole BOOK-05 closure still requires the independently executed pinned-source handler/view/import comparison; this verifier does not change the matrix. BOOK-06 associative-choice labels remain outside this extension.
