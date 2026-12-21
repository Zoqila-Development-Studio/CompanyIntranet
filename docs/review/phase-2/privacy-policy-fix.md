# Privacy policy and permitted-value search correction

This batch addresses the three reproduced failures in the independent
`75e5593` privacy/search acceptance packet. BOOK-05 and BOOK-06 remain in
progress until their complete source/UI comparisons are qualified.

The reference is MRBS 1.13.2, commit
`87e8b90a77554915cf0386fae1abd343e01969b3`: interactive privacy save rules in
`web/edit_entry_handler.php:376–383`, effective override in
`web/functions.inc:2771–2784`, and the separate `CLASS` import path in
`web/import.php:391,492–494,639–673`.

- `privateEnabled` explicitly controls employee privacy selection. Existing
  native rooms retain enabled selection when the property is omitted. MRBS
  exports map their actual `private_enabled` value, whose source default is
  disabled. This deliberate default difference preserves existing native rooms.
- Mandatory privacy requires the configured default, including public. Explicit
  room managers and administrators can choose while selection is enabled.
  Disabled selection uses the mandatory default for every actor, or public
  when mandatory is off. Preserved-schedule series edits use the same rule.
- Display overrides affect reads without rewriting stored flags. The existing
  availability/details permission separation remains: a public override never
  grants details. Authorised responses include `stored_private` so opening or
  dragging a booking does not turn a display override into a destructive edit.
  Registration endpoints consult effective privacy as well.
- iCalendar imports preserve their `CLASS` flag independently of interactive
  form defaults, matching the separate source import workflow. Historical MRBS
  migration continues to preserve source flags and source IDs.
- Employee search includes custom values only after the current user's normal
  redaction. Hidden/internal values and property names are not indexed through
  this addition. Associative choice configuration/label search remains open.
- Admin Panel controls expose selection, default, mandatory default and the
  three display overrides. The employee checkbox reflects forced policy and
  displays an active room override.

Local developer checks: six registered database-backed regression groups pass,
including all 32 explicit source save-mode combinations, manager/default
behaviour, non-destructive override cycling, preserved recurrence, permitted
search and source setting mapping. TypeScript and the production Vite build
were run separately and both passed. Independent real-route acceptance and
browser qualification are subsequent evidence, not inferred from these checks.

No schema migration, production write or permission grant is introduced.
