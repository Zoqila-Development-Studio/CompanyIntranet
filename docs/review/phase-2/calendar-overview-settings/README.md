# All-room overview day-navigation setting

Candidate `fd0ec1b97eb55c513398c3c2b1203bf388b39b29` adds `viewAllAlwaysGoToDayView`, a strict persisted boolean defaulting to **false**, to the existing calendar JSON configuration and frontend defaults/type. The Admin Panel calendar-display checkbox reads: “Always open Day from all-room week/month dates, even with one slot per day”. It reuses the existing save, error/retry, revision and administrator authorization workflows.

The source is pinned MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`: [systemdefaults.inc.php679](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/systemdefaults.inc.php#L679) defaults `view_all_always_go_to_day_view` false. [CalendarMultidayMultiroom.php177](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/Calendar/CalendarMultidayMultiroom.php#L177) directs all-room week/month date cells to Day when enabled, including a single daily slot; otherwise multiple daily slots still navigate to Day. Single-room and other navigation policy are outside this setting batch.

No schema migration is needed: existing settings payloads omit the new key and resolve to false. Both true and false survive the existing administrator PUT, SQL payload, audit payload, administrator GET and employee-safe settings GET. Nonboolean strings, numbers, null, arrays and objects receive400 without changing configuration revision or audit count. The existing suite also exercises administrator-only configuration and competing revision200/409 behavior.

[Ten calendar-settings HTTP tests](calendar-settings-tests.txt) passed against a fresh owned `company_intranet_calendar_overview_settings_review` on loopback3317, using the existing Express booking-router harness, signed test JWTs and persisted users. This is not password-login or full-application middleware/browser acceptance. Native and booking migrations passed before tests. Cleanup restores the original calendar payload, removes the test actor's settings-audit rows and retires all three synthetic actors; [readback](checks.json) confirms persisted default compatibility and no active actors.

All [75 existing model tests](models.txt) passed. [TypeScript](typescript.txt) exited0 separately. No Vite build, browser or screenshot capture was started in this batch, as coordinated with the integrator. The separate overview implementation consumes this setting and owns actual click/navigation acceptance. No booking transaction, permission logic, calendar renderer, Boardrooms page or parity status changes are included.

From an isolated checkout with existing dependencies and a private env file containing a fresh owned loopback review DB plus test JWT secret, reproduce using Node22.12.0:

```powershell
node --env-file=tmp/settings.env backend/src/database/migrate.js
node --env-file=tmp/settings.env backend/src/booking/migrate.js
node --env-file=tmp/settings.env --test --test-concurrency=1 backend/test/calendar-settings.test.js
npm run test:booking-models
node node_modules/typescript/bin/tsc --noEmit
```

Run TypeScript independently of the package build script. The owned worktree uses dependency junctions only for reads, and long existing evidence filenames required command-local `git -c core.longpaths=true worktree add`; shared Git configuration was unchanged. [The byte manifest](manifest.json) preserves captured logs, including Windows terminal encoding. Production settings and the user preview were untouched; this focused setting does not close a parity row.
