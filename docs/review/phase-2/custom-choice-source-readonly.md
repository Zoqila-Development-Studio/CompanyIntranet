# Custom booking choice fields: source contract and native obligations

**BOOK-06 and ADMIN-09 remain open.** Associative choices require a persisted definition, a matching editor and consistent label/raw-value handling across search, reports and imports. Adding labels to employee search alone cannot complete this capability.

This read-only audit pins MRBS **1.13.2**, **`87e8b90a77554915cf0386fae1abd343e01969b3`**, and compares native **`47b84937d97dd36005fa784f98b0c1cb52f30978`**. The PHP probe executes actual `is_assoc`, actual form `Element::addSelectOptions`, the extracted custom search predicate builder and actual report `get_match_condition`: **10 configurations, 50 select renders, 90 search predicates and 90 report predicates**. Explicit expected-contract assertions pass, with no warnings. These are pure function/SQL-construction observations, **not authenticated handlers or executed SQL queries**. The DB facade supplies schema descriptors and records predicates; it never connects. HTML escaping is an isolated facade. The native probe executes actual policy/schema/report functions with a DB facade that throws if called.

[Checks](custom-choice-source-readonly/checks.json), [source observations](custom-choice-source-readonly/results.json), [native observations](custom-choice-source-readonly/native-results.json), [commands and fingerprints](custom-choice-source-readonly/execution.json), [independent expected fixtures](custom-choice-source-readonly/expected-fixtures.json), [hashes](custom-choice-source-readonly/evidence-manifest.json). No browser, database, product, schema, permission or matrix changes were made.

## Definition and key semantics

