# Employee and report custom-choice UI acceptance

**Eleven workflow groups, an additional settled read-only check and all twenty-four repeated frames are qualified.** Every repeated frame was individually inspected; all browser contexts are closed. This focused packet is not a whole parity-row closure.

The tested employee/report product is lead candidate `e2ece66`, locally `262fdc112f2f8aedc2743daf2e91d0595e9e359e`, with frontend tree `65c157f8fe92392ceac9d2d840ef1abb36b46f03` and backend tree `3990667e01bc11be8fa256e6e3cdfbdad46a8f44`. Later documentation-only commits do not change those trees. The isolated API3215/Vite5215 and guarded MariaDB `company_intranet_custom_choice_ui_review` on127.0.0.1:3317 are separate from the user's preview. [Server identity](server-identity.json) records source/served-transform hashes and the owned watch configuration; no product file changes during the final checks.

## Qualified workflows

The final candidate's full pass contains nine successful workflow groups and two retained harness misses. The corrected focused pass qualifies those two remaining workflows and one stable read-only screenshot group, with exit0 and no page/console errors. This is an accumulated qualification, **not a claim that the original full pass exited0**. [Full result](candidate-full-results.json), [focused result](qualified-affected-results.json) and their raw logs preserve that distinction.

| Workflow | Actual observed result |
| --- | --- |
| Employee form | Native select displays configured default, supports keyboard ArrowDown/ArrowUp and required-empty validation, and associates help text. Required-empty prevents submission. Unlisted datalist text and multiline context save through the actual API. Stored `accent` reopens with label `CAFÉ`; labels never replace raw storage. |
| Room defaults/drafts | First visit to another room shows its own default. Switching back restores the intentional custom-field draft for that room; fields do not silently carry across rooms. |
| Copy isolation | A prior unrelated new-booking draft cannot reappear after copying another booking and switching rooms. Copied raw value returns after the room round trip; copy title remains explicit. This verifies UI draft isolation, not a claim that arbitrary retired values may create a new booking. |
| Read-only fields | A detail viewer without edit access sees permitted mapped content as a definition list; hidden fields and Save are absent. A separate settled screenshot verifies current `Coffee` after the historical-save workflow. |
| Busy-only fields | Availability-only employee receives Busy and reserved times with no raw/mapped custom field or private note and no Save. |
| Report suggestions | Current configured display labels are suggestions, raw keys and empty placeholder are excluded, and free substring `off` matches Coffee. Fresh report details show Coffee; the corresponding actual ICS download retains `X-MRBS-CATERING:zzq`. |
| Current group authority | Removing the detail group with the same token first clears stale fields, then the persisted-session mismatch closes the stale dialog and clears its report. A freshly opened report under current membership provides Busy-only rows with no private detail action. Membership is restored only for the owned fixture's subsequent checks. |
| Rename | Administrator policy change updates employee selected-option label and fresh report detail immediately, retaining raw `zzq`. |
| Historical value | Retiring `zzq` renders a clearly identified historical option and explanatory help. An unrelated real employee editor save retains raw `zzq`; current definitions are restored afterwards. |
| Tablet | 768×1024 dialog/control geometry stays within the viewport with visible keyboard focus and readable choices. |
| Saved dark phone | 390×844 uses the owner's persisted dark palette; fields stack with visible focus and internal scrolling. This is viewport/pointer simulation, not a physical touch-device qualification. |

## Checks and visual scope

All75 model tests and the generated report-core consistency check pass. TypeScript exits0 in its own command; the separate Vite production build exits0 in28.75s. Existing Browserslist/chunk-size advisories remain in the build log. The lead's257 booking/2auth results at the byte-identical backend tree are reused, while [independent current-auth API acceptance](../custom-choice-acceptance/README.md) separately qualifies raw/label/privacy/import/report-generator contracts. No broad backend rerun is claimed here.

The repeated visual plan is employee and report details at desktop1440×1000, tablet768×1024 and saved-dark phone390×844, with two Playwright and two Puppeteer frames per scene. Both frameworks drive installed Microsoft Edge159.0.4402.72; this is not Firefox/Safari or cross-engine coverage. Focus, current labels, nonblank content and bounded dialog width/height are asserted. Employee phone captures intentionally scroll inside the dialog to show custom fields and focus; the header/close and remaining actions remain reachable by scrolling/keyboard.

All twenty-four repeated frames are qualified and individually visually inspected. Stable screenshots are curated independently of browser profiles/HAR. [Final scene results](loop-results.json), [accumulated workflow qualification](qualified-workflows.json) and [the final eight-frame log](loops-final-qualified.log) preserve the actual results. Report phone captures start at the dialog header; custom labels remain below the internal fold and are separately asserted in the live DOM. Employee phone captures scroll to the custom controls. Report repeated frames open the first matching retained cancelled history row, exercising current label resolution without removing history. The temporary helper is a local copy of the screenshot-loop-testing skill helper, adapted for installed Edge and viewport captures; the global helper remains unchanged. [Runtime versions](runtime.json) and the committed review scripts provide reproduction details.

