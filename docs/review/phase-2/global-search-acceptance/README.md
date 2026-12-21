# Independent global and historical Search acceptance

The backend contract passed **15 independent groups with zero failures** at `933846c032f169a4f4d61c25d3bf4e0b72ccda86`. Tests used the complete Express application, real login sessions and current persisted group membership. This evidence is separate from the lead agent's registered booking regressions.

Whole BOOK-06 sign-off still requires the separately assigned employee Search UI, saved state and navigation checks. This packet verifies the API and downloaded artifacts, not browser interaction. It also supports the applicable REPORT-02/03 and AUTH-02 obligations without closing those entire rows.

The reference is MRBS 1.13.2 commit `87e8b90a77554915cf0386fae1abd343e01969b3`, the sixteen fixtures in `search-ui-readonly/expected-fixtures.json`, and the complete source custom-choice handler packet.

## Environment and execution

A fresh worktree on `review/global-search-acceptance-v2` ran `backend/src/index.js` on owned loopback port 3219 against `company_intranet_global_search_acceptance_v2_review` on MariaDB port 3317. Core and booking migrations succeeded. All accounts, groups, rooms and reservations were new synthetic intranet fixtures. No source/private booking data was reused; only local connection credentials were read from ignored configuration.

The existing global middleware and 1,000 requests per 15 minutes limit stayed unchanged. No service restart, cap reset or HTTP 429 occurred during the four attempts at this candidate. The final run made 116 requests; its minimum real `X-RateLimit-Remaining` was 653. The older immutable candidate and service on port 3218 stayed unchanged.

`results.json` records every group. `execution.json` records the command, commit, parsers and limits. `fingerprints.json` proves that 89 product, test and package files were identical before and after. SQL-created history/status fixtures are read-test setup and do not claim to verify booking-write integrity. One additional booking was created through the actual owner POST route.

## Source fixture coverage

| Fixture | Executed native behavior |
| --- | --- |
| S01/S16: empty input | All six formats reject unauthenticated requests. Empty, whitespace and over-500-character queries reject with 400. Rejecting a blank direct request is the documented stronger mapping of the source empty Ajax/ICS quirk. |
| S02/S03: global scope | Calendar room, area and status parameters reject with 400. Authorised results include 1980 history, 2095 future bookings, an inactive room and an inactive area. Header/UI date propagation remains in UI verification. |
| S04/S05: From date | In both Johannesburg and New York, entries ending exactly at local midnight on 2034-01-02 exclude; crossing entries include. Invalid 2034-02-30 normalizes to blank and returns identical rows. A 2100 From date returns zero. |
| S06/S07: resources/status | Both inactive-resource cases remain searchable with `room_active=false`. Pending and unconfirmed entries remain searchable and export as TENTATIVE. Cancelled/rejected audit versions exclude for admins, owners and managers: the explicit native equivalent of source physical deletion. |
| S08: creator | Searches by persisted creator name and email find the permitted set. Owner UUID and booking type are not global content criteria; they remain separate calendar/report capabilities. |
| S09: choices | The mapped CAFÉ label matches café, but not accentless cafe. Ordinary text retains SQL collation behavior. Raw/historical keys and empty placeholders do not match. A live label rename changes matches without changing stored values. |
| S10: results | JSON retains four raw column keys and title-ascending order. CSV, XLSX and HTML default headings are Brief description, Created by, Start time and Description. UI pagination/state is separate. |
| S11: exports | A secondary filter selects two rows in descending title order. JSON projects chosen keys. CSV/XLSX/PDF/HTML include those two rows and friendly headings. ICS ignores secondary state and includes all 34 primary matches, raw custom keys, private CLASS and pending/unconfirmed TENTATIVE. |
| S12: state/navigation | Server sorting/projection is verified. Actual UI pagination, persistent state, detail/calendar links and return navigation remain assigned to the UI worker. |
| S13: privacy/authority | Availability-only users and an ungranted editor cannot search private or hidden content, in any format. Permitted direct private availability is Busy without owner, notes or fields; a restricted direct URL returns 403. Owner/manager authority can access hidden fields; ordinary detail readers cannot. |
| S13: membership changes | Actual admin group-member DELETE takes effect immediately with the same JWT: `/auth/me` loses the group, restricted direct access becomes 403 and all six exports contain zero rows. Later persisted account deactivation produces 401 for `/me` and every format. |
| S14/S15: matching | All fourteen source LIKE pairs run through authenticated Search. Accents follow actual `unicode_ci LIKE`; sharp-s does not expand; repeated spaces remain significant; percent, underscore and backslash remain literal. |

