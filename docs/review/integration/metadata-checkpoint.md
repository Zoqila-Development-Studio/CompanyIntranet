# Combined metadata and calendar-freshness checkpoint

2026-12-12. Local review branch `review/three-phase-integration`, tested source
commit `5c049dddadcf6dbfa568cddd8dad2749d124f18d`, combines Phase 2
`3b135fe892e4f176ba8f0601cc3f86bd78bb70d3`, Phase 3
`6d660957e53e978cd82ef563bc6932b70e946f46` and shared Phase 1
`caffcc7bc7c2b42b9b86ed714b6a8092b00bc867`. The merge retained the updated
booking test command and both Whiteboard scripts. This temporary fixture is
local only; no feature PR merge or deployment occurred.

The additive booking migration ran against both isolated integration databases
before the updated API started. Automated tests use
company_intranet_integration_test; browser fixtures use the separate
company_intranet_integration_review on MariaDB 12.2, loopback port 3317.
`metadata-tests.txt` records **115 passes on Node 22.12**, comprising 108 booking
checks and seven Whiteboard API groups. TypeScript and Vite production build
pass separately; existing bundle-size/Browserslist advisories remain.

Current combined browser checks pass: **15 navigation/permission**, **13 shared
workspace**, **16 Whiteboard** and **6 delayed/failing calendar requests**.
Reports are metadata-navigation-results.json, metadata-workspace-results.json,
metadata-whiteboards-browser-results.json and metadata-freshness-browser-results.json.
They cover the redesigned sign-in/dashboard, permitted resources/search/news,
notification read state, profile/admin routes, both feature links, current group
removal, private Busy entries, owner-only boards, autosave/retry/conflicts,
text/shapes/image persistence, editable import/export, PNG, sign-out and fresh
Microsoft Edge reopen, and synthetic tablet freehand input. Late calendar
responses cannot overwrite a newer selection; failed availability is explicit.

Screenshots use synthetic local fixtures. metadata-whiteboards-library-desktop.png
and library-tablet.png were recaptured after waiting for confirmed loaded board
cards: the first harness capture caught the loading state. An initial Whiteboard
launch also found its configured temp directory absent; creating that repository
tmp directory and rerunning passed all 16 scenarios. No app failure is inferred
from either harness issue. Editor, library, desktop/mobile booking and dashboard
captures were inspected.

Physical tablet/stylus, Safari and actual SMTP delivery remain unavailable.
This repeat establishes coexistence for the current changes, not full MRBS
parity. The matrix still has unresolved independent and external rows; PR #15
remains draft. Repeat against the final Phase 2 source before sign-off.
