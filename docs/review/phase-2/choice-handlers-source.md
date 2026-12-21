# Pinned MRBS custom-choice forms and complete handlers

This packet supplies executed upstream evidence for the custom-entry choice subset of **ADMIN-09/11, BOOK-06, REPORT-01/02/03 and IMPORT-03**. It does not close those whole rows or verify a native implementation. Native core/permission/schema/matrix files were not edited. It extends `custom-choice-source-readonly.md`, whose pure PHP/SQL-construction observations remain separately scoped.

MRBS baseline: **1.13.2,87e8b90a77554915cf0386fae1abd343e01969b3**. A fresh Git archive populated an independent runtime on loopback8195 with fresh `mrbs_choice_handlers_review` on loopback3317. All **2095 tracked runtime files** match that archive exactly; source clone is clean. Only a synthetic private configuration and eight custom columns on entry/repeat tables were added. Mail was disabled. Previous8193/privacy instance,151entries,8areas and source/config fingerprints remained unchanged.

## Qualified actual execution

| Evidence | Executed observations |
| --- | --- |
| `handler-results.json` |11 actual authenticated/CSRF form-handler cases:9writes and2explicit-empty/whitespace required rejections. Actual defaults/select/datalist/required form structure qualified in each case. One omitted-required write is a source discrepancy, described below. |
| `read-results.json` |11 grouped checks:6actual Search queries,owner/admin private-search access,12detail pages,7admin CSV report field filters,default level1Report denial and historical editor selection. Phase1 contains9bookings. |
| `calendar-results.json` |Actual admin Search ICS export and real multipart import of3qualified events. All8raw custom values and owners preserved,including unknown historic keys. Privacy flag loss is explicitly qualified as a source export quirk. |
| `rename-results.json` |4groups using one fingerprinted change to this runtime's own synthetic config: current label rename,option retirement,actual details/editor/search/report behavior; entry rows before/after identical. |
| `browser-results.json` |3actual Edge159 groups: required select blocks Save without DBwrite; real select/datalist/freeform Save stores exact raw values; saved details map current labels. Both screenshots inspected; zero page errors; all contexts closed. |
| `cleanup.json` |3owned actors level0/passwords rotated,35own sessions archived,room/area inactive. All16history rows retained. Existing privacy instance/data/config unchanged. |

Every successful write was checked in MariaDB. HTTP tests use real source login, rendered form tokens, handlers and reports; source functions are not mocked. The browser submission is distinct from scripted POST qualification. The fixed fixture configuration is published without credentials in `choice-config.php.txt`; the later renamed definition is in `choice-config-renamed.php.txt`.

## Forms, storage and validation

Actual source defaults derive from SQL custom-column defaults: mapped=`zzq`,numeric=`Coffee`,mixed=`Coffee`,leading=`02`,suggestion=`Coffee`,required empty. Genuine string-key map renders `zzq -> Coffee` and persists `zzq`. Numeric-looking PHP keys2/4 produce simple choices,render/persist `Coffee`/`Sandwiches`. Mixed empty/integer/string keys likewise become simple displayed-value choices; its placeholder stores `Choose`. Leading-zero02/04 remain mapped stable string keys. Datalist suggestions allow an unlisted value; source browser transforms its named field into a hidden raw input plus visible suggestion input,which the actual test used.

The actual browser required select blocked Save. Explicit empty or spaces-only POSTs also rejected after source trimming. **Omitting the required custom field entirely saved SQLNULL.** `edit_entry_handler.php:230-258` gets a missing value asNULL,while its mandatory check at334-347 compares strictly to empty string. The initial stronger expectation halted,was preserved in `required-omission-discrepancy.json`,and the qualified fixture now records observed source semantics. This is not evidence that native omission validation should be weakened.

Forged unknown nonempty values were accepted by the source handler: mapped `retired_key`,numeric choice raw`2`,mixed raw`sand`,leading`99`,required`unexpected`. Source dropdown membership is a client constraint. Native strict new-value validation is a deliberate stronger mapping. Preserve unchanged historical values on unrelated edits; do not silently replace a historical value with the first current option. Actual historical source editor emitted no selected option and was deliberately not saved.

## Search, report and visibility

Actual general Search excludes raw mapped key `zzq` and historical `retired_key` when those strings are not current labels. Case-folded accented label matches and accentless plain text differ: `CAFÉ` finds mapped accent plus the plain-text entry; `cafe` finds only plain text under actual database accent-insensitive LIKE. This validates the distinction between mapped-label PHP `mb_strtolower`/`mb_strpos` and ordinary text SQL collation. The broader14pure SELECT probe is in `search-ui-readonly/collation-results.json`.

Actual report custom filters remain free text with label suggestions. Seven CSV requests prove current-label matching (Coffee andCAFÉ),no raw mapped-key/historical-key match,numeric simple-mode raw`2` search and unlisted datalist substring search. Known mapped values render labels in CSV. Direct source level1report access is denied by the default page-level policy; permitted reports here were admin requests. This packet does not claim a source per-room report-manager configuration was enabled.

