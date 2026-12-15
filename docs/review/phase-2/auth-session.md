# Concurrent sign-in correction

The parallel calendar screenshot setup exposed a pre-existing authentication race. A deterministic test fixes the token clock and submits two valid logins for the same user: the original route produces one HTTP 500 and one HTTP 200 because identical tokens collide with the session table's unique constraint.

Each login now includes a random JWT identifier while preserving the authenticated stable user ID, role, expiry and response contract. Both logins succeed and pass the current-user middleware. Their database sessions remain independent; signing out one removes its row and preserves the other browser's token/session. `auth-session-tests.txt` records the passing isolated HTTP/MariaDB regression. The identical fix is independently included on the Whiteboards branch; Phase 2 does not depend on Whiteboards code or its database table.

This fixes the demonstrated login collision. It does not verify complete logout/revocation, reset email delivery, account administration or external authentication equivalence; AUTH-01 remains in progress. No database change, dependency upgrade or production deployment ran. The separate SSH blocker was later resolved for the user-authorized Phase 1/Whiteboards release; booking remains undeployed.
