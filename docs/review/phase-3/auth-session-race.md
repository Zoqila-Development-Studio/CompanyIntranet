# Independent sign-in sessions

Parallel local browser captures exposed a pre-existing sign-in failure. Two valid logins for the same user within one second produced identical signed tokens, while `sessions.token` has a unique constraint. A deterministic Express/MariaDB regression freezes the token clock and submits both requests together: the original route returns one HTTP 200 and one HTTP 500.

Each login now includes a random JWT identifier. Stable user ID, roles, expiry and response shape remain unchanged. Both simultaneous logins succeed, pass the current-user middleware and retain separate session rows. Signing out one browser removes its session row and leaves the other browser's token and session intact. This check does not claim full logout/revocation parity for previously issued tokens.

`auth-session-before.txt` records the failing HTTP statuses without tokens. `auth-session-after.txt` records the passing concurrency test plus all seven existing owner-only Whiteboards groups on the isolated local database. Error logging is captured inside the regression so SQL or token data cannot enter the test report. `npm run test:auth` runs the new regression. No database migration or new dependency is needed.

Frontend sources remain equivalent to the separately checked/built Whiteboards candidate `0cbeb726e9c6db37aa0484b2a973dedada5955f3`. The deployment source archive must be regenerated to include this backend correction. Production deployment is still waiting for working SSH authentication; no production write ran.
