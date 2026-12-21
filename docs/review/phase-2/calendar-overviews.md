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
| Print and phone | Existing source print comparison and native print architecture | Retains mrbs-room-matrix/mrbs-month-matrix selectors and the original colgroup-free structure, allowing existing weekly Month tiling/context and readable reserved-time list. Existing mobile agenda, Day/single-room Week axes and Year remain intact. Actual new UI/print qualification follows candidate commit. |

Source all-room alternate orientation is explicitly unimplemented in CalendarMultidayMultiroom.php72–89. Native Day/single-room Week orientation remains an extension; no unsupported source transpose is claimed. Existing Year source/native evidence is in calendar-year.md. Source default Day/Month and keyboard/print context is in calendar-readonly-comparison-2026-12-15.md; report baselines remain in mrbs-comparison-2026-12-15.md.

## Candidate checks

-10new model groups pass: compressed runs/actions, single-slot forced Day, no-book/closed policy, current activation/grants/unverified data, Busy-only labels, adjacent/partial slots, overnight dates, named periods, fractional/second resolution and repeated DST hours.
-41existing Year/calendar/print model groups pass.
-Separate TypeScript check exits0.
-Separate Vite production build exits0 (38.42seconds); existing large-bundle warning remains.
-18actual source HTTP groups pass,18responses. Fresh loopback8197/database mrbs_calendar_overviews_review, six areas/twelve rooms/six synthetic bookings. Source PHP is the unmodified pinned archive; mail disabled; config restored exactly after forced-Day comparisons. No requests or mutations to8193/8195/8196 or production.

Source fixture setup initially used tentative bitmap4 for private, corrected to STATUS_PRIVATE1 before qualifying private visibility. An initial harness assumed the booked run must be first; overnight correctly reserves the final run, so the assertion now checks any occupied run. Raw probes/corrections are retained. No source/native behavior was changed to satisfy these assumptions.

This candidate is not full CAL-01 sign-off. Browser/phone/print evidence, source maximum-scale/DST combinations and other outstanding calendar policies remain separate gate items. No parity matrix status is changed.


## Dense-schedule correction before final visual qualification

The initial native candidate38963a4 plus persisted setting7ed4457 had source-style per-slot pixel minima. A controlled real-browser reproduction at7ed4457 found Month widths1,987,490px for a one-second/24-hour schedule and66,530px for a30-second/24-hour schedule. A21:00?24:00 reservation began75,600px/2,520px into its first date cell, beyond the initial scroll viewport. The two compressed runs retained all reservation data, but the initial view was impractical.

Pinned source FlexDiv.php73?80 deliberately emits `flex: length 0 lengthpx`; this is the source's minimum-size contract, not a claimed source defect or a source-normalization result. Native all-room Week/Month now deliberately improves readability with bounded date-column minima and zero-basis normalized run weights. The last three hours remain one eighth of each day, independently of slot resolution, without millions of horizontal pixels. Scheduling units and exact source drilldowns are retained. Existing Year geometry is unchanged.

The initial7ed4457 real-app pass completed20 groups plus a separate successful failure/recovery group. Its first creation assertion assumed datetime controls, whereas an explicit whole operating slot correctly uses the existing All day form; the corrected test checked Jan8 and08:00?10:00 before a real UI save. Its first failure-response assertion waited for aria-busy to clear; failed latest data correctly keeps that guard true, so a targeted rerun waited for the visible error then verified successful ordinary refresh. Both preliminary packets remain preserved. A POST fixture hydration assumption (create returns only id) was corrected with actual GET reads before the qualified pass.

The normalized candidate adds an eleventh model group for full-day1-second,30-second and30-minute schedules with a late reservation at exactly one eighth width. Together with existing calendar/Year/print groups,52models pass. Its separate TypeScript/build and affected UI/print/repeated-frame evidence will be recorded after the immutable normalized commit; the earlier20+1 UI results are bound to7ed4457 rather than silently relabelled.


Actual PDF inspection found a second candidate integration issue: the new overview colgroup was cloned unchanged while the existing Month print helper removed extra date cells, squeezing each seven-date tile into the first part of the full Month column model. DOM tile counts and reserved-time text alone did not catch this. The unnecessary overview colgroup was removed to restore the existing RoomMatrix/print contract. The malformed717d744 PDFs remain evidence, and actual replacement PDFs must be parsed, rendered and inspected before this subset is signed off.
