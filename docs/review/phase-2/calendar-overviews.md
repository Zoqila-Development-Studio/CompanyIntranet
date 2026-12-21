# All-room Week and Month occupancy candidate

Scope: CAL-01/CAL-04 all-room Week/Month occupancy and drilldowns only. Base a62e887c30879f2c2b195a71a5303ac385de07d5. No booking transaction, schema, permission, backend or Boardrooms page changes. The pinned reference is MRBS1.13.2,87e8b90a77554915cf0386fae1abd343e01969b3. Production settings remain unknown.

## Source mapping

| Contract | Source and runtime evidence | Native mapping |
|---|---|---|
| Room rows/date columns; one anchor containing proportional occupied/free scheduling runs | CalendarMultidayMultiroom.php160–201; Calendar.php43–112; FlexDiv.php73–100. Existing19read-only calendar comparisons plus this fresh18HTTP comparison | BookingRoomOverview replaces detailed RoomDay cards only for all-room Week/Month. Runs reuse the verified Year scheduling model and allocate nodes at booking boundaries. |
| Multi-slot day cells open Day retaining all rooms | CalendarMultidayMultiroom.php177–181; actual six configured source areas in Week/Month | One labelled keyboard button per room/date invokes existing onDate+Day callback; room selection remains All rooms. |
| One-slot empty/occupied cells create/open a reservation; optional forced-Day | CalendarMultidayMultiroom.php177–198; systemdefaults.inc.php675–679. Actual clock-single and period-single Week/Month comparisons with false/true setting | overviewAction uses normal scheduling units. Empty creation additionally requires current book permission and an open policy day. Whole-slot explicit ranges preserve the clicked local operating date. viewAllAlwaysGoToDayView defaults false; persisted setting/admin control is integrator-owned. |
| Room labels retain Week/Month and select single room | CalendarMultidayMultiroom.php127–133; actual room-label hrefs for all18responses | Overview calls existing room callback without forcing Week; Day timetable's existing Week shortcut is unchanged. |
| Hidden weekdays and optional repeated labels | CalendarMultidayMultiroom.php136–158,199–212; actual hidden Sunday/Saturday and both repeated-label settings | Current calendar settings control visible columns and repeated row/column labels. Year continues including every date. |
| Private occupancy uses only permitted calendar text | Map.php208–246; authenticated source viewer/admin comparisons | Render only returned titles/period ranges. Busy has generic styling and no pending/owner/notes metadata in tooltip or accessible label. Current room/area activation and availability govern inclusion. |
| Overnight, periods and fine slots | Calendar.php150–171; Map.php112–174; actual overnight, one/three periods and30-second source comparisons | Existing yearDay uses local operating windows and compressed scheduling units. Fractional-minute/second and UTC DST models are checked. This does not claim complete source DST equivalence. |
| Print and phone | Existing source print comparison and native print architecture | Retains mrbs-room-matrix/mrbs-month-matrix selectors and colgroups, allowing existing weekly Month tiling/context and readable reserved-time list. Existing mobile agenda, Day/single-room Week axes and Year remain intact. Actual new UI/print qualification follows candidate commit. |

Source all-room alternate orientation is explicitly unimplemented in CalendarMultidayMultiroom.php72–89. Native Day/single-room Week orientation remains an extension; no unsupported source transpose is claimed. Existing Year source/native evidence is in calendar-year.md. Source default Day/Month and keyboard/print context is in calendar-readonly-comparison-2026-12-15.md; report baselines remain in mrbs-comparison-2026-12-15.md.

## Candidate checks

-10new model groups pass: compressed runs/actions, single-slot forced Day, no-book/closed policy, current activation/grants/unverified data, Busy-only labels, adjacent/partial slots, overnight dates, named periods, fractional/second resolution and repeated DST hours.
-41existing Year/calendar/print model groups pass.
-Separate TypeScript check exits0.
-Separate Vite production build exits0 (38.42seconds); existing large-bundle warning remains.
-18actual source HTTP groups pass,18responses. Fresh loopback8197/database mrbs_calendar_overviews_review, six areas/twelve rooms/six synthetic bookings. Source PHP is the unmodified pinned archive; mail disabled; config restored exactly after forced-Day comparisons. No requests or mutations to8193/8195/8196 or production.

Source fixture setup initially used tentative bitmap4 for private, corrected to STATUS_PRIVATE1 before qualifying private visibility. An initial harness assumed the booked run must be first; overnight correctly reserves the final run, so the assertion now checks any occupied run. Raw probes/corrections are retained. No source/native behavior was changed to satisfy these assumptions.

This candidate is not full CAL-01 sign-off. Browser/phone/print evidence, source maximum-scale/DST combinations and other outstanding calendar policies remain separate gate items. No parity matrix status is changed.
