# Structured custom booking field administration

Scope: `BookingEntryFieldPolicy.tsx` and narrow `BookingAdmin.tsx` wiring, based on custom-field core `b9ea504`. This packet qualifies the native admin controls; it does not independently close the broader custom-field/MRBS parity row. The lead combines backend, employee-form, reports/import and upstream evidence separately.

The editor provides text, multiline, choice-list and suggested-text fields; editable current labels, required/hidden flags, optional defaults and help; ordered choices and fields; retirement; area definitions and room inheritance. Stable existing field keys and stored choice values are read-only. New identifiers use random values so retiring a definition does not cause an automatically generated identifier to be reused. Labels may change without rewriting historical values. Visible warnings explain retirement and history retention. An explicit empty room list disables inherited definitions; using area definitions removes only the room override.

Structured controls stage only `customFields` through the existing policyChanges mechanism. The advanced JSON draft remains the authority for customFields when its value changes, while unrelated advanced changes preserve staged custom-field edits. Invalid JSON disables the structured controls and leaves all drafts intact. A remembered last valid signature distinguishes an unrelated syntax repair from a changed customFields value. Unsupported metadata is displayed as an actionable warning and cannot be silently normalised away. Unrelated policy controls and the existing permission/save routes are unchanged.

## Qualified execution

- Final product commit: `5dae5ee9be122a72c7aba5b26838ed2512076d38`.
- Actual existing React/Express/MariaDB application, loopback API 3216/frontend 5216 and dedicated database `company_intranet_entry_fields_ui_review` on 127.0.0.1:3317. Synthetic admin, area and room only. All email/production environments untouched.
- Existing real routes, authentication, middleware and unchanged 1000 requests/15-minute rate limiter. The guarded launcher replaces only the final startup call to avoid the application entry point's port-killing routine.
- Node 22.12.0, Edge 159.0.4402.72; Playwright and Puppeteer. The screenshot-loop-testing skill was used. Browser profiles, HAR, raw failures and private fixtures remain under the owned worktree tmp directory; no credentials or session storage are published here.
- TypeScript `--noEmit` and Vite production build were executed separately, both exit 0. The package's `tsc ; vite build` script was not used. Existing empty Tempo routes/chunk-size warnings remain.

## Acceptance evidence

`main-results.json` lists 17 actual admin interaction groups: persisted definitions; advanced-draft hydration and last-edit precedence; unrelated policy preservation; malformed JSON protection; unchanged syntax repair; stable identifiers; all input types, flags/help/defaults; choice ordering and retirement; persisted save/reload; field retirement; inherited room override and return to area definitions; unsupported metadata; responsive layout checks. Save assertions wait for actual PUT responses and inspect subsequent server GETs.

`extension-results.json` lists 6 additional groups and qualifies server rejection of duplicate keys with drafts retained; 20-field/200-choice limits; and actual editing, Space/Tab keyboard navigation, server-confirmed saving and reopening on desktop 1440x1050, tablet 1024x1366 and phone 390x844. One intentional duplicate-key HTTP 400 is recorded separately; no unexpected HTTP/page errors occurred.

The repeated screenshots include two iterations in each engine at each final viewport. Five viewport/engine pairs are pixel-identical between iterations. Tablet Playwright differs in 12 of 1,398,784 pixels with maximum channel delta 4/255; both full frames and the difference image were inspected with no visible layout change. All 12 final frames are nonblank and their console/page/HTTP checks are clean. Every final interaction and loop ran at the same frozen product commit. The initial strict pixel-identity analysis assertion and an initial platform-default HAR decoding attempt were corrected in offline analysis only; no browser failure or product change was hidden. Representative desktop/tablet/phone interaction frames and complete accepted loop frames are included.

This is browser-emulated tablet/phone verification, not a claim of testing physical touch hardware or a complete screen-reader audit. Historical value retention is an existing server contract qualified in the lead's backend/employee/report packets; these controls retire definitions rather than deleting bookings or raw values.

## Corrections and natural rate reset

Initial actual-browser passes caught select/textarea labels incorporating their content; explicit accessible names corrected those and the complete flow passed. The initial terminal logs are retained as UTF-8/newline-normalised text exports; original bytes remain in owned tmp. The initial main harness used a hard-coded commit header; it was corrected to read HEAD and the complete final main flow was rerun from a restored synthetic fixture. Its first result remains in owned tmp and is not used for final provenance.

The first phone screenshot loop completed its Playwright frames, then reached the existing API cap during Puppeteer initialization. The failure, console and HTTP 429 evidence are preserved. No cap was changed and no service was restarted. After the ordinary 09:41:51 UTC reset, the entire 17-group main flow, 6-group extension and all 12 desktop/tablet/phone frames were rerun at the final candidate. Do not count the earlier partial phone pass as accepted evidence.

One PowerShell redirected build command reported a shell NativeCommandError for the existing Tempo stderr warning despite producing a complete build. Independent subprocess result files record actual TypeScript and Vite exit codes unambiguously.

## Reproduction and cleanup

Install repository frontend/backend dependencies and use a dedicated, disposable local database. Copy the reproduce files into the worktree tmp directory. Create private `tmp/entry-fields-private-env.json` with `DB_HOST=127.0.0.1`, `DB_PORT=3317`, `DB_NAME=company_intranet_entry_fields_ui_review`, `PORT=3216`, `FRONTEND_URL=http://127.0.0.1:5216`, local DB credentials and a fresh local JWT secret. Set `.env.local` VITE_API_URL to `http://127.0.0.1:3216/api`. Run `node tmp/entry-fields-migrate.cjs` and `node tmp/entry-fields-booking-migrate.cjs` with that guarded environment, launch `node tmp/serve-entry-fields.cjs` and Vite with the supplied isolated config. Never use an existing live service/DB or change rate limits.

Use a fresh owned database for a new fixture run; retained inactive review areas intentionally are not deleted. Run `node tmp/entry-fields-fixture.cjs`, then `node tmp/entry-fields-browser.mjs` and `node tmp/entry-fields-extension.mjs`. The fixture file includes private synthetic credentials and must remain in tmp. For loops, run the supplied runner with the frontend admin URL, `--loops 2`, each viewport and `--setup tmp/entry-fields-loop-setup.mjs`. Allow the ordinary rate window to reset between sufficiently large batches; the full application performs many background reads and OPTIONS requests. Independently inspect console/HTTP logs in addition to the runner's nonblank checks.

Final owned-fixture cleanup retires the synthetic admin credentials, room and area while retaining their records. No shared configuration or data was changed. Exact cleanup/readback is recorded in `cleanup.json`. Canonical committed artifact SHA256 hashes are in SHA256SUMS.json; the manifest excludes itself.
