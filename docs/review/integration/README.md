# Three-phase integration checkpoint

2026-12-11. Temporary local branch **review/three-phase-integration**, commit
`80f0fb63cf873ff7a287fa3ebabf96fb8181b176`. It combines Phase 2
`b6c688d67963cc66dfb93d5f70cf885c23d3e7f6`, Phase 3
`6d660957e53e978cd82ef563bc6932b70e946f46` and their shared Phase 1 base
`caffcc7bc7c2b42b9b86ed714b6a8092b00bc867`, plus the booking-navigation fix
described below. This branch is a local review fixture, not a production or
feature-PR merge. The feature branches remain independent and their PRs draft.

## Environment and checks

- Native Express API 3189 and React/Vite 5189, Node 22.12, isolated local
  MariaDB 12.2 on 3317. Browser fixtures use company_intranet_integration_review;
  automated test writes use a separate company_intranet_integration_test.
  Existing databases, original local files and unrelated services are retained.
- TypeScript and the production build pass separately. Excalidraw fonts are
  self-hosted in the combined app. Existing large-bundle/Browserslist advisories
  remain; no runtime page errors were observed in the recorded browser runs.
- `backend-tests.txt`: **94 passes**, comprising all 87 current booking tests
  and seven whiteboard test groups using the combined source and minimum Node.
- `navigation-results.json`: **15 checks** for sign-in, independent Whiteboard
  access, restricted booking navigation/search, profile/library routes, admin
  restrictions, owner-only boards, current group grants/removal, private Busy
  entries, direct API denial and desktop/mobile booking layout. Removal uses
  the same JWT and a browser resume event; no re-login is needed for enforcement.
- `workspace-results.json`: **13 checks** after loading a saved Excalidraw
  scene and returning to the dashboard. Quick Access ordering/permissions,
  resource search/new-tab links, news search/expand/filter controls,
  notification read persistence, mobile navigation/search, Admin Panel booking
  management and owner-scoped admin Whiteboards still work. Resource targets
  are isolated localhost health URLs and fixtures are cleaned up afterwards.
- `theme-observation.json`: a persisted user theme overrides the admin theme;
  signing out and signing in as an administrator in the same browser restores
  the same header colour as a fresh administrator browser.
- `whiteboard-browser-results.json`: **16 checks** repeated against the combined
  application, including actual drawing/text/images, pan/zoom, undo/redo,
  Excalidraw and PNG export, import round trip, rename/duplicate/delete,
  concurrent conflict recovery, failed/slow/offline saves, fresh Edge reopen
  after sign-out and synthetic tablet touch. No external editor asset/storage
  requests or uncaught page errors were recorded. Physical tablet/stylus and
  Safari remain unavailable.

## Integration correction

The initial restricted-user check reproduced an inconsistency: the booking API
returned no rooms and the sidebar correctly omitted booking, but resource search
still advertised it. Phase 2 now uses the same server-derived access hook for
both navigation surfaces. It refreshes on focus/visibility, ignores overtaken
responses and prevents one account's cached result being shown for another.
The successful grant/removal checks exercise both positive and negative paths.
Whiteboard remains available independently of room grants. The native API is
still authoritative for every room operation.

Merge resolution retained both API namespaces, lazy routes, search/sidebar
entries and package dependencies. The shared shell uses Phase 3's leave guard
so Whiteboard unsaved-work protection remains intact on dashboard/profile/menu
navigation. No Phase 2 dependency was introduced into the Phase 3 feature branch.

The intensive local browser run reached the existing per-IP request window.
Only the isolated integration API was restarted; its limit was not raised and
no production service was changed. Remaining workspace checks then passed. A
known interrupted synthetic fixture was cleaned up by its exact local name.

## Scope and remaining gate

This is a verified checkpoint for these commits. Repeat integration against the
final Phase 2 state before sign-off. [The MRBS matrix](../../boardroom/PARITY.md)
still has independent unfinished functionality and three external blockers;
this report does not close those rows. SMTP delivery, current production MRBS
settings/export/owners, deployed runtime/proxy/device qualification and physical
tablet access remain unverified. No production import, external messages,
deployment, cutover or feature-PR merge occurred.
