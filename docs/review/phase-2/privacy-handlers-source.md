# BOOK-05 authenticated MRBS privacy baseline

This packet executes the pinned MRBS application through real database authentication, real CSRF forms and its complete save, area-policy, search, detail, calendar and multipart-import handlers. It replaces the earlier branch-only privacy evidence for these cases. No upstream handler/function is mocked, no pinned source file is edited and no native product code changes in this batch.

Baseline: **MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`**, schema82, portable PHP8.4.29 NTS. All **2,095 archived source files** match the pin after execution. The only added runtime file is private `web/config.inc.php`; the original MRBS clone remains clean. [Provenance](privacy-handlers-source/provenance.json), [runtime download](privacy-handlers-source/runtime-download.json), [checks](privacy-handlers-source/checks.json), [database read-back](privacy-handlers-source/database-readback.json) and the [canonical manifest](privacy-handlers-source/manifest.json) identify the evidence.

## Actual save and visibility results

[48 complete save-handler cases](privacy-handlers-source/save-results.json) cover all eight enabled/default/mandatory combinations, ordinary employee and administrator, and submitted private0/private1/omitted. Every request logs in through the actual source form, obtains its actual CSRF token and confirms the write in MariaDB. Actual form metadata verifies absent, editable or disabled privacy inputs.

| Source setting | Employee stored privacy | Administrator stored privacy |
| --- | --- | --- |
| Enabled, mandatory off | Submitted boolean; omitted is false | Submitted boolean; omitted is false |
| Enabled, mandatory on | Configured default, including false | Submitted boolean; omitted is false |
| Disabled, mandatory off | False | False |
| Disabled, mandatory on | Configured default | Configured default |

[64 existing-entry checks](privacy-handlers-source/override-results.json) use the actual administrator area handler to change `none -> private -> public -> none`, with persisted enabled/default/mandatory/override read-backs after each change. They include **eight ordinary owner edits,24 detail views,24 searches and eight Day calendars**. Owner edits display/save the raw private flag; source occurrence edits may replace their entry IDs, so the harness reconciles the new ID using the retained iCalendar UID and synthetic title. Public/private overrides change effective visibility without stamping the stored flag.

Owner and administrator detail/search views retain the entry. Another employee receives reserved start/end times with private title/description hidden; search returns no matching entry link. Effective public entries are visible to that employee. The search term itself can appear in the search heading/input; the assertions inspect actual result links rather than incorrectly treating an echoed query as leaked booking content. All eight original area policies and all48 core stored flags reconcile after the edits in the final DB read-back.

[Three actual browser checks](privacy-handlers-source/browser-results.json) additionally use actual keyboard/pointer form submission: an administrator saves public despite a mandatory private default, an employee has disabled forced-public radios and saves public, and another employee sees the private calendar/detail without title or description. [Administrator form](privacy-handlers-source/source-admin-privacy-form.png), [employee form](privacy-handlers-source/source-employee-privacy-form.png) and [private calendar](privacy-handlers-source/source-private-calendar.png) were inspected. Browser page errors and HTTP errors are zero.

The portable PHP development server has a disclosed hosting deviation: a missing `/favicon.ico` falls back to `index.php`, which can populate MRBS's previous-page return target. Thus the browser's final post-save pathname was `/favicon.ico`. The writes and privacy flags are confirmed directly in the DB; this packet makes no expected post-save URL claim. The full HTTP comparisons address explicit `.php` endpoints and do not depend on missing-path fallback. No production hosting mechanism is inferred from this development server.

## Source AJAX omission and the native mapping

The [authenticated endpoint reproduction](privacy-handlers-source/ajax-omission-result.json) proves an actual source quirk: an existing private booking, POSTed to `edit_entry_handler.php` with `ajax=1` and its fields but **private omitted**, changes its raw flag from true to false. The normal authenticated handler restores true; replacement IDs and the retained UID are recorded. This is a real endpoint request, **not** an assertion that the source drag UI generates this exact request.

The intranet's approved privacy requirement takes precedence over copying that quirk. Its verified editor and pointer actions submit explicit `stored_private` in full writes, retaining the raw flag under display overrides. The native API is a full PUT schema; this source packet does **not** claim arbitrary omitted-private native PUT requests behave as PATCH or automatically preserve previous privacy. The independent native route/UI/occurrence-edit packets establish that native contract.

The intranet also deliberately enforces current persisted area/room detail, availability, booking and management grants. The editor role alone grants no booking administration. These are required native policies, beyond the source's generic visibility extension point and the DB-auth roles exercised here. Source private entries can retain a type colour/label; the required native availability-only presentation uses Busy/time and its stricter redaction. No source role fixture is substituted for native user/group acceptance.

## iCalendar baseline and separate ingestion differences

[88 qualified multipart-import results](privacy-handlers-source/import-results.json) cover eleven CLASS/property-order variants across all eight persisted privacy policy combinations. These are actual authenticated administrator uploads, not calls to an extracted `process_event`. Both employee GET access and an actual multipart POST with a real employee CSRF token are denied, with no imported row; legacy source denial returns HTTP200. Imported raw privacy is independent of the interactive privacy controls.

The [actual native parser comparison](privacy-handlers-source/native-class-parser-results.json) calls the exported `decodeUpload` and `calendarEvents` functions at native `748813dca6fe131ce4bc6882ec430d8a852ba0a0`; it performs no API/import write. Its canonical parser SHA-256 is `8dd2926edea369671eb8dc2fa16e71ee0d2689272ef88c7cc8291d002920b732`, byte-identical to the frozen native privacy acceptance commit `47b84937d97dd36005fa784f98b0c1cb52f30978`.

| Imported properties, in order | Source raw private | Native parser private |
| --- | --- | --- |
| CLASS absent / PUBLIC | false | false |
| PRIVATE / CONFIDENTIAL | true | true |
| lowercase `CLASS:private` | false | true |
| padded `CLASS: PRIVATE ` / unknown CLASS | false | false |
| PRIVATE, then `X-MRBS-PRIVATE:0` | false | true |
| `X-MRBS-PRIVATE:0`, then PRIVATE | true | true |
| PUBLIC, then `X-MRBS-PRIVATE:1` | true | false |
| `X-MRBS-PRIVATE:1`, then PUBLIC | false | false |

These source quirks are explicit ingestion mappings for the applicable ICAL/IMPORT rows. In particular, PUBLIC followed by X-MRBS-PRIVATE1 needs reconciliation before full ingestion parity is claimed. A parser comparison is not a native import-route/permission/write test. These remaining ingestion differences do not invalidate the ordinary configured-privacy/save/visibility evidence, and this packet does not mark all import/calendar parity verified.

## Reproduction, corrections and cleanup

Actual commands ran from the isolated `tmp/phase-review/calendar-url-selection` worktree, using a copied pinned runtime under its own `tmp/privacy-handler-source`, loopback HTTP8193 and a newly created `mrbs_privacy_handler_review` on MariaDB127.0.0.1:3317. DB-auth uses three synthetic accounts; all mail is disabled. The PHP extensions are intl, mbstring, mysqli, pdo_mysql, openssl and fileinfo. No original source config, shared settings, production database or existing service is changed. No cap is raised and no existing service is stopped.

The [reproduction scripts](privacy-handlers-source/reproduce/) preserve the executed handler/browser logic and exact local database guards. They require an isolated runtime/config, dependencies and private synthetic fixture JSON; never point them at production or reinitialize an existing DB. Copy them to the matching `tmp/privacy-handler-source` paths. The main sequence is `handlers.py`, `overrides-qualified.py`, `imports.py`, `import-denial.py`, `browser.mjs`, `ajax-omission-qualified.py`, `snapshot.py`, `cleanup.py`; the separate native parser script runs from the worktree root. The accepted run also requalified the one affected import policy group with `import-area5-qualified.py`. Terminal artifacts retain the actual command outcomes.

Initial failures are retained rather than relabelled as passing comparisons: the local trusted URL and nullable source area defaults were initialized; HTML checkboxes with no value were corrected to serialize as `on`; source replacement IDs were reconciled; browser authentication/return-target waits were corrected. The preliminary area-form serializer had disabled privacy in area5, so its eleven imports are superseded by eleven fresh imports with an explicit persisted-policy read-back. The other77 imports and48 core create cases were unaffected. Preliminary browser-created synthetic rows remain in the DB. [Initial edit terminal](privacy-handlers-source/preliminary-existing-edit.txt), [initial browser wait](privacy-handlers-source/preliminary-browser-url-wait.txt) and [initial ID terminal](privacy-handlers-source/preliminary-ajax-id.txt) preserve the relevant attempts. Private PHP diagnostics, session files, CSRF values and credentials remain under ignored tmp.

[Cleanup read-back](privacy-handlers-source/cleanup.json) confirms all three synthetic passwords rotated,39 owned PHP session files archived outside the active session path, an old authenticated session unable to open the booking editor, and151 synthetic current entries retained. The PHP log is unchanged after the initial fixture corrections: no later warnings/errors. Pinned source files and the original clone are unchanged after cleanup.

Reported-production MRBS1.12.2 `38d51e05f4a0ab39820f3830ca5dcae5f34d8546` is covered here only by the preserved [static version comparison](privacy-handlers-source/version-comparison.json); no older full-handler runtime is claimed. A fresh live configuration/customization snapshot remains deployment evidence. It is separate from the now-executed local privacy baseline. The integrator and independent verifier own matrix closure; no parity status is changed by this docs-only batch.