The [configuration examples](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/systemdefaults.inc.php#L946) support select choices for booking title, description and custom entry columns, and custom user columns. Datalists are separate suggestions permitting free input. This focused audit covers **custom booking entries**, not the already verified custom-room metadata implementation under ADMIN-15 or the full user-field workflow.

| Source option configuration | Source treatment and submitted value |
| --- | --- |
| `['zzq'=>'Coffee','sand'=>'Sandwiches']` | All keys remain PHP strings: mapped choices. Store `zzq`, show `Coffee`. |
| `['2'=>'Coffee','4'=>'Sandwiches']` | PHP casts integer-looking keys to integers: simple choices. Store `Coffee`, rather than `2`. |
| Mixed `[''=>'Choose','2'=>'Coffee','sand'=>'Sandwiches']` | One integer key makes the entire map simple; displayed text becomes its submitted value, including the placeholder text. |
| `['02'=>'Coffee','04'=>'Sandwiches']` or plus-prefixed `'+2'` | Keys stay strings; mapped choices. Preserve `02`/`+2` exactly. |
| Negative integer-looking keys | Become integers and yield simple choices. |
| `[''=>'Please choose','zzq'=>'Coffee']` | Genuine mapped empty-key placeholder. Required submission cannot use the empty value. |

The actual [is_assoc helper](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L2844) requires **every** key to be a string. Native migration must retain an explicit normalized mode/ordered value-label list after applying these PHP semantics; blindly treating any JSON object as a key-label map corrupts numeric configurations. Empty arrays are classified associative by the helper, although the editor treats an empty options array as no select. The source search/report builders then produce no custom match for that explicitly empty definition. Treat that inconsistency as a disclosed quirk, with a documented native equivalent, rather than accidentally inheriting it.

The real [form class](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/Form/Element.php#L217) preserves ordered values and multiple spaces through explicit value attributes. `get_field_entry_input` selects a dropdown when choices are nonempty, a datalist for suggestions, otherwise an ordinary text/textarea input. Mandatory rules can be global booleans or a list of area IDs. These are configuration mechanisms; the native Admin Panel needs a structured equivalent.

## Search, labels and privacy

The actual [search builder](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/search.php#L243) does the following:

- For a mapped field, case-fold each **current configured label** using `mb_strtolower`, select nonempty keys whose labels contain the query, and compare persisted values against those keys. A raw key `zzq` does not itself match `zzq` when its label is `Coffee`. A removed historical key is likewise not searchable through that configured field.
- Exclude empty-key placeholder labels from matching. A query for `Please choose` must not find every blank entry.
- For ordinary/simple character fields, search the raw stored character value with database caseless matching. Numeric custom fields are excluded from this general character branch, although a genuine associative configuration uses label mapping before the nature check.
- The Unicode `CAFÉ` label matches case-folded `café`; the PHP label branch does not fold `cafe` to `café`. Database collation can differ for plain-text searches, so do not generalize this pure PHP result to all SQL string fields.

There is no automatic vocabulary lookup of option labels in these paths. They use the current configured string verbatim. A localized field heading is separate; a configuration may itself supply a translated runtime string. Renaming `Coffee` to `Coffee, Tea and Biscuits` leaves the stored key unchanged and immediately changes the searchable/display label. A literal vocabulary tag stays literal unless configuration resolved it beforehand.

Search and report apply whole-booking privacy predicates for non-book-admin source viewers: owners see their own private records; other ordinary viewers see public records according to the area's effective override. Source per-field `is_private_field` can hide custom fields on private details pages, while `is_private_field` is not independently checked inside this choice search loop. There is no source concept identical to a native always-hidden custom field. Native **availability/details/manage plus owner** grants and hidden-field redaction are an explicit stricter mapping: derive searchable labels only from fields already permitted in the response. Neither a raw key nor its mapped label may become an oracle after group/detail access removal. Manager capability requires an explicit current room/area grant; an editor role alone is insufficient.

## Reports, display, email and calendar data

The actual [report matcher](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/report.php#L1415) uses the same nonempty-key, caseless label-to-key mapping. Its custom filter remains free text, with **label suggestions**, allowing `coffee` to match both `white coffee` and `black coffee`; a fixed exact-value select would lose that behaviour. Detailed report output maps known nonempty raw keys to current labels across report formats. The empty raw value stays blank in reports. Unknown historical values fall back to raw text. Detail pages and mail also map known keys, including an empty key if configured; record that placeholder-display difference explicitly.

In contrast, [iCalendar generation](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/ICalendar/Event.php#L513) emits raw custom values as `X-MRBS-<UPPERCASE-HYPHENATED-COLUMN>`, for example `X-MRBS-CATERING:zzq`. The [import fallback](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/import.php#L514) reverses the name mapping and assigns the raw property value. Neither path substitutes displayed labels or carries the full choices definition. A database table export likewise carries stored values/schema, while `select_options`, mandatory rules, vocabulary and private-field rules live in configuration. A migration needs a **data-only metadata sidecar** or separately verified structured mapping; never execute imported PHP configuration or infer choices solely from observed entry values.

## Unknown values and historical edits

`edit_entry_handler.php:230–258` reads, trims/truncates and coerces custom values according to the source column. Its required-field branch checks emptiness; it does **not** validate membership in `select_options`. Thus client dropdown restrictions are not proof of source server rejection. The actual select class emits no selected option for a missing historical key, while detail/report rendering falls back to raw text. This can lose a historical value when a browser defaults the editor to its first option.

A suitable deliberate native equivalent is to validate **new** select values server-side, preserve unchanged historical values on unrelated edits/duplication/import, render a clearly identified historical option to authorised viewers, and never silently map an unknown key to the first current choice. Decide retirement semantics explicitly and test them through actual requests. A datalist must continue to allow unlisted values. These are recommended native validation/retention semantics; this read-only packet does not claim MRBS enforces them.

## Concrete native backlog

At the tested commit, the actual native policy schema accepts `type`/`options` on a nested custom definition but **silently strips them**. Only key/label/required/hidden survive. The pure native report filter matches raw `zzq`, misses `Coffee`, emits raw `zzq` in its cell, and accepts an arbitrary new custom value. The actual UI currently renders every booking custom field as a free-text input. The migration infers custom names from entry columns, stores strings and marks every inferred field hidden; it neither accepts nor preserves option metadata. Its data-only envelope rejects unknown headers, so a sidecar requires an intentional validated format extension.

| Matrix scope | Required native obligation and verification |
| --- | --- |
| ADMIN-09, related ADMIN-11 | Persist revisioned custom entry definitions with field mode, ordered stable values/current labels, default, mandatory/area rules and visibility. Validate metadata and duplicate values, provide select/datalist controls, preserve historical values and reject unsupported metadata explicitly. Broader typed/pattern/help capability remains separately open. |
| BOOK-06 | Resolve labels from permitted current definitions after redaction. Prove label rename, Unicode, numeric-source normalization, empty placeholders, hidden/private keys and labels, and immediate same-JWT revocation. Record whether raw-key/historical fallback search deliberately extends source behaviour. |
| REPORT-01/02/03 | Apply label-aware substring field filters and suggested labels, display permitted labels consistently across JSON/HTML/CSV/XLSX/PDF while retaining a defined raw-value export contract. Keep redaction before filtering and formatting. |
| IMPORT-01/03, REPORT-02 | Reconcile source definitions/config metadata with raw entry data, retain source IDs/history, and preserve raw `X-MRBS` custom values through editable iCalendar round trips or explicitly report unsupported fields. Native current ICS output omits custom values; calendar import currently writes empty custom fields. Do not silently claim those workflows preserve them. |
| MAIL-02, LOCALE-02 | Use current permitted choice labels in mail/detail presentation and preserve raw values independently. Decide translated-label/configuration semantics and qualify supported locales; this audit is not general mail or localisation acceptance. |

The [expected fixture set](custom-choice-source-readonly/expected-fixtures.json) supplies independent assertions for this implementation batch. None of its future native feature cases is marked executed merely because this audit describes it. The established hidden/private access tests remain valid evidence for their current plain-text field contract, not evidence of unimplemented choices.

## Reproduce and provenance

Use the [probe](custom-choice-source-readonly/probe.php) and [runner](custom-choice-source-readonly/reproduce.py) together with the existing portable official PHP8.4.29 runtime. From the repository root:

```powershell
python tmp/phase-review/phase2-parity/docs/review/phase-2/custom-choice-source-readonly/reproduce.py tmp/phase-review/mrbs tmp/phase-review/privacy-search-fix-acceptance tmp/phase-review/calendar-print/tmp/privacy-source-readonly/php-runtime/php.exe
& '.\tmp\phase-review\node-runtime\node-v22.12.0.exe' 'tmp/phase-review/phase2-parity/docs/review/phase-2/custom-choice-source-readonly/native-probe.cjs' 'tmp/phase-review/privacy-search-fix-acceptance' '<owned output JSON>'
```

The final probe exits0 with zero stderr. Its execution manifest verifies **13 source and eight native files** unchanged, plus unchanged source Git status and exact source/native commits. The native pure probe additionally protects its two loaded modules and records zero DB calls. Initial CLI extension-path quoting and explicit `eval` namespace setup were corrected locally; retained initial setup logs are not product failures. The reported-production1.12.2 tag has identical canonical `is_assoc`, report matcher and select DOM fragments in a [static comparison](custom-choice-source-readonly/version-comparison.json). No older release or live configuration was executed or inferred. No parity matrix status is changed.
