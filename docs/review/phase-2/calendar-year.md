# Year occupancy review

This batch implements the Year subset of **CAL-01/CAL-04**. It does not close either matrix row. The reference is MRBS 1.13.2 at `87e8b90a77554915cf0386fae1abd343e01969b3`; production's previously observed 1.12.2 installation and its local presentation settings remain separate qualification work.

## Reference and implementation

The independent [nineteen-check, read-only source comparison](calendar-readonly-comparison-2026-12-15.md) demonstrates the default structures and link destinations. `web/lib/MRBS/Calendar/CalendarMultimonthOneRoom.php:50–159` supplies twelve month rows, columns1–31, invalid-date padding and within-day slot strips. `CalendarMultimonthMultiroom.php:71–169` supplies room rows and twelve month columns, with consecutive daily scheduling slots. Native Year now follows these structures instead of twelve mini-month reservation-count widgets.

Each single-room date opens Day. Month row labels open that room's Month. An all-room month strip opens its room's Month, column month labels retain All rooms, and room labels open single-room Year. Existing Day/Week/Month booking gestures remain in their existing implementation.

`Calendar.php:150–171` counts a normal, non-DST operating day's slots. `web/systemdefaults.inc.php:454–460` and `web/index.php:250–289` gate the Year navigation link with `max_slots_for_year_view` (default4), rather than forbidding source direct Year URLs. The native audited calendar setting `maxSlotsForYearView` accepts integers0–172800; zero hides the shortcut while configured/current Year selections still render. Phone CSS also hides it, retaining the intranet's compact agenda. Native incoming calendar URL selection is not implemented or qualified by this batch. The outer workspace View selector is an integrator-owned follow-up.

Both Year loops include every calendar date, independently of hidden weekdays; optional labels repeat on both sides/ends. The native implementation retains those rules, fiscal/rolling year boundaries and leap days. The source comparison's default geometry and threshold observations are runtime evidence; nondefault source fiscal/rolling/hidden/repeated-label combinations were source-reviewed rather than newly executed in that pass.

Native strips distinguish reserved, unreserved, closed and unverified data, use existing booking-type styling and preserve server-provided Busy redaction. They keep operating dates in the room's timezone. Named periods use logical scheduling units, including untimed periods. Clock intersections use UTC instants, including overnight and daylight-saving transitions. Runs are compressed at reservation boundaries: a second-resolution month is not millions of DOM elements. Existing current-response, failed-request and search guards remain responsible for withholding unverifiable occupancy.

## Verification scope

Implementation tested: **`7ea5e76`**, with the parent's settings commit `b264274` cherry-picked locally as `e554de2`. The subsequent evidence commit changes documentation and corrects one harness assertion's wording from "direct" to "selected" Year; it changes no product behavior. The raw browser results retain the original wording: the check used workspace selectors, not an incoming calendar URL.

| Check | Result and evidence |
|---|---|
| Native calendar models | **36/36** groups pass, including twelve new Year groups. [Process output](calendar-year/models.txt). |
| Year setting API | **2/2** actual groups pass: defaults/bounds and authenticated role/revision/audit/current-user reads. [Output](calendar-year/settings-api.txt). |
| TypeScript | Separate `tsc --noEmit`, exit0. [Verification metadata](calendar-year/visual-results.json). No isolated production Vite build. |
| Actual native SPA | **21 checks**, zero uncaught page exceptions: geometry/slot position, all four link types, hidden/fiscal/rolling/leap conventions, threshold/Admin control, current detail/group removal, search and failed-response guards, saved palette, tablet and phone overflow. [Results](calendar-year/results.json), [reproducible harness](../../../scripts/review/calendar-year.mjs). |
| Repeated visual checks | **16 nonblank frames**: Playwright Chromium and Puppeteer Edge, two captures each (single/all rooms), company/saved-dark palettes at1440×1000 and820×1180. Every frame was inspected. **Zero console/page errors and zero HTTP errors**. [Curated summary](calendar-year/visual-results.json). |

Review captures: [single-room company](calendar-year/year-single-company.png), [all-room company](calendar-year/year-all-company.png), [saved dark desktop](calendar-year/year-single-dark.png), [saved dark tablet](calendar-year/year-tablet-dark.png), and [phone agenda](calendar-year/year-phone-agenda.png). Full repeated frames are retained alongside them. Timetable overflow stays inside its labelled scroll region; the all-room Year intentionally preserves one-pixel-minimum scheduling units and can require horizontal scrolling.

The first interrupted runs found harness-only assumptions: the refresh button is named `Refresh availability`; membership removal correctly retains other authorized rooms rather than removing every calendar. Both assertions were corrected before the final21-check pass. The source/native deep-link distinction above is a later wording clarification, not an additional runtime claim. No product defect was concealed by these changes.

The isolated review uses `company_intranet_year_review` on local MariaDB3317, API3197 and Vite5197. Synthetic accounts and fixtures are created through the authenticated native API, except persisted group/grant setup and revocation using the same local tables. Company branding is copied from the existing local review's public branding settings; saved Dark Professional is applied using the real preferences API. No production database, account or service is involved.

Reproduce the model checks with Node22.12+ and existing dependencies:

```powershell
node --experimental-strip-types --test scripts/review/booking-year.test.ts scripts/review/booking-calendar.test.ts
node node_modules/typescript/bin/tsc --noEmit
node --env-file=<private-local-review-env> --test --test-concurrency=1 backend/test/year-settings.test.js
node --experimental-strip-types --env-file=<private-local-review-env> scripts/review/calendar-year.mjs
```

`calendar-year.mjs` rejects other database names/hosts/ports and retires/restores its interrupted prior fixtures before a new run. Its private fixtures remain under `tmp/calendar-year`; never publish their tokens. The companion fixture utility switches persisted palettes for screenshot loops and restores global configuration and retires only its owned fixtures after capture. The unchanged application middleware and1000-request/15-minute limiter were retained; its existing window naturally reset at09:26:28 local before the last screenshot configuration. No restart or cap change was used. Final cleanup restored the original local calendar configuration, deactivated owned users and restricted owned rooms/areas while preserving reservation history.

The model suite adds twelve groups to the existing twenty-four: source-style navigation counts; real within-day positions; outward quantization; adjacent bookings; cancelled/rejected/superseded exclusion; second-resolution compression; mapped/untimed and multiday periods; overnight/year boundaries; spring/fall UTC intervals; fiscal/rolling/leap dates; unverifiable inputs; and closed dates retaining reservations. These prove native model outcomes, not complete configured-source equivalence.

## Remaining qualification

All-room Week/Month source occupancy and drilldowns, their presentation options, autoscroll/state, full print/accessibility qualification and remaining gesture combinations are outside this Year batch. Source runtime DST, maximum scale, large room collections and nondefault Year combinations still need controlled comparisons. Source focus loss on refresh is a known reference defect, not a behavior to copy. The wider CAL-01/CAL-03/CAL-04 completion gate remains open until those outcomes have evidence. TypeScript and production Vite must be run separately by the integrator on the combined feature branch; no production build or deployment was performed by this isolated agent.
