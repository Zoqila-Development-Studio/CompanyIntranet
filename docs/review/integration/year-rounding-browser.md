# Combined Year, rounding and Whiteboards browser acceptance

**16 source-specific browser flows and 16 repeated screenshot frames pass** against integration commit `fc14fef7c60986b9bbad7b8924468c785e379137`. The main runner exits zero, has no uncaught page errors and records no non-loopback request origins. This is additional UI integration evidence; it does not close full MRBS parity or recount the earlier 44-flow acceptance. See [results](year-rounding-browser/results.json), [terminal log](year-rounding-browser/browser.txt) and [manifest](year-rounding-browser/manifest.json).

## Environment and scope

Only the new local database `company_intranet_year_rounding_ui_review` on MariaDB 3317 is used, with all three migrations and the local seed completed before startup. The actual full Express middleware runs at `127.0.0.1:3201/api`; Vite serves the exact combined checkout at `127.0.0.1:5201`. Services were started once as persistent foreground sessions on previously free ports. They were not stopped or restarted. The unchanged ordinary API limit is 1000 requests per 15 minutes. Temporary profiles, credentials, tokens and HARs remain under ignored `tmp/`; none is included here. Existing released Whiteboards is qualified, not later independent editor work.

The tracked runner is `scripts/review/year-rounding-workspace.mjs`, SHA-256 `75d2d335e3cce7b3a3d1b3eb36453f4dfda83b7488319cbe7560331a9ba8a3e7`. Private setup uses generated local actors and the guarded database name/loopback 3317. From the repository root the executed command was `python tmp/phase-review/run-year-rounding-workspace.py`; its Node argument is the tracked runner with `--env-file=tmp/phase-review/year-rounding-ui.env`, from the Phase 2 worktree. The included [loop setup](year-rounding-browser/year-rounding-loop-setup.mjs) reads only its private fixture and carries no credential itself.

## Actual interaction checks

1. Actual sign-in, personal library and Excalidraw rectangle save are confirmed by the combined API.
2. Other employees and administrators cannot read or list the owner canvas.
3. Saved Excalidraw CSS coexists with actual single-room Year occupancy and authorised private period details.
4. Year day drilldown opens the correct named-period schedule without opening a booking dialog.
5. All-room Year occupancy opens the selected room and month through its actual drilldown.
6. Current Boardroom Admin Panel reports work after editor and Year navigation with report-only date controls.
7. Removing the details group on the same session clears the private report and fresh results show Busy only.
8. Report controls and redacted results remain reachable on a narrow phone viewport.
9. The combined clock form previews both outward-rounded boundaries through the keyboard without writing a reservation.
10. Save interruption preserves the draft and retry stores exactly the previewed UTC interval.
11. A rounding-induced conflict is visible and leaves the confirmed reservation unchanged.
12. Year occupancy also redacts removed detail access and retains keyboard-reachable date navigation.
13. Year switches to a readable mobile booking agenda without document overflow.
14. Saved Dark Professional Year occupancy remains usable on desktop and phone.
15. Saved-dark rounded preview and keyboard controls fit the phone viewport after Year navigation.
16. Editor role alone still cannot manage the restricted room.

The drawing is created through the personal library, a rectangle is drawn in the real embedded editor, Save is confirmed by the server and scene elements are read back. Other employees and administrators receive 404 for that board and cannot list it. Navigation then continues in the same SPA with Excalidraw CSS loaded into named-period Year occupancy, day/month drilldowns and the actual Boardroom Admin Panel Reports tab. A standard user retains the Admin Panel through an explicit manage grant on a different room while removal of a details group clears the private report; fresh report and calendar details show Busy. The browser session is retained throughout.

The real clock form previews 09:07 to 09:33 as 09:00 to 09:40 without a database write. A controlled 503 preserves the draft; retry stores exactly 07:00 to 07:40Z in Africa/Johannesburg. A subsequent rounding-induced conflict leaves the booking unchanged. The saved Dark Professional preference is confirmed by body background `rgb(15,23,42)` and the captured layouts. On phone the Year view uses the compact occupied-date agenda; the desktop occupancy table is intentionally hidden.

