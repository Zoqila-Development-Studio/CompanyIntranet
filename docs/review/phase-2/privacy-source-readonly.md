# MRBS privacy save, effective overrides and iCalendar import (BOOK-05)

Read-only reference: MRBS **1.13.2**, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. Reported-production tag **1.12.2**, commit `38d51e05f4a0ab39820f3830ca5dcae5f34d8546`, is compared statically; this does not establish the current production version or settings.

This packet executes exact extracted upstream privacy branches/functions and the actual `process_event` importer with the real iCalendar parser/classes. It makes **zero database connections, source/native writes or browser requests**. It is **not authenticated handler/database end-to-end evidence**, and it does not verify a whole parity row. Identity, area lookup, timetable rounding, form-field construction, transaction/room-lock facade and terminal booking writes are explicitly instrumented in memory. No production/private configuration or runtime binaries are committed.

## Execution and provenance

The existing Docker daemon was unavailable (missing `dockerDesktopLinuxEngine` pipe), so no Docker service/container was started or changed. An official portable PHP **8.4.29 NTS x64** runtime was placed in the worktree's owned tmp directory. Its ZIP SHA256 matches the [official PHP Windows download page](https://www.php.net/downloads.php?os=windows&version=8.4): `ed349675f2a8d34dd19867285465ee594e24157c4969c1fe7538366892f0eaa6`. The CLI uses `-n` and loads only its bundled mbstring extension; no shared php.ini or PATH changes are made. [Runtime provenance](privacy-source-readonly/provenance.json) records executable/DLL and source hashes; [download metadata](privacy-source-readonly/runtime-download.json) retains the official URL/checksum.

The final reproducible command exited **0**, with **zero warnings**. [Checks](privacy-source-readonly/checks.json) include the exact command arguments, probe SHA256, case counts and before/after hashes for **32 unchanged source files**, plus an unchanged source Git status. [Raw observations](privacy-source-readonly/results.json) contain:

| Executed category | Observations | Scope |
|---|---:|---|
| Save privacy branch | 48 | enabled/default/mandatory, ordinary user/booking administrator, submitted `0`, `1` or omitted; three effective-override results per case |
| Privacy form function | 64 | enabled/default/mandatory/administrator context, selected value and externally disabled state; field object is a call-recording stub |
| Existing-entry form value | 32 | all enabled/default/mandatory/administrator settings with both stored flags |
| Effective privacy helper | 6 | both stored flags with none/private/public override |
| Existing-flag override transitions | 18 | both stored flags and every old/new override pair |
| Omitted-private AJAX ordering | 32 | exact branch ordering with both previous stored flags; six discrepancies identified |
| Actual iCalendar `process_event` | 176 | eleven CLASS/property-order variants across enabled/default/mandatory and both predicate contexts; real parsing and status packing, instrumented terminal services |

These are source observations, not 376 application acceptance tests. In particular, importer calls with an ordinary-user predicate do not establish that an employee can access the import page.

## Stored privacy: exact save truth table

Source: [edit_entry_handler.php:370-383](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L370). The chosen result is assigned to `booking['private']` at line 799. Here “administrator” means the source `is_book_admin()` predicate, not an intranet editor role.

| private_enabled | private_mandatory | Actor | Stored flag chosen by save branch |
|---|---|---|---|
| false | false | either | false, regardless of default or submitted value |
| false | true | either | private_default |
| true | false | either | submitted boolean |
| true | true | ordinary user | private_default |
| true | true | booking administrator | submitted boolean |

`private_default=false` with mandatory=true therefore forces an ordinary user's booking **public**, not private. When the control is enabled, a booking administrator can choose either value despite mandatory=true. When the control is disabled, mandatory defaults apply to administrators too. Missing input behaves as false in the submitted-boolean branches.

