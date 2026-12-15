# Phase 3 acceptance — 15 December 2026

Phase 3 passes the local acceptance gate on `e5554a603ed0d424c96e997bac432773fd35ce93`. The final evidence commit adds this record without changing the tested application. The clean standalone worktree uses the repaired lockfiles; the original checkout's stale dependencies are not the basis of this sign-off.

| Check | Result | Evidence |
| --- | --- | --- |
| Clean frontend/backend install | Both pass; frontend `npm ci` initially failed and was repaired | [Frontend](standalone-install.txt), [backend](standalone-backend-install.txt) |
| Whiteboard/authentication API | 8 pass, 0 fail/skip, real Express/MariaDB | [API log](standalone-api.txt) |
| Standalone browser acceptance | 17 pass; Chromium and fresh Microsoft Edge | [Assertions and server evidence](standalone-browser.json) |
| Standalone TypeScript | Pass, separate `tsc --noEmit` command | [TypeScript](standalone-typescript.txt) |
| Standalone production build | Pass, separate `vite build` command | [Build](standalone-build.txt) |
| Combined backend | 167 pass, 0 fail/skip | [Backend log](integration-api.txt) |
| Combined calendar models | 24 pass, 0 fail/skip | [Models](integration-models.txt) |
| Combined production-browser acceptance | 64 pass: 17 Whiteboards, 15 navigation/permissions, 14 workspace, 18 calendar | [Whiteboards](integration-whiteboards.json), [navigation](integration-navigation.json), [workspace](integration-workspace.json), [calendar](integration-calendar.json) |
| Combined HTTP compatibility | 5 pass with SubtleCrypto disabled | [Image checks](integration-http-images.json) |
| Combined TypeScript and production build | Both pass as separate commands | [TypeScript](integration-typescript.txt), [build](integration-build.txt) |
| Repeated visual verification | Two Playwright and two Puppeteer frames pass, inspected | [Visual results](visual-results.json) |

The browser creates real text, rectangle/ellipse shapes, an arrow, freehand and an embedded PNG through the UI. After signing out of Chromium, the same account signs into a fresh Edge browser. The complete server scene and revision remain unchanged; the authenticated image download matches the original SHA-256 and the reopened embedded image decodes. [Edge capture](standalone-edge.png).

A second signed-in account cannot list or open the board, receives 404 for the board and its actual image-file URL, and sees no editor canvas. Independent API tests also deny administrators, mutation, duplication and deletion. [Denied-account capture](standalone-account-denied.png).

Autosave is forced to fail with a synthetic 503 without clicking Save. The server retains its prior title, the editor reports failure, and explicit retry persists the retained work. Delayed writes serialize the latest edit, and reconnect recovers an offline failure. Two tabs add different shapes and titles: the original retains Tab A's rectangle and title; the conflict recovery creates a separate board with Tab B's ellipse and title. [Failure](standalone-autosave-failed.png), [conflict](standalone-conflict.png).

The editable `.excalidraw` export/import checks compare every persistent element property and embedded image bytes, including an import into a new independent board. Excalidraw's empty-binding normalization and transient freehand pointer are excluded from the semantic import comparison. PNG export also passes.

## Reproduced failures and fixes

1. A clean frontend install failed because the CSS parser override and lockfile disagreed (`postcss-selector-parser` 7.1.7 versus resolved 7.2.1). Commit `a4f57cb` regenerates only that resolution and removes the obsolete nested parser/dependency. Both clean installs now succeed. Original dependency declarations are retained. [Original install failure](install-before.txt).
2. The stronger two-tab drawing test exposed a phantom revision on reopen. A focused browser reproduction changed revision 2 to 3 solely because Excalidraw restored `boundElements: null` as `[]`. Commit `e5554a6` canonicalizes empty bindings before persistence; the focused reproduction and complete cross-browser workflow now pass without a write. [Before](reopen-before.json), [after](reopen-after.json).
3. Acceptance tooling was corrected for semantic Excalidraw restore behavior, built CSS rules rather than development-only style tags or assumed chunk names, and the available Chromium executable for Puppeteer. A temporary development watcher hit an EBUSY lock while generated fonts were copied; its local config now polls and ignores generated fonts. Production-preview acceptance is independent of that watcher.

## Integration boundary and remaining blockers

The separate temporary worktree is `tmp/phase3-acceptance/integration`, branch `review/phase3-acceptance-20261215`. It combines Phase 1 `99bed94`, the available committed booking build `b7074f2`, and corrected Phase 3. Full identities, source hashes, test provenance and artifact hashes are in [identities.json](identities.json). Browser tests use the actual production build with same-origin `/api`; backend tests and browser fixtures have separate dedicated local databases. No production data was imported.

The shared-session checks cover current room grants/removal, private Busy entries, owner-only whiteboards, profile/admin navigation, Quick Access/resources/search, news, notifications, desktop/mobile layouts and a horizontal period calendar after Excalidraw CSS loads. [Calendar after editor](integration-calendar-after-editor.png), [mobile dashboard](integration-dashboard-mobile.png).

Booking advanced beyond `b7074f2` during this pass; the head observed when recording evidence is `7892c86`. Those later resolution changes are outside this pinned integration acceptance and require a fresh checkpoint when that batch is ready. The booking worktree was not edited, cleaned, committed or deployed by this pass. This checkpoint does not close the MRBS parity matrix or its existing source-drift/owner-mapping/runtime/SMTP gates.

The eight standalone and 167 combined backend groups and 24 calendar models were run earlier in this pass against source trees unchanged by the frontend correction; identities.json explicitly verifies that provenance. The final corrected builds reran all 17 standalone and 64 combined browser checks plus the five HTTP checks. Two Puppeteer console messages concern Chromium's disabled unload handlers; no uncaught page exception occurred. [Temporary watcher recovery](watcher-recovery.json).

Existing deployment evidence was checked first: [the 14 December release](../production-deployment.md) records Phase 1 plus Whiteboards deployed from `93ef180` with the image-size runtime pin in `a0e43c5`; health/static/anonymous checks passed. Authenticated production workflows were not verified then and were not exercised here. The acceptance fixes above have not been deployed. Physical tablets/styli, Safari and Firefox remain unqualified. Large-bundle advisories remain. No feature PR was merged, no production schema/import/cutover ran, and no external messages were sent.

Feature PRs remain separate and draft: [Whiteboards #16](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/16), [booking #15](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/15), [Phase 1 #17](https://github.com/Zoqila-Development-Studio/CompanyIntranet/pull/17). Phase 3 is ready for code review; newer booking work needs its own final integration qualification.
