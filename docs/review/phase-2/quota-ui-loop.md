# Quota-control screenshot loops

**Eight repeated screenshots pass** for company-theme desktop and saved Dark Professional phone layouts, using two iterations each in Playwright and Puppeteer. Both batch processes exit zero, all frames are nonblank and no error-level console messages or uncaught page exceptions are recorded. See the [manifest](quota-ui-loop/manifest.json), [company summary](quota-ui-loop/company-desktop-summary.json) and [dark summary](quota-ui-loop/dark-phone-summary.json).

## Exact source and environment

The quota frontend source is commit `5637d171d087311857f9206fa642c4809e712974`. The existing full Express service at `127.0.0.1:3202/api` was started by the lead at that commit and was intentionally left running without a restart. Vite at `127.0.0.1:5202` uses the quota checkout, whose on-disk HEAD during both batches was `c8e97f78af36cc5084cafb5b0137f3e40540dad2`. Tracked frontend/package files are identical between that checkout and the specified UI commit; each batch records and compares their SHA-256 fingerprints before and after execution in [loop records](quota-ui-loop/loops.json).

This mixed runtime/source state is explicit: these captures qualify the unchanged quota controls at the original UI/runtime commit. They do not browser-verify the later preserved-series service fix; the separate independent 15-case API acceptance does that. The runtime commit attribution follows the lead's existing foreground-service launch record; this application has no build-version endpoint.

Only the isolated `company_intranet_quota_ui_review` database on `127.0.0.1:3317` is used. One synthetic administrator is authenticated through the real login endpoint; one owned area and room are created through the booking API. Its area policy is day count two, clock duration 1.5 minutes (90 seconds), with External exempt from count only. Global policy is read but never changed. The private fixture, JWT, password, environment, profiles and HARs remain in ignored repository `tmp/` and are excluded here.

## Actual control checks and captures

Each loop opens the actual Admin Panel Boardroom Room setup page, focuses its owned area button and opens it with Enter, then opens Booking quotas through its focused summary. The day count displays two and the enabled clock-duration field displays 90 seconds. Arrow Up changes the focused field to 91 and Arrow Down restores 90 without saving. The setup verifies the final values and focus, scrolls the real field into view, waits for layout to settle and records dialog/field geometry. The persisted server policy remains exactly 90 seconds afterward.

| Layout | Playwright | Puppeteer |
| --- | --- | --- |
| Company desktop, 1440x1050 | [first](quota-ui-loop/company-desktop-playwright-loop-01.png), [repeat](quota-ui-loop/company-desktop-playwright-loop-02.png) | [first](quota-ui-loop/company-desktop-puppeteer-loop-01.png), [repeat](quota-ui-loop/company-desktop-puppeteer-loop-02.png) |
| Saved dark phone, 390x844 | [first](quota-ui-loop/dark-phone-playwright-loop-01.png), [repeat](quota-ui-loop/dark-phone-playwright-loop-02.png) | [first](quota-ui-loop/dark-phone-puppeteer-loop-01.png), [repeat](quota-ui-loop/dark-phone-puppeteer-loop-02.png) |

The focused 90-second field is visible within a bounded scrolling dialog on both layouts. The phone has no document overflow and uses the saved dark background `rgb(15, 23, 42)`; company uses `rgb(245, 244, 239)`. All eight [desktop](quota-ui-loop/company-desktop-quota-geometry.jsonl)/[phone](quota-ui-loop/dark-phone-quota-geometry.jsonl) measurements qualify. Representative desktop and phone frames were also manually inspected. These are Chromium-based browser frameworks, not Firefox/Safari or physical-tablet tests.

## Harness, ordinary limits and cleanup

The tracked setup is `scripts/review/quota-loop-setup.mjs` (SHA-256 `ca949b07987c867a895c05517fd76f2caaeb116bc35b6e20f69ffc7cf46eba36`), with guarded fixture creation/cleanup in `scripts/review/quota-loop-fixture.cjs` (SHA-256 `9eb7ee3f4b5a03e774fb769ddb54e8f6e90d0e79a71aa6b8550197ec13d3486f`). The [reproduction controller](quota-ui-loop/reproduce.py) runs a repository-local copy of the screenshot-loop skill helper. Its only functional change is viewport screenshots (`fullPage: false`) so the app's inner scrolling layout does not produce a large blank full-page artifact. The global skill file remains untouched. Playwright uses installed Chromium and Puppeteer uses the existing Edge executable via `PUPPETEER_EXECUTABLE_PATH`.

An initial harness attempt waited for a nonexistent `main` element before setup and exited one without capturing a frame. Its [log](quota-ui-loop/preliminary-main-selector.txt) and [run record](quota-ui-loop/preliminary-main-selector-result.json) are preserved. The final initial selector is body; setup still waits for the uniquely named owned area and its actual enabled quota controls. This required no product change and is excluded from the eight passing frames.

The existing ordinary limit remains 1000 requests per 15 minutes. Recorded remaining capacity before the company/dark batches was 632/388; no limit was changed, service restarted or alternate process launched. All browser contexts closed normally before the source-comparison agent was given the next browser slot.

[Cleanup](quota-ui-loop/cleanup.json) reads back unchanged global policy and the exact 90-second area quota, then deactivates/restricts the owned area and deactivates the synthetic administrator, verifying those states. No production request, deployment, merge or cutover occurred. This adds visual repetition for the controls; it does not repeat the lead's seven interaction groups, the independent quota API cases or the full MRBS parity gate.
