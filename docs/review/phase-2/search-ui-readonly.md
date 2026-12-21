# MRBS Search UI: independent read-only comparison

Status: **BOOK-06 remains in progress**. This packet qualifies the upstream Search contract and gives independent acceptance fixtures for the upcoming native global Search implementation; it does not verify that new implementation. Related rows: REPORT-02/03 for exports/privacy and AUTH-02 for live room grants. Choice-label semantics remain in `custom-choice-source-readonly.md`.

Pinned source: MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`. Native pre-global-search observations: immutable `47b84937d97dd36005fa784f98b0c1cb52f30978`. `provenance.json` records11 canonical source/native blob hashes. The integrator's active branch was deliberately excluded from these frozen native observations.

## Executed evidence

- Seven actual authenticated source HTTP groups: legacy pages20+13, Ajax33matches, date filters, creator text versus type label, full Search ICS and direct-empty endpoint behavior.
- Eight actual source browser groups in one Edge159 context: DataTables controls and default ordering, pagination, date sort, secondary text filter, CSV download, saved state, ICS download, details/calendar links and empty ordinary Search. Both screenshots were visually inspected. Context/browser closed.
- Fourteen pure MariaDB SELECT literal comparisons using the actual extracted, unmodified `DB_mysql::syntax_caseless_contains` method. No bookings were added for these comparisons.
- Guarded cleanup retired only the new level1 observer: level0, password rotated,9new sessions archived. Three pre-existing retired user rows,151entries,8areas, source handlers and private configuration fingerprints remain unchanged. MariaDB/PHP left running. No production requests.

## Input, scope and statuses

Dedicated Search (`web/search.php:120-244`) has a required keyword and optional **From** date, initially blank. It has no dedicated owner, room, area, booking-type or end-date input. Keyword searches creator username, title, description and eligible custom fields. A type label is not independently searched. Creator is displayed using `get_compound_name`, which need not equal the stored username searched. Source actor fixtures have identical username/display labels, so that distinction is static evidence here.

The header quick-search is a different entry point (`Themes/default/header.inc:261-300`): it submits the selected calendar context day as hidden From. Its room/area context does not restrict SQL results. The username shortcut prefers Reports; only its Search fallback searches username from today (`header.inc:306-328`).

With From absent, source search has no implicit lower/upper bound. Valid ISO From becomes source-default-timezone midnight and requires **entry.end_time > midnight**, so overlapping bookings remain. Invalid ISO dates are ignored and not perpetuated in the dedicated form. Actual2030-03-19,2035-01-01 and2030-02-30 responses matched independently calculated sets. Exact-midnight boundary follows the SQL predicate but had no inserted runtime boundary fixture.

All visible rooms are searched independently of selected calendar room/area. Actual33public matches came from7rooms; the eighth matching room contained only private entries and correctly contributed none. Stock `mrbs_auth.inc:475` is_visible returns true; Search SQL has no room/area disabled predicate and no approval/status exclusion other than privacy (`search.php:245-389`). Inactive-resource and pending/tentative behavior are **static contracts**, since this read-only pass did not change existing resources/statuses. Do not confuse retained native cancelled/rejected audit versions with source deleted bookings, which no longer appear in `entry`.

Private entries are excluded from these Search matches and exports according to actor/area override; they are not rendered as searchable Busy rows. Previous BOOK-05 packet qualifies the full owner/private/public override truth table. The new Search API must independently re-resolve native live grants and avoid matching hidden values.

## Results, sorting, pagination and export

Actual DataTables default is title ascending,25rows/page; page sizes10/25/50/100/All. Columns are **Brief description, Created by, Start time, Description**. Title opens details with a Search returl; time opens the appropriate area/room/local-date calendar. Numeric timestamp metadata sorts the displayed localized time. The legacy non-JavaScript path uses `$search['count']=20` and start-time ascending SQL pages, not title sorting.

Observed controls: Show/hide columns, `.ics`, Copy, CSV, Excel, PDF and Print; plus an independent secondary table Search and numbered pagination. Actual Next/page-size/date sort worked. Length, sort and secondary filter survived reload via DataTables local saved state. Copy/Excel/PDF/Print were observed controls, not individually downloaded/exercised in this pass.

With33primary-query matches, secondary creator filter selected16. Actual CSV exported all16filtered rows despite ten visible rows. Actual `.ics` exported all33primary server-query matches, **ignoring** the secondary DataTables filter and page. This distinction matters if mapping native exports to the visible filtered table. Search ICS and CSV are retained as synthetic evidence.

Empty ordinary Search renders an invalid-search error/no results table, and the browser keyword is required. Direct empty Ajax and ICS endpoints nevertheless returned all100privacy-permitted entries: an observed source endpoint quirk, not a recommendation to silently run unrestricted blank native searches. Native may reject blank queries consistently if the deliberate mapping is recorded.

## Text matching and collation

Actual source DB and name/description/create_by columns use `utf8mb4_unicode_ci`; server default is `utf8mb4_uca1400_ai_ci`. The extracted source LIKE helper escapes backslash,percent and underscore. Pure SELECT probes under the actual column collation prove CAFÉ/cafe and CAFE/café match; native JS lower/includes does not. LIKE here does **not** expand Straße to strasse or SS to sharp-s. Repeated spaces remain significant and wildcard characters are literal. See14qualified pairs in `collation-results.json`.

Mapped choice labels follow separate PHP `mb_strtolower`/`mb_strpos` semantics and do not inherit SQL accent folding. Do not globally fold every search field identically. Production collation/settings remain unknown deployment evidence, not assumed equal to this local source DB.

## Native obligations still open

At frozen47b8493, calendar Search is scoped to the visible room/area and displayed date interval; `listBookings` requires a bounded interval of at most367days (default yesterday through31days ahead). `include_history=true` already supports inactive resources and historical statuses within that bounded interval. My Bookings and register pagination are distinct bounded workflows; existing Reports has separate filters/exports. These existing capabilities do not provide source-wide optional-From Search across retained history/future.

Implement a discoverable global search without changing useful calendar search. Qualify16independent fixtures in `expected-fixtures.json`, including table controls, export scope, source text collation, retained inactive resources and live permission/private-oracle checks. Explicit native owner/type filters may be useful additions, but their absence is not a source Search parity gap. BOOK-06 cannot close from mapped-choice labels alone.

## Reproduction and harness corrections

Run from repository root, with the owned loopback source DB/PHP and private environment available: Node22 `setup.cjs` (fresh fixture only), Python `search-http.py`, Node22 `search-browser.mjs`, Node22 `collation.cjs`, then Node22 `cleanup.cjs`. Browser script resolves root Playwright and uses installed Edge. Scripts retain only synthetic public results; generated credentials/session files stay under ignored `tmp/`.

Initial harness corrections were retained as limitations: renamed `http.py` to prevent shadowing Python's stdlib; corrected the expected public-room count8to7 because one source room contains only private matches; scoped repeated-name selectors to the dedicated form rather than the header; used actual DataTables2 selectors/button label; used ASCII Unicode escapes after a Windows output-encoding issue. None changed product or source expectations. Source requests are read-only except the explicitly authorised new account setup/retirement. No blanket API/native acceptance is claimed by these upstream comparisons.
