# Updated combined checkpoint

2026-12-11. Temporary local branch `review/three-phase-integration`, commit
`ca73417dbdbaff7044fc12736ea3287ee2f861d4`, combines Phase 2
`d126501af404b81f4664f379b482cb03d04e5cbe`, independent Phase 3
`6d660957e53e978cd82ef563bc6932b70e946f46`, and shared Phase 1
`caffcc7bc7c2b42b9b86ed714b6a8092b00bc867`. This is a local review fixture;
no feature PR was merged or deployed. The package-script conflict was resolved
by retaining the new lifecycle test and both Whiteboard scripts.

TypeScript and the production build pass separately. `booking-lifecycle-tests.txt`
records **109 passing tests on Node 22.12**: all 102 booking checks plus all seven
Whiteboard API groups, including owner/file isolation, revisions and persistence.
The API tests use `company_intranet_integration_test`; the browser API uses the
separate `company_intranet_integration_review` database on the same isolated
MariaDB instance, so test policy fixtures cannot alter browser fixtures.

`booking-lifecycle-navigation.json` records **15 passing browser checks** after
the series/lifecycle/locking changes. The Phase 1 sign-in/dashboard, resource
search, profile/library routes, shared-session board creation, restricted booking
navigation, direct grants and group removal, private Busy entries, editor/admin
restrictions and desktop/mobile layouts pass together. Screenshots:
lifecycle-employee-desktop.png, lifecycle-employee-mobile.png and
lifecycle-personal-library.png.

The prior checkpoint in README.md separately records the 13 workspace scenarios,
16 detailed Whiteboard browser scenarios, fresh Edge reopen and theme/account
switch observations. Those broader UI scenarios were not rerun in this batch;
Whiteboard source and the shared shell are unchanged. The full MRBS gate remains
open. Repeat the integration checks against the final Phase 2 implementation.