The actual [get_field_privacy_status function](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry.php#L546) returns no control when private_enabled=false. Otherwise it disables the control for mandatory ordinary users or an independently disabled form; a booking administrator's control remains enabled unless that other reason disables it. New forms initialize from private_default. Existing forms initialize from their stored flag, except that mandatory ordinary-user edits initialize from private_default (lines1219-1224). This packet observes conditional function/value behaviour, not rendered HTML or a submitted browser form.

## Effective privacy: override existing entries without rewriting them

Source: [is_private_event](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L2771), and the explanatory defaults in [areadefaults.inc.php:267-298](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/areadefaults.inc.php#L267).

| Override | Effective flag |
|---|---|
| none | stored flag |
| private | true for both stored flags |
| public | false for both stored flags |

The helper leaves its stored input unchanged. All 18 transition observations show that changing back to none restores the original flag's effect. The form save branch does not consult private_override: **an override is a read-time visibility policy, not an instruction to stamp or clear the stored booking flag**. Area settings updates target the area table (`edit_area_handler.php:263,385-392,413`); no entry rewrite is present in that handler. This is static update-target inspection plus executed pure effective-state transitions, not a persisted configuration change or subsequent authenticated calendar read.

Private-field defaults include entry name, description, creator and modifier (`systemdefaults.inc.php:913-916`), with further configuration possible. Existing conflict formatting consults `is_private_event` and the writable/details predicate (`mrbs_sql.inc:176-181`). Guest forcing can set effective private_override to private in `get_area_settings` (`functions.inc:1943-1948`). Owner, room-manager, guest and custom private-field rendering still need their own application verification; this pass does not replace native server permission tests.

## Exact iCalendar import rules

Source: [process_event](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/import.php#L366), especially lines391,492-494 and the X-MRBS custom-property fallback around560. The real parser normalizes property names to uppercase but preserves these text values. The actual `pack_status`/`unpack_status` helpers confirm the resulting private status bit without any SQL write.

| Imported properties | Private flag before effective override |
|---|---|
| No CLASS | false |
| CLASS:PUBLIC | false |
| CLASS:PRIVATE | true |
| CLASS:CONFIDENTIAL | true |
| CLASS:private, another unknown value, or a padded ` PRIVATE ` | false in this source implementation |
| lowercase property name `class:PRIVATE` | true |
| CLASS:PRIVATE followed by X-MRBS-PRIVATE:0 | false after status packing; the fallback assigns string `0` |
| X-MRBS-PRIVATE:1 followed by CLASS:PUBLIC | false; the later CLASS assignment wins |
| X-MRBS-PRIVATE:1 without CLASS | true after status packing; the fallback assigns string `1` |

The observed CLASS/imported flag is independent of private_enabled, private_default, private_mandatory and the instrumented administrator predicate. Effective private/public overrides subsequently act on it through the same pure helper. The lowercase/padding and generic X-MRBS property-order behaviours are disclosed source quirks, not a recommendation to reproduce weak validation. A native implementation must explicitly reconcile import preservation with its own server-enforced room policy and record any deliberate equivalent; silently applying the ordinary form's default to every imported CLASS would erase this source distinction.

Actual import-page access is separately protected: `import.php:1166-1173` checks the form CSRF token for import and invokes `checkAuthorised`. `mrbs_auth.inc:79-153` gives this otherwise-unlisted page the administrator level by default. Those gates, upload handling, real transaction/overlap checks, database packing/writes and notification side effects were **not executed** here. The probe deliberately stops at an instrumented write sink, so its 176 transaction/lock observations are not locking or concurrency evidence.

## Source defect discovered in AJAX ordering

The handler computes is_private at lines376-382, then fills an omitted private input from the previous booking at lines421-423. It does not recompute is_private before assigning booking privacy at line 799. Exact-order branch replay identifies **six contexts** where an omitted private input on an existing private entry would retain true if filled before calculation but remains false with this order: enabled=true, mandatory=false, either actor/default; or enabled=true, mandatory=true, booking administrator, either default. The other settings follow the default/mandatory policy as expected.

This is an executed source-order discrepancy, **not a reproduced authenticated AJAX save or demonstrated database mutation**. It needs a controlled application-level source reproduction before making a broader defect claim. Native metadata/resize operations should preserve privacy according to their explicit policy rather than copying this ordering weakness.

## Version comparison and remaining gate

[Static comparison](privacy-source-readonly/version-comparison.json) establishes identical canonical-LF save, form, effective-helper, status-packing and import CLASS/default fragments in reported 1.12.2 and pinned 1.13.2. The [full process_event diff](privacy-source-readonly/process-event-version.diff) adds missing-organizer owner fallback and transaction/room locking in 1.13.2; its privacy assignment fragments are unchanged. This is not a run of the older release or proof of current production patches.

Reproduce with `python reproduce.py --php <portable-php.exe> --source <pinned-MRBS-clone> --output <owned-output-directory>`, using the [probe](privacy-source-readonly/probe.php) and [runner](privacy-source-readonly/reproduce.py) together. The runner refuses a different source HEAD and verifies source hashes/status after execution. No environment credential or database configuration is needed.

BOOK-05 remains open until the native implementation and actual employee/room-manager/admin workflows prove the full save truth table, existing-entry override transitions, private-enabled UI/API behaviour, same-session permission changes and calendar/report/export privacy. An authenticated source save/resize/import comparison against an independently owned disposable fixture database also remains local work outside this read-only assignment. Current production configuration and real import samples remain separate external dependencies. No matrix status is changed by this packet.
