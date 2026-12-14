# Phase 3 personal whiteboards

Branch: feat/phase-3-profile-whiteboards, based on the Phase 1 interface. Independent of Phase 2: no booking routes, schema or packages are required. Nothing was merged into Com-6 or deployed.

## Behaviour

Whiteboard in Resources and My Whiteboards in the profile and user menu open `/whiteboards`. The personal library lists boards by latest server edit and supports create, open, revision-checked rename, independent duplication and confirmed deletion. The editor at `/whiteboards/:id` provides a full-height Excalidraw 0.18.0 canvas, editable title, library back action, visible save state, explicit Save and Ctrl/Cmd+S. Drawing, shapes, arrows, text, validated images, pan, zoom and undo/redo use the embedded editor.

The editor is loaded lazily. Its fonts are copied from the pinned package into intranet assets on install/dev/build; no hosted drawing service or external file storage is used. Default export/cloud-sharing controls are replaced with native editable `.excalidraw` and PNG actions. PNG export omits embedded editable scene metadata and is capped at 4096 pixels on the longest side. Team sharing and live co-editing are absent by design.

Each MariaDB board owns its scene, editor settings and embedded file data. The authenticated stable user ID scopes every list/read/update/rename/duplicate/delete/image request. Administrator status grants no exception. Images have an authenticated board-scoped endpoint and are never written to the public uploads directory. The additive migration adapts the owner column to the existing user ID charset/collation.

Autosave waits 900 ms after a meaningful change. Saves are serialized, use an atomic revision comparison, and only report Saved after server acknowledgement. Edits made during a slow write are queued and persisted next. Failure retains the canvas and offers retry; reconnect retries automatically. A revision conflict stops automatic writes and offers Save as separate board, export, or an explicitly confirmed reload. A per-user/per-board browser session draft supports recovery after a failed save and reload when browser storage is available; it supplements server persistence and may be limited by browser quota. All normal navigation offers confirmation when work is unsaved.

Imports and direct API writes are validated for structure, dimensions, text, geometry, bounds, unsafe keys, embedded file references and storage limits. Supported images: PNG, JPEG, GIF and WebP, up to 4 MB each, 8192 pixels per side and 32 megapixels. A scene is limited to 8 MB, 10,000 elements and 100 images. SVG and remote image file URLs are rejected. These limits are also checked server-side.

## Verification evidence — 2026-12-11

The review used the isolated local database on port 3317, Express on 3186 and Vite on 5186. Synthetic boards and seed accounts were used; no production data was imported.

- `api-tests.txt`: seven real Express/MariaDB test groups pass. Coverage includes all owner operations, second-user and administrator denial, direct image requests, concurrent saves, stale rename/delete revisions, duplication/image independence, import/image validation, unsafe JSON/size/depth limits and deactivated accounts.
- `browser-results.json`: 16 checks pass in Chromium and a fresh Microsoft Edge browser. The board contains real pointer-drawn shapes, arrows, text, freehand and a PNG image. It was saved, signed out, and reopened with its scene and image in Edge. Library rename/duplicate/delete, editable file round trip, PNG export, undo/redo, pan/zoom, revision conflicts/save-copy, synthetic 503 retry, edits during delayed saves and offline recovery all passed. No uncaught page errors or external editor asset/storage requests were observed in the passing run.
- Tablet: 1024x1366 touch emulation generated and saved a real touch stroke without horizontal page overflow. Desktop and tablet library/editor screenshots are included. No physical tablet, pressure-sensitive stylus or Safari device was available.
- `recovery-results.json`: failed save, reload, browser-draft restoration and confirmed save passed separately.
- `screenshot-loops.json`: two Playwright and two Puppeteer editor captures passed without blank canvases or severe console/page errors. All temporary browser profiles/logs remain under tmp.
- A reopening regression was found and fixed: JSON image-key ordering must not cause an unchanged board to gain a revision. The normalized snapshot comparison was verified with no revision or scene changes after reopening.
- TypeScript and Vite are checked as separate commands; results are recorded in `checks.json`. Vite retains bundle-size advisories, including editor/vendor chunks. Excalidraw is isolated behind the editor's lazy route.

Firefox automation timed out during sign-in/navigation; its cause was not established, so Firefox compatibility is not claimed. A development rate limit was reached during repeated test runs; the isolated test server was reset before the passing screenshot loops. Production authentication, database migration execution and production hosting were not exercised.

## Local setup and review

1. Install root and backend dependencies. `npm install` runs the font sync; when using `--ignore-scripts`, run `node scripts/sync-excalidraw-assets.mjs` explicitly.
2. Apply the existing base schema to an isolated database, then run `node --env-file=review.env backend/src/whiteboards/migrate.js`. The migration only adds the whiteboards table.
3. Run `node --env-file=review.env --test backend/test/whiteboards.test.js`. The test refuses a non-local database or a name without test/review.
4. Start Express and Vite with the appropriate local VITE_API_URL. Run `node scripts/review/whiteboards.mjs` from the repository root. It defaults to seed user credentials and localhost ports 3186/5186; REVIEW_URL, REVIEW_API, REVIEW_USER_EMAIL, REVIEW_USER_PASSWORD and REVIEW_OUTPUT can override them. Artifacts must stay under tmp. The script creates its own synthetic boards and confirms deletion of a copy it created.
5. Run `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/vite/bin/vite.js build` separately.

Review screenshots and evidence here before any merge or deployment. The independent feature branches will need their shared navigation/routes integrated when combined.

## Production release candidate — 2026-12-14

The user requested deploying the Phase 1 interface and Excalidraw version to `portal.darlingromery.com`. Candidate `0cbeb726e9c6db37aa0484b2a973dedada5955f3` contains no booking routes, packages or migrations. Its 32 changed deployable source files are staged locally with an exact checksum manifest; credentials, environments, review artifacts and generated builds are excluded from the source archive.

Separate TypeScript checking and a production Vite build pass (`release-tsc.txt`, `release-build.txt`). The pinned self-hosted editor fonts were regenerated. Seven MariaDB/Express owner, file, revision and validation test groups pass in the isolated review database (`release-api-tests.txt`). All 16 existing browser workflows were rerun against the local combined preview, including a fresh Edge reopen, drawing/image round trip, save failures, conflict copies and tablet touch. The Phase 3 editor/library/hook/API source files match the candidate; the integration preview additionally contains independent booking code.

**Deployment has not happened.** SSH rejected the supplied account credential before any remote command ran. No backup, upload, schema change, service restart or production write was attempted. Authentication clarification is pending; the next step is remote inspection and a file-specific backup before deploying. See `release-preflight.json`. Production sign-in and authenticated Whiteboard smoke checks remain unverified.

The subsequent [independent-session correction](auth-session-race.md) adds a unique token identifier per login after reproducing a same-second login collision. The new concurrency regression and all seven owner-only Whiteboard groups pass together (8/8). It changes no frontend source or database schema. The prepared deployment archive must include this correction; production SSH access remains unresolved.
