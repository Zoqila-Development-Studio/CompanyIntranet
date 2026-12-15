# Shared-resolution acceptance checks

The native global slot override is implemented and the focused checks below pass.
This is one ADMIN-02 batch, not a full policy or MRBS parity sign-off. The upstream
submitted-time rounding difference remains open.

## Reference and code identity

The reference is MRBS 1.13.2 commit
`87e8b90a77554915cf0386fae1abd343e01969b3`. The twelve original runtime
comparisons and four subsequent submitted-handler comparisons are recorded in
[the source audit](../../boardroom/resolution-override-audit.md),
[source resolution results](resolution-override-source-results.json) and
[source write results](resolution-write-source-results.json). These are source
observations; they are not native acceptance tests.

Native focused API and model checks ran against `9c71166`, which includes core
`915d0b8` and the subsequent defensive single-operating-day guard. The browser
API at loopback 3193 loaded `915d0b8` before that guard was added and was retained
for its complete acceptance runs. The guard changes only exotic slot lengths
that would produce operating windows longer than one day; all browser scenarios
use twenty-minute slots. Its three pure boundary cases pass separately in the
fifteen-group focused run. A later combined runtime must qualify the integrated
code separately; this report does not claim that newer code was loaded by 3193.

The reviewer used only `company_intranet_resolution_review` on loopback MariaDB
3317, API 3193 and frontend 5193. Production was not contacted. Test accounts and
bookings were synthetic. Source/config/browser fingerprints and check counts are
in [the native manifest](resolution-native/manifest.json).

## Native coverage

| Evidence | Scope |
| --- | --- |
| [Focused backend log](resolution-native/focused-api.txt), 15 passing groups, no failures/skips | Effective 30/45-minute and overnight windows; raw-policy retention; period exclusion; strict admin/revision checks; title-only preservation; current permissions/group removal; simultaneous single bookings, adjacency and atomic recurring conflicts; write/configuration lock race; approvals retaining existing pending holds; authorised maintenance conflict integrity; private ICS and minimal wall status; exact historical MRBS import timestamps/source policy/idempotency; simultaneous administrator revisions; three one-day boundary guards. |
| [Model log](resolution-native/models.txt), four passing groups | Calendar/forms share 16:20 closing for saved 30/45-minute schedules, 01:40 overnight and midnight day offsets; 90-minute default becomes 100 minutes; All Day, explicit ranges and old spans retain their expected bounds; local closing time remains stable over the Europe/London DST change while UTC duration changes. |
| [Company browser results](resolution-native/company-results.json), ten passing flows | Admin Panel → Boardroom shared-slot control; saved/default/effective room policies; exact title-only editing; default duration and All Day boundaries; period exclusion; day/week/tablet views; disabling restores raw settings. |
| [Saved Dark Professional results](resolution-native/dark-results.json), ten passing flows | The same interactions using real persisted user theme overrides for both synthetic employee and administrator accounts. |
| [Company repeated captures](resolution-native/company-visual-results.json), [dark repeated captures](resolution-native/dark-visual-results.json) | Sixteen nonblank frames across Chromium/Playwright and Edge/Puppeteer, two repetitions for desktop 1440×1050 and tablet 820×1180 in each palette; no recorded console or page errors. Focused date-time fields have a visible focus indicator and no page overflow. |

Both final browser runs finish with confirmed configuration restoration,
restriction of four owned fixture areas and deactivation of two owned actors.
Their [company cleanup](resolution-native/company-cleanup.json) and
[dark cleanup](resolution-native/dark-cleanup.json) retain booking history and
report zero production writes. Required private configuration snapshots,
credentials, raw HARs and browser profiles stay under ignored `tmp/`.

The isolated import test deliberately applies only its own synthetic MRBS
export to its allowlisted local review database. It preserves the imported
30-minute raw area setting and exact 15:30–16:30 historical interval while
authorised current room data reports twenty-minute slots ending at 16:20.
Rerunning skips the same source booking ID. This is not a representative
production migration or an approval to apply the December 8 export.

## Explicit native treatment and remaining work

Native calendar, All Day form and server share the effective final boundary.
This deliberately avoids the source form/calendar inconsistency documented in
the reference audit: a saved 45-minute area and overnight area can show different
final form values in MRBS under the override. Saved policies remain untouched,
and disabling shared slots restores them. Existing off-grid confirmed and pending
reservations retain their exact timestamps. A details-only edit and approval do
not silently round those intervals. Authorised maintenance can span outside
ordinary booking hours while using the same room lock and overlap invariant;
the test verifies that management exception rather than claiming it rejects
outside-hours closures.

MRBS's handler rounds submitted off-grid clock endpoints outward. Native
`forceSlots` currently rejects them; the global display/default override does
not implement that unconditional submitted-handler rounding. This remains
explicit ADMIN-02 implementation work. The existing interval must continue to
survive details-only edits when that workflow is added. Broader policy-role
options, period imports/remapping combinations, configuration/import/remap races,
calendar presentation and physical tablet/stylus, Safari and Firefox qualification
are not closed by these focused cases. The source comparisons used an
administrator, not every employee/approval/import setting combination.

An initial reviewer attempt used the native calendar as a pre-navigation
selector, which is hidden during the tablet's initial responsive state; the
final harness waits for the visible area filter before selecting the room and
opening the form. Repeated preliminary runs also exhausted the unchanged local
1000-request limit and failed HTTP cleanup. The owned configuration was restored
under the global lock, the terminal attempt was excluded, and the final manifests
above qualify only successful whole runs. No product limit was increased and no
production service changed. The reviewer retained the dedicated final API for
the subsequent company/dark runs; any further exhaustion requires waiting for
that API's existing reset.

Representative owner mapping and current production MRBS drift remain external
requirements in DEPLOY-01/02 and AUTH-04. Nothing in this batch closes the full
zero-unresolved parity gate or authorises booking deployment/cutover.