Twelve direct details pages prove current labels,unknown raw fallback and empty mapped placeholder display. Source privacy is partly **per field**: on another viewer's private-booking details,explicitly marked `private_choice` is hidden,but unmarked custom `plain_text` remains visible. Source Search omits the whole other-owner private record,so that same private plain text cannot be found through Search; owner/admin can find it. `private-field-discrepancy.json` preserves the initial overly broad detail-redaction assumption. Native Busy-only whole-record redaction and always-hidden field rules are deliberately stricter; keep them across details/search/reports/exports. Source public entries' marked-private fields remain visible/searchable under this source configuration,which must not be copied into native always-hidden semantics.

The synthetic rename changes only `zzq` label Coffee -> Coffee,Tea and Biscuits and retires the formerly valid sand option. Before rename,Biscuits Search finds0; afterward it finds all permitted unchanged `zzq` records. Details immediately show the new label; formerly valid sand falls back to raw`sand`,with no selected editor option. Actual report filter follows current Biscuits label and no longer matches removed Sandwiches label/raw sand. Complete entry hashes before/after match. No booking was rewritten for rename/history qualification.

## Raw iCalendar roundtrip and explicit privacy difference

Source emits raw `X-MRBS-*` custom properties: mapped`zzq` or retired_key is retained,not Coffee; eight custom values are preserved through actual export/import. The qualified import uses freshUIDs,summary suffix and2032DTSTART/DTEND to avoid existing reservations; raw custom properties are unchanged. Three qualified records preserve owners and all eight raw values.

**Source private roundtrip is lossy.** `ICalendar/Event.php:322-328` explicitly comments out CLASS emission; derived private is also excluded from generic X-MRBS fields at502-510. The actual admin ICS contains neitherCLASS norX-MRBS-PRIVATE. Its formerly private record imports public. Native should emit/preserve CLASS/privacy deliberately,while preserving raw custom values; this safer mapping is not an unresolved requirement to replicate source privacy loss. Calendar parsing/property-order differences remain on their applicable IMPORT/ICAL rows.

Three preliminary imports had a harness newline rewrite error: mixedLF/CRLF joined DESCRIPTION into SUMMARY. Those rows remain as history and are not counted as qualified roundtrip results. The corrected upload used consistentCRLF,differentUIDs and2032dates; exact titles/raw values were checked. The final export has12prefix matches including these3preliminary rows; only the3explicit original/default,unknown andprivate events are qualifying roundtrip cases. Curated textualICS files use canonicalLF for Git; the replay script buildsCRLF upload bytes. The source portable archive inherits a containing native worktree branch/hash in PRODID's development annotation; it is not upstream provenance. The2095file archive fingerprint is the provenance authority.

## Native acceptance implications

- ADMIN-09/11: apply the normalized PHP numeric/mixed/string-key modes and SQL-default mapping through persisted native definitions. Required area rules,typed fields/patterns/help and wider metadata remain separately scoped.
- BOOK-06: use current permitted labels after redaction; qualify renames,retirement,accent semantics,raw key behavior and same-JWT permission removal. This source packet complements the new native global Search tests; it does not verify that path.
- REPORT-01/02/03: label-substring filters and current-label presentation must operate only on permitted values. Define raw export contracts independently of friendly labels and retain privacy on every export.
- IMPORT-03/REPORT-02: raw custom iCalendar values need editable roundtrip preservation. Choice definitions/required/default/privacy settings are config/schema metadata,not recoverable from entry values alone. Use a validated data-only sidecar rather than executing imported PHP.
- Deliberate stronger mappings: reject missing/unknown required new values,validate new select membership,preserve historical unchanged values,redact all private details/always-hidden fields,and retain private CLASS on roundtrip. Do not reproduce the proven source bypass/leak/loss quirks.

No full-row parity status is changed by this packet. Wider source user-field choices,mandatory-by-area arrays and all export-format presentations were not exercised here; their pure/source audit obligations stay on applicable rows rather than being silently counted.

## Reproduce and cleanup

Run `reproduce/setup.cjs` with Node22 against the explicitly guarded fresh loopback DB; it refuses populated existing databases. `area-initialize.cjs` completes fresh-area defaults before any successful booking writes. Start `reproduce/serve.py`; then run `handlers.py`,`reads.py`,`browser.mjs`,`calendars.py`,`rename.py`,and `cleanup.cjs`. The browser may be run before or after calendar qualification but must precede the rename; it is one independent context. Private credentials/config/session files remain under ignored`tmp/privacy-search-fix-acceptance/tmp/choice-handler-source`.

Initial fixture/harness corrections: pool-level USE did not retain database state and was replaced with one owned connection (existingemptyDB only); a null-period fresh area was completed from source defaults before successful writes; Python subprocess UTF8 decoding was explicit and the already-saved accent row was re-read without a duplicate write; report selection was scoped away from the header username-report form and CSV matching made exact; browser datalist used its visible sibling. These are disclosed harness/setup corrections,not changes to source or native product. The required-omission,per-field privacy and CLASS-loss findings remain genuine source observations. No production access,production import or native product/schema/matrix change occurred.
