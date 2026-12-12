# Combined saved-palette checkpoint

2026-12-12. Tested frontend source `ae7a482a3692738166af6ecca3a41f68126d7f64`
combines Phase 2 `f03833c`, Phase 3 `0cbeb72` and shared Phase 1 `99bed94` on
the temporary local review branch. TypeScript and production build pass
separately; existing bundle/Browserslist advisories remain.

All **50 flow checks** were repeated: 15 navigation/permission, 13 workspace,
16 Whiteboard and six delayed/failing calendar requests. The Whiteboard and
calendar sets ran with the saved Dark Professional override, then original
seed-user preferences were restored. Reports have the saved-theme prefix.
Additional account-switch observations confirm exact configured company
colours return after signing out of a personal override. The original library
title contrast is now 11.87:1 instead of 1.23:1; the settled Rename label has
the same readable foreground. The probe waits for colour transitions before
captures. Desktop/tablet library and editor screenshots were inspected.

The native backend source/tests have **no diff** from tested commit
`d3ba28ed30426ed6806dc03d9eb59b384fab6219`. Its 119-pass Node 22.12 run in
inactive-tests.txt therefore remains the backend checkpoint; it was not
needlessly rerun for this frontend-only batch. No production deployment or
feature PR merge occurred. The December 8 MRBS snapshot rehearsal is separate
data-only dry-run evidence in docs/boardroom; no archive records were applied.

This establishes current coexistence and the saved-theme corrections, not full
MRBS parity. The matrix has 57 unique capabilities, 10 verified and 47 unresolved.
Physical devices/Safari and actual SMTP delivery remain unverified. Repeat
relevant checks against final source, and keep PR #15 draft until the gate passes.
