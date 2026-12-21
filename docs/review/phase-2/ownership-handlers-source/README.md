# Actual MRBS ownership, copy and repeat handlers

**Twenty-two source workflow groups are qualified through real authenticated HTTP forms/CSRF, the unmodified booking handler and MariaDB readback.** This extends the separate [read-only ownership/copy/repeat audit](../ownership-copy-repeat-readonly.md); its pure/facade branches are not counted again. No native implementation or matrix status changes are made here.

The baseline is MRBS **1.13.2**, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. An owned archive serves only `127.0.0.1:8196`, using fresh `mrbs_ownership_handlers_review` at loopback MariaDB3317, three synthetic persisted users and two rooms. All **2095 pinned runtime files** match their before/after hashes. Only two newly generated local configuration files are added; mail is disabled. Existing source runtimes8193/8195, native preview, production and its settings are untouched. Production version/settings remain unknown in this pass.

The test roles are the pinned DB authentication levels: administrator2 and employee/viewer1. “Viewer” here is another ordinary source account, not an intranet room-level grant. No room-manager/group facade is substituted for actual authorization.

## Observed ownership and policy contracts

| Actual handler/form case | Persisted outcome |
| --- | --- |
| Administrator new booking on behalf of employee | `create_by` is the selected employee. New entries have an empty `modified_by`; source does not persist the acting administrator in that field on creation. |
| Employee submits another username | The hidden creator is normalized back to the authenticated employee. |
| Administrator, self-only=true, new booking | The form has a hidden actor creator; a direct changed creator is forced back to the administrator. |
| Administrator, self-only=true, existing edit | The hidden original creator is retained by an ordinary edit, with administrator `modified_by` and the existing calendar UID. A separately changed submitted creator transfers ownership even under self-only=true. |
| AJAX existing edit omits creator | The actual handler fills the current persisted creator, including after ownership transfer; the administrator changes the time while retaining the current viewer owner. |
| Administrator submits nonexistent creator | The string is accepted without a matching `mrbs_users` row. Native active stable-user validation must remain stronger. |
| Area daily quota1, admin-must-obey=true | First delegated booking succeeds; another nonoverlapping same-day booking for that owner is rejected without a write; the same actor can book another owner that day. Quota follows creator, not acting administrator. |
| Same quota, admin-must-obey=false | The administrator can add another nonoverlapping booking for the already-full owner. Actor authority controls this policy bypass. |