## Review captures and repeated loops

| View | Desktop | Phone |
| --- | --- | --- |
| Company Year | [capture](year-rounding-browser/year-company-desktop.png) | [agenda](year-rounding-browser/year-company-phone.png) |
| Saved dark Year | [capture](year-rounding-browser/year-dark-desktop.png) | [agenda](year-rounding-browser/year-dark-phone.png) |
| Actual reports | [capture](year-rounding-browser/reports-company-desktop.png) | [capture](year-rounding-browser/reports-company-phone.png) |
| Rounded preview | [company](year-rounding-browser/rounded-preview-company-desktop.png) | [saved dark](year-rounding-browser/rounded-preview-dark-phone.png) |

The [saved editor](year-rounding-browser/editor-company-desktop.png) is also captured. Playwright and Puppeteer each run two iterations for company/dark at 1440x1050 and 390x844: four sequential batches, 16 nonblank frames. Each loop reloads the saved editor and opens Year in the same SPA, alternates single/all-room occupancy, verifies Excalidraw CSS remains loaded and checks page overflow; phone captures verify the visible agenda. The frameworks both use Chromium; this is not Firefox, Safari or physical-tablet qualification. All four final loop runs exit zero with no uncaught page exceptions. Puppeteer with Edge additionally records 16 identical console messages: `Permissions policy violation: unload is not allowed in this document.` They occur while the loaded editor is being used/navigated and remain in the included console logs. The Vite page response has no Permissions-Policy header. No other error-level console message is present. The actual server-confirmed save and subsequent SPA navigation pass; these messages are retained as a browser-policy observation, not silently discarded. Profiles and HARs are excluded.

## Preliminary observations and cleanup

Harness corrections are preserved separately: the groups endpoint correctly returns 201, Excalidraw's visible radio label must be clicked rather than its pointer-disabled input, a room manager lands on Room setup before selecting Reports, and the loop's pre-setup selector must permit the initial Day default. Puppeteer's uninstalled default Chrome was replaced by an explicit path to the existing headless Edge executable; Playwright uses its installed Chromium. The first company phone loop also measured all-room occupancy before its fresh reservation response arrived; the final setup waits for reserved rows and the visible mobile agenda before asserting. Its [preliminary log](year-rounding-browser/preliminary-phone-ready.txt) is retained separately. None required a product change.

A preliminary 14-flow attempt measured the booking dialog immediately after shrinking the viewport and saw its previous 997.5px height. [Read-only differential geometry](year-rounding-browser/preliminary-dialog-diagnosis.json) proves the 200ms size transition settles to 801.8px (top 21.1/bottom 822.9) in an 844px viewport, both with and without Excalidraw CSS. The final assertion waits 300ms before measuring; see [final geometry](year-rounding-browser/phone-geometry.json). The [immediate frame](year-rounding-browser/preliminary-failure.png) and [preliminary log](year-rounding-browser/preliminary-fourteen-flow-log.txt) are retained as harness observations. No CSS fix was needed.

Before the final rerun/loops, the existing API window was allowed to reset normally; limits and services were unchanged. Browser use was handed to the reports agent while waiting, then resumed sequentially. Earlier preliminary results are not counted in the final 16 flows or 16 frames.

Final [cleanup](year-rounding-browser/cleanup.json) verifies original calendar configuration values restored, the tested synthetic board deleted, both final areas restricted and all 3 final actors inactive. It additionally reconciles every synthetic actor/area from preliminary attempts as inactive/restricted. Booking/audit history remains only in this isolated database. No production write, merge, deployment or cutover occurred. Desktop/mobile screenshots do not replace the separate 218-check backend acceptance or the lead's TypeScript/build/model checks; the full matrix gate remains open.
