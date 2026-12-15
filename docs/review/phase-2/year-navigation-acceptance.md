# Integrated Year navigation acceptance

This targeted review tests the root workspace changes at product commit `83d84db2d62d6f9fdc8f0292b5ee6e343e85601a`, served by the Year integration Vite5199 instance. Its checkout HEAD is `9fef329d95c2a858b6476f7a19b42cf7749b95c9`, which adds previously recorded evidence and a harness wording clarification; `git diff 83d84db HEAD -- src` is empty. The harness checks that product identity before creating fixtures. The actual, unchanged application API3197 uses dedicated `company_intranet_year_review` on loopback MariaDB3317.

**Twelve actual checks pass, process exit0, no uncaught exceptions.** [Results and observed request ranges](year-navigation-acceptance/results.json), [process output](year-navigation-acceptance/browser.txt), [saved Year phone agenda](year-navigation-acceptance/saved-year-phone.png), and [last operating day's overnight reservation](year-navigation-acceptance/overnight-year-tail.png). Both screenshots were inspected. The browser is closed and `cleanup:true` confirms original configuration restoration, owned account retirement and owned room/area restrictions. No production build or production service was involved.

The review creates a fresh persisted administrator, a mixed area with a four-period room and an eighteen-slot clock room, another clock area, and an overnight room. All requests use the authenticated native API; only synthetic account insertion and final fixture retirement use local SQL. No product files, schema or permission logic are modified. Browser contexts run sequentially with the integrator's separate verification.

The outer View selector and calendar shortcut must offer Year for an eligible selected room even when its area also contains a high-slot room. An above-threshold selected room, mixed All rooms, or threshold0 must hide optional Year. The current/configured/owner-saved Year remains selected and renders despite the hidden shortcut. On phones the current saved Year remains an agenda, while an optional Year choice has CSS `display:none`. My Bookings retains all timescales and its existing status/date controls independently of the availability threshold.

The overnight test enables real shared20-minute resolution, confirms the returned room policy has `_closingDayOffset=1`, creates a booking on January1 after midnight belonging to December31's operating window, and checks the actual Year request extends its exclusive end to January2. The December31 occupancy label must contain that booking. An otherwise identical unextended API query must omit it. This exercises a valid next-day effective window; it does not establish every theoretical `_closingDayOffset`/clock combination or configured source DST equivalent.

Reproduce from the isolated calendar review worktree with its existing dependencies and private local environment:

```powershell
node --env-file=<private-local-review-env> scripts/review/year-navigation-acceptance.mjs
```

The harness is [versioned here](../../../scripts/review/year-navigation-acceptance.mjs). It rejects a different database/host/port and a changed integration source tree. Results and screenshots are written under its own `tmp/year-navigation-acceptance`, with configuration restoration, actor retirement, restricted owned rooms/areas and preserved booking history in `finally`.

The first run passed nine navigation/mobile checks, then exposed a harness assumption about existing My Bookings behavior: Year's Next dates action advances to the next year's boundary (`2031-01-01`), not the same month/day (`2031-01-15`). The assertion was corrected to the established implementation, and the final check also requires a successful `mine=true`, approved-status API response for that boundary. This is a harness correction, not a product change.

Incoming URL-based selection remains open: this review uses actual controls, configured defaults and server-persisted owner choices. It adds subset evidence for CAL-01/CAL-04 and does not close the wider parity matrix rows or CAL-03 accessibility/print qualification. The separate [Year review](calendar-year.md) retains the model, TypeScript and repeated screenshot evidence; this targeted browser pass is not a new production-build or deployment claim.