[Eleven ownership/policy results](ownership-results.json) contain current settings, submitted creator/form metadata and actual SQL rows. Relevant pinned sources are [owner normalization/AJAX fill](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L269), [actor stamping](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L770), [policy checks](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/mrbs_sql.inc#L554) and [creator form](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry.php#L1750).

## Observed copy and recurrence contracts

| Actual handler/form case | Observed outcome |
| --- | --- |
| Copy another user's private booking | The direct template clears title/notes, sets the current actor as creator and omits the old entry/original-room identity. A safe manually titled copy retains blank notes, a new UID and leaves the source unchanged. |
| only-admin-copy-others=true | The non-owner's view page hides Copy. Direct copy template and the resulting new-booking POST still succeed. This setting is a source button restriction, not source server enforcement of an identified copy origin. |
| Copy retained booking in a disabled room | Owner can view/copy it. The destination list excludes that disabled room and includes the enabled room. Actual copy into that room has a new UID and leaves source content unchanged. |
| Sentinel4, ordinary series of3 | All three occurrences and one repeat record are written. |
| Edit one occurrence through its real form | The changed occurrence becomes standalone (`repeat_id=null`, `entry_type=0`), while the other two remain attached. This is actual pinned behavior, not a linked-exception assumption. |
| Copy that standalone changed occurrence | New standalone entry retains changed occurrence content and current acting owner; no repeat controls are submitted. |
| Copy Series from a remaining attached occurrence | The template anchors to the original first date/rule. It creates all three nominal dates with the selected attached occurrence's content and a new series/UID/current owner, including the date now represented by a detached source occurrence. It does not copy that detached exception's changed content. All three current source rows remain unchanged. |
| Only administrators may repeat | View page keeps single Copy and hides Copy Series. The direct series form's repeat radios still lack a disabled attribute, but a forged repeat POST is denied by the actual handler with zero writes. |
| Sentinel4, ordinary series of4 | Scheduling policy error says maximum3; zero booking writes. |
| Administrator preview of5 days, obey-policies=true | AJAX just-check returns valid=true and the maximum3 notice, with no errors. No rows are written. This does not establish a safe administrator boundary save or prove expansion truncation through HTTP; the separate pure audit establishes truncation/skipped checks. No overlapping source reservation is attempted. |

[Eleven copy/repeat results](copy-repeat-results.json) include exact SQL identities and actual handler JSON. The copied series comes from an attached source occurrence, not the separately changed standalone one. Relevant pinned sources are [copy button gating](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/view_entry.php#L1062), [private copy initialization](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry.php#L1219), [repeat-handler authorization](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L739), [sentinel branch](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/mrbs_sql.inc#L2742), and [standalone reset](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/mrbs_sql.inc#L2965).

## Evidence and corrections

[HTTP events](http-events.json) link to credential-redacted response bodies under `responses/`; request field values exclude CSRF secrets. `requestMethod`/`url` in the historical capture refer to the final response after redirects: successful normal saves therefore show GET200 and an explicit preceding302. The runner's `submit` performs POST to `edit_entry_handler.php`; AJAX remains POST200. These are actual HTTP and SQL checks, not browser-rendering or physical-device claims. Initial source HTML includes its browser-support notice until JavaScript runs; no browser acceptance is claimed here.

Qualification accumulated across the original runs and focused corrected reruns. The first ownership attempt assumed `modified_by` contained the new-booking actor; it actually was empty, and that preliminary row remains in history. The next incomplete AJAX harness omitted the real calendar context and got HTTP500 after the write committed: the source `CalendarFactory` received a string `view_all`. The subsequent request explicitly sends the same `view=day`/`view_all=1` fields as the pinned drag/drop client and succeeds. Its new entry ID proves the earlier write was already present; the empty500 response is not treated as a failed transaction or qualifying success.

The original copy run assumed one-occurrence edits stayed linked; real SQL showed a detached row. The next pass assumed disabled repeat radios; real form HTML showed enabled radios. Both assumptions were corrected against actual pinned handlers/markup, and the final passes prove the real outcomes, including direct server denial. Earlier response bodies, [harness findings](harness-findings.json), preliminary logs and runner revisions remain. No source code, permissions, service caps or test expectations were changed to invent native parity. The combined22 groups are **not** a claim that the initial full runs exited0.

All three actors are now level0 with rotated passwords; all18 owned PHP sessions are archived outside the web root; both rooms and their area are disabled. [Cleanup](cleanup.json) verifies all20 current booking rows and2 repeat rows are byte-identical before/after retirement, and [SQL readback](database-readback.json) retains them. Earlier normal source edits physically replace old rows as part of the source workflow; cleanup does not delete history. No production requests occurred.

## Reproduce and boundaries

Use a fresh disposable local database instance at3317 with the guarded database absent/empty, the fixed pinned source, portable PHP8.4.29 with listed extensions, Node22.12.0 and Python3.13 with requests/BeautifulSoup. The setup reads only existing local DB connection values from ignored local fixture configuration and refuses a populated target DB. It archives the pin without modifying the source and creates random synthetic passwords in ignored tmp. Run from the repository root:

```powershell
node tmp/phase-review/ownership-handler-baseline/docs/review/phase-2/ownership-handlers-source/reproduce/setup.cjs
python tmp/phase-review/ownership-handler-baseline/docs/review/phase-2/ownership-handlers-source/reproduce/serve.py
# Keep the owned server process running, then in another shell:
python tmp/phase-review/ownership-handler-baseline/docs/review/phase-2/ownership-handlers-source/reproduce/ownership.py
python tmp/phase-review/ownership-handler-baseline/docs/review/phase-2/ownership-handlers-source/reproduce/copy_repeat.py
node tmp/phase-review/ownership-handler-baseline/docs/review/phase-2/ownership-handlers-source/reproduce/cleanup.cjs
```

Use the recorded Node22 binary where system Node differs. `OWNER_RESUME=1` and `COPY_RESUME=1` are explicit focused continuations of the preserved partial runs, not clean-run substitutes. Current runners contain the corrected expectations. Responses redact known session/CSRF/password values before curation; private config, raw PHP error logs, sessions and credentials stay ignored under the owned tmp directory. The runtime remains running with retired actors and preserved history.

The [manifest](manifest.json) fingerprints every curated file, including the final runners. From this worktree, run `node docs/review/phase-2/ownership-handlers-source/reproduce/verify-evidence.cjs HEAD` to verify canonical Git bytes; the helper applies command-local `core.longpaths=true` and changes no Git configuration. Windows terminal logs and generated HTML are preserved as captured, including their original line endings. No browser profiles, Python cache or private fixture files are included.

The [fixture source mapping](fixture-source-map.json) distinguishes these source facts from the19 future native expectations. This packet supports BOOK-01/02/08, AUTH-05 and ADMIN-03/04 review, without closing any row. Native stable-user/group/area-room grants, concurrent writes, transactional atomicity, private custom fields, registration/participants, physical browsers, default366 HTTP boundary, production settings and representative migration remain separate obligations. Native copy-origin authorization, linked exception integrity, complete conflict checks and a clear non-sentinel occurrence ceiling must not be weakened to reproduce source omissions.