## Preserved findings and harness corrections

The actual first pass at `dc89cfa2c78c0ec568ddda74d377e5aba8b3f6c3` found two real issues: read-only custom fields were inside an editable-only fragment, and changing rooms did not apply destination defaults. Lead follow-ups `a849953`, `c3fdaaf` and `e2ece66` fix those cases and isolate copied drafts. The final candidate qualifies all three behaviours. [Original results](preliminary-dc89-results.json) retain the failures rather than rewriting history.

Other retained misses are test harness issues: accessible date names are lowercase `start`/`end`; the room-create response is `{id}` and does not provide `room.name`; a textarea's existing content contributes to its accessible name; and the persisted-group identity fence closes the report dialog rather than leaving a second error message inside it. Those assertions were corrected against actual observed UI/response contracts. No product expectations were weakened to hide private content or failed writes.

The first loop setup encountered a closed setup HTTP socket between synchronous browser children; fixture preference requests now use fresh `Connection:close`, and already qualified scenes are retained. The responsive calendar has hidden desktop and visible agenda buttons on phones; setup now chooses a visible current booking rather than waiting for the first hidden desktop node. Those errors and their logs remain. Only the affected scenes are retried.

The ordinary full-application1000-request limiter was reached during the initial actual/loop work. Preserved [first429](rate-limit-first.json) and [loop429](rate-limit-loops.json) record unchanged limit/reset headers. No cap, clock, middleware or service reset was used. Browser contexts close after each attempt; repeats resume only after the normal window. The final eight report tablet/phone frames ran after the ordinary 09:56:01 UTC reset and passed. Rate-limited attempts do not count as successful frames.

The owned fixture is retired: all four synthetic actors are inactive, group memberships are removed, both rooms and their area are restricted, and all four historical booking rows remain. The cleanup command verifies its persisted readback; [cleanup evidence](cleanup.json) records this. Owned services are preserved; production and the user preview are untouched.

## Reproduce and limits

Use an isolated checkout with the exact frozen product trees, existing dependencies, Node22.12.0, Edge at the recorded path and a fresh owned local database with the guarded name. Provide a private `tmp/custom-choice-ui.env` containing local DB credentials, fresh JWT secret, PORT3215, FRONTEND_URL `http://127.0.0.1:5215` and nonproduction NODE_ENV; never commit this file. Migrate the native and booking schemas with the repository's existing commands. Copy [the exact owned Vite configuration](vite-owned.config.mjs) to `tmp/vite-custom-choice.config.mjs`; it ignores only the absolute owned worktree/tmp artifact directory and uses an owned Vite cache, preserving source watching beneath the parent tmp worktree path.

Run the backend with that env file and Vite with the owned configuration/Node `--no-experimental-require-module` flag. The fixture script refuses to overwrite an existing private fixture. It creates only synthetic `.invalid` actors, real logins, two restricted rooms and owned data. Then:

```powershell
node --env-file=tmp/custom-choice-ui.env scripts/review/custom-choice-ui-fixture.cjs
$env:CANDIDATE_COMMIT = (git rev-parse HEAD).Trim()
node --env-file=tmp/custom-choice-ui.env scripts/review/custom-choice-ui-browser.mjs
node scripts/review/custom-choice-ui-loops.mjs
node --env-file=tmp/custom-choice-ui.env scripts/review/custom-choice-ui-fixture.cjs cleanup
```

For a focused post-harness rerun, set `CHOICE_UI_ONLY=affected`; the runner explicitly filters to the authority/history/stable read-only checks. The visual runner preserves completed scene entries in `tmp/custom-choice-loop-results.json` and resumes only missing scenes. Do not replace an existing scene's successful evidence with a rate-limited attempt. Review scripts, profiles, HAR, source captures and private fixture credentials remain under the checkout's tmp directory; only the curated screenshots/logs/results are committed.

The [byte manifest](manifest.json) fingerprints every curated artifact and final review runner. Use command-local `git -c core.longpaths=true show HEAD:<path>` when verifying canonical Git blobs, particularly the separately linked API packet with generated format filenames. No shared Git configuration change is required. The current scripts are the corrected qualified runners; historical failure logs remain the observations from their earlier runner revisions.

Scope is focused custom-entry obligations in BOOK-06, ADMIN-09/11, REPORT-01/02/03 and IMPORT-01/03. The separate worker owns structured admin-editor acceptance. No new matrix status, production configuration/export reconciliation, actual SMTP delivery, global/history search, full custom user-field/title/description workflows, physical tablet or complete parity sign-off is claimed.
