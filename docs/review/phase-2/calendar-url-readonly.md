# CAL-04 incoming calendar URL reference

Pinned source: MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`. This small read-only pass adds **35 actual anonymous HTTP GET context comparisons**, **nine actual `standard_vars.inc.php` helper executions with explicit dependency stubs**, and **seven runtime-file/pinned-byte checks**. It changes no source/native code, configuration, application records, branches, services or parity statuses. No browser was used. Native UUID/current-grant selection is an explicit intranet mapping; this packet is a reference for the integrator's incoming-selection helper, not native verification.

Evidence: [HTTP contexts](calendar-url-readonly/http-results.json), [helper cases](calendar-url-readonly/hidden-helper-results.json), [fixture/settings context](calendar-url-readonly/fixture-context.json), [source digest](calendar-url-readonly/source-digest.json), [HTTP reproduction](calendar-url-readonly/reproduce-http.py), [helper reproduction](calendar-url-readonly/reproduce-hidden.py), and [manifest](calendar-url-readonly/manifest.json).

## Parsing and selection order

Actual source `standard_vars.inc.php:11-103` applies this order:

1. Read `page_date`, `view` (configured `default_view` fallback), integer `view_all` (configured `default_view_all` fallback), numeric year/month/day, numeric area/room and optional kiosk string.
2. Missing/zero area uses `get_default_area()`. Missing/zero room uses `get_default_room(area)`. A supplied room does **not** determine or reconcile area.
3. For non-Day, suppress all-room mode when only one enabled/visible room exists and `always_offer_view_all=false`.
4. Load selected area's settings/timezone. Then nonempty successfully parsed `page_date` replaces the entire numeric year/month/day trio.
5. Start from current time in that area timezone. Outside kiosk mode, use the requested date **only if all three numeric components are nonempty**. Partial components are not merged with current year/month/day.
6. Advance the selected date to the next non-hidden weekday for **every view**, including Year, unless all seven entries are hidden.
7. Later, `index.php:478-492` takes `abs(room)` and forces `view_all=1` for a negative room. Presence of kiosk forces Day. `CalendarFactory` then selects the view implementation; an unknown view throws rather than falling back.

`grab_globals.inc.php:43-112,178-182` cleans integers with `intval`, including numeric prefixes. GET can override a value already supplied by POST. The current pass sends GET only and does not qualify POST behaviour. Source `split_iso_date` is not its stricter `validate_iso_date`: it calls `DateTime::createFromFormat` and accepts normalized overflow dates rather than requiring a round-trip match.

## Actual HTTP observations

Each request is an ordinary read-only `index.php?...&refresh=1` GET. Pinned1.13.2 returns the actual normalized `context`, heading and calendar HTML; the packet keeps context and synthetic-content markers/hashes, rather than raw pages or session tokens.

| Input | Actual result | Native consequence |
|---|---|---|
| No selection or only numeric date | Current configured Day/all context; selected **area2/room3**. Full2030-01-14 date is respected. | Source `default_room=0`; Annex sorts before Main Building. Do not hardcode first database ID or the fixture's area1. |
| `page_date=2030-02-16` plus conflicting2030-01-14 trio |2030-02-16 wins. Empty `page_date` keeps the complete numeric trio. | Explicit supported date overrides defaults/saved state. State-to-URL synchronization should not discard the incoming selection before resources/preferences finish loading. |
| Malformed/partial `page_date` plus complete numeric trio | Source renders2030-01-14 from numeric fields. Source code raises a notice, but the actual response remains valid JSON/HTTP200; the notice is not asserted visible in the page. | Choose a disclosed safe invalid-date fallback; do not require copying source notice/error handling. |
| `page_date=2030-02-31` / `2030-2-3` | Normalizes to2030-03-03 / accepts2030-02-03. Numeric year2030/month13/day33 becomes2031-02-02. | These are observed permissive source rules. A strict native real-date parser is a safety improvement and must be recorded as such rather than silently treated as identical input acceptance. |
| Only day; month+year; day0; year0 | Entire date falls back to today's selected-area date. | Do not accidentally combine a stale partial date with defaults to create a different valid day. |
| `room=-1`, `view=week` | room1 and all-room mode. `view_all=2` or -1 is retained numerically and renders all rooms; text `true` becomes0. `room=1xyz` becomes1. | Native room IDs are stable UUIDs; use an explicit all-room flag and strict accepted values. Do not numeric-coerce UUIDs or unknown input. |
| Area2/room3 plus `view_all=1` | Single-room mode because area2 has one room. Area2/room=-3 forces all-room mode **after** that suppression. | Negative-room sequencing is an upstream inconsistency; native one-room presentation can remain coherent. |
| Room1 without area | Default area2 remains while room1 is selected. Explicit area2/room1 also remains mismatched and renders existing Room1 `Team Standup` content. | Native should reconcile room/area using its currently permitted resource list, with a documented room/area precedence. Do not preserve a mismatched pair. |
| Unknown area999999 or area-1 plus valid room1 | Context keeps the invalid area; single-room Week still renders `Team Standup`. Unknown room999999 stays selected and produces the source empty-room timetable. | Never treat raw URL IDs as authorized resources. Resolve against current grants/activation, then safely fall back or show an explicit unavailable selection; do not copy invalid-area rendering. |
| Day with area1/room3 | Context retains room3 but Day displays area1's Room A/B. | Source normal Day is all rooms in the area, regardless of selected room/view_all. Native explicit room filtering may be a useful disclosed extension. Kiosk Room is a separate source path. |
| Direct `view=year` for a clock area | Year renders despite the normal navigation threshold hiding Year. | A hidden navigation option is not authorization or an invalid view. |
| Invalid `fortnight`, empty view, wrong-case `Day` | HTTP200 **non-JSON error output**, not a valid context. | Native should safely recognize an allowlisted view or apply a documented fallback. Do not copy an exception page presented as success. |
| `kiosk=room` plus Month/future date | Source forces Day/current date (or tomorrow after last clock slot), ignoring the requested2030 date. This observed request stayed on today's date. | Native paired tablet URLs/credentials remain a separate route and permission contract. An employee URL parameter must not bypass pairing or provision a kiosk session. |

## Hidden days, timezone and defaults: actual versus static scope

The current real source configuration has `hidden_days=[]`, Day default, default-all true, default-room0 and `always_offer_view_all=false`. Its global timezone is Africa/Johannesburg, while all three existing areas use Etc/UTC. The actual default area is Annex (area2), whose alphabetical `sort_key` precedes Main Building. Every existing synthetic area and room is active. No data/settings fixture was created or changed.

The **nine helper cases** execute the actual pinned `standard_vars.inc.php`, actual `DateTime` and extracted actual `split_iso_date`/`is_hidden_day` functions. Explicit dependency stubs supply already validated query values, two ordinary rooms, a fixed default area/room and a process-local selected timezone. They make **zero database connections** and do not load source config. These are actual source control-flow checks with disclosed stubs, **not** complete HTTP permission/default-selection tests:

- For each Day/Week/Month/Year, requested Sunday2030-01-20 with weekends hidden advances to Monday2030-01-21.
- Hiding all seven days leaves the Sunday unchanged and avoids an infinite loop in every view.
- Year with numeric Sunday but overriding `page_date=2030-01-26` (Saturday) advances to Monday2030-01-28 in the explicitly selected Johannesburg timezone.

This anchor advancement is separate from the Year **renderer's** treatment of hidden weekdays: its occupancy table still includes every calendar day. Existing [calendar settings evidence](calendar-settings-and-admin.md) already supplies actual configured hidden-date/default/fiscal/rolling comparisons and is not broadened by these helper stubs.

`get_area_settings:1815-1905` loads the area's timezone **before** deciding today's date; an unknown area retains global/default settings. `get_default_area:1601-1669` first tries a configured enabled/visible default room's area, then the first enabled area with an enabled/visible room in area sort order, then the first enabled area. `get_default_room:1679-1712` uses the configured enabled/visible room only when it belongs to that area, otherwise first visible enabled room in room sort order. These configured-default/inactive/empty-area combinations are statically audited; this pass does not mutate fixtures to runtime-qualify every branch.

## Permissions, version differences and remaining evidence

Pinned `mrbs_auth.inc:475-478` has an unconditional **`is_visible(room) { return true; }` extension stub**. It does not implement native-style persisted individual/group room grants. The source rendering methods check enabled room names and that extension point; current fixtures contain no inaccessible/inactive rooms. Therefore there is **no actual private/restricted/inactive-room URL claim** here. Native must reuse current authenticated UUID resources and server grants, and revalidate on group removal, activation changes and history navigation. Private **booking** detail redaction is independently required and not qualified by this public fixture packet.

`standard_vars.inc.php` and `CalendarFactory.php` are byte-identical between pinned1.13.2 and reported-production1.12.2 (`38d51e05f4a0ab39820f3830ca5dcae5f34d8546`).1.13.2 adds the explicit normalized `context` object to refresh JSON;1.12.2 requires inspecting its HTML/page arguments instead. This is a static tag comparison, not a run of the older tag or verification of current production custom code/settings.

CAL-04 remains open for native URL hydration/history navigation, precedence versus saved/default selections, hidden-day/current-timezone choices, permission/activation changes and malformed/unknown IDs. Nondefault/private/inactive source fixtures are local acceptance setup work, not a new external blocker. A fresh authorized production settings/version snapshot is needed only for deployment-specific mapping. No whole row is marked verified.

Run the two colocated reproduction scripts from the main repository root. Results stay under `tmp/phase-review/calendar-url-readonly`. The HTTP script requires the existing source fixtures; the hidden-day helper requires no DB. The configuration hash remains `38f95146886eb2098afe6168d47312e6162d93e89813647045a0058a680a1728`.