The independent cursor fixture also returns all 510 unique matching IDs across the 500-row fetch boundary. An owner booking POST appears in global Search and its scoped calendar; the same calendar excludes unrelated 1980 history.

Native detail grants explicitly permit private details, and management requires an explicit grant. Those are deliberate intranet mappings, not assumptions about unknown production MRBS customisations.

## Export evidence

Actual downloads are parsed with Python csv, ExcelJS, BeautifulSoup and ical.js. HTML containing a script-shaped title has zero script tags. PDF text is parsed with pypdf and pages rendered with PyMuPDF; the selected and revoked pages were visually inspected. The selected PDF has exactly two permitted records and readable headings. The revoked PDF has no meeting content.

`offline-artifact-audit.json` additionally inspects nine full workbook XML/PDF text-and-metadata artifacts. Hidden/private oracle strings are absent; availability/revoked files have no fixture-title marker; PDFs have no annotations. This does not verify browser print dialogs, external calendar clients or every font/locale.

## Retained attempts and cleanup

All earlier attempts remain in `initial-attempts/` and the ignored output directories:

- **eb7 attempt 1:** MariaDB BigInt identity metadata could not be serialized after login checks. No Search assertion had run. The port is now converted to Number.
- **eb7 attempt 2:** Five groups passed, then a historical raw key matched its own fixture title. The fixture now uses a unique key absent from titles and notes.
- **933 attempt 1:** Deprecated `fitz` printed to stdout before parser JSON. PDF imports became conditional and use `pymupdf` directly.
- **933 attempt 2:** Node 22 returned an ES module namespace for ical.js. The harness now uses its actual default export.
- **933 attempt 3:** Ten groups passed, then reference equality failed on two equal, independently decoded MariaDB JSON objects. The harness now compares their structure.

These are disclosed harness/fixture corrections; no product expectation was weakened. The final fifteen groups reran against unchanged product code and middleware. An initial Windows long-path checkout failure was repaired using command-scoped `core.longpaths=true`; no global Git setting changed.

Every attempt retired only its own fixtures and retained history. Final readback across the four 933 runs shows 24 inactive accounts, 16 inactive/restricted areas and rooms, zero sessions/memberships/grants, and 647 historical reservations. The final run's six accounts and four areas are detailed in `cleanup.json`. No existing database was deleted, reinitialized or imported. Other source/native services remain untouched.

## Reproduction

Exact scripts are in `reproduce/` and `scripts/review/global-search-*`. From the repository root, run Node 22 `global-search-setup.cjs`, Python `global-search-serve.py`, then Node 22 `global-search-acceptance.cjs`. Setup requires a fresh explicitly guarded loopback database and ignored local credentials. The runner checks immutable HEAD and product cleanliness, uses real `/auth/login` tokens, and retires its own fixtures in `finally`.

A same-service harness retry is allowed only when every existing user is an exact previously owned fixture ID, already inactive with no sessions. The parser, final readback and offline artifact scripts can verify saved files independently. Dependencies are reused read-only through a local junction. Private environment, passwords and tokens remain under ignored `tmp/`.

Hashes describe raw committed bytes under packet-local `-text` attributes. The manifest excludes itself and this README. No native schema, permissions, core product, parity matrix, production, SMTP, TypeScript, Vite or browser change/check is claimed by this commit.
