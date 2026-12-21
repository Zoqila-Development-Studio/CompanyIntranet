# Privacy controls and employee editor UI acceptance

The actual React application and full Express application at immutable **`47b84937d97dd36005fa784f98b0c1cb52f30978`** pass **11 functional browser checks**. Seven bookings were created through actual employee/manager forms. This supplements the [19 independent route checks and all 248 registered booking/auth tests](privacy-search-fix-acceptance.md); those tests were not unnecessarily repeated for this UI pass.

The [functional results](privacy-policy-ui/main-results.json), [fixture summary](privacy-policy-ui/fixtures-summary.json), [source fingerprints](privacy-policy-ui/setup-manifest.json) and [executed harness](../../../scripts/review/privacy-policy-ui.mjs) retain the exact observations. The original failing `75e5593` packet remains unchanged.

## Environment

The independent clean candidate is `tmp/phase-review/privacy-search-fix-acceptance`, branch `review/privacy-search-fix-acceptance`. It uses MariaDB **12.2.2** on loopback **3317**, with its separate new database **`company_intranet_privacy_ui_review`**; both native and booking migrations exited zero. Express runs on **3212**, Vite **6.2.3** on **5212**, and Node is **22.12.0**. No user-preview or production URL was accessed.

The browser is installed Microsoft Edge **159.0.4402.72**. Playwright and Puppeteer both drive this same Edge engine; the evidence does not claim Safari, Firefox or physical-device qualification. Browser profiles and temporary files remain under the candidate's `tmp` directory.

The full application login, persisted authentication, navigation, preferences and ordinary middleware are used. Synthetic administrator, standard employee and editor accounts sign in through the actual sign-in form. The editor receives explicit persisted room-management grants; its editor role alone is not relied upon. The separate native detail-grant visibility mapping remains the one tested and documented in the route packet.

## Actual workflows

| Workflow | Observed result |
| --- | --- |
| Admin Boardroom room setup | Save and reopen six combinations of privacy selection, default, mandatory and display override using structured controls. Actual API read-back agrees with each control after reopening. |
| Employee selection | Enabled optional privacy starts checked from the default and can be toggled with the keyboard before preview/save. Disabled public, disabled mandatory-private, mandatory-public and mandatory-private cases show the correct disabled/checked state and persist the correct raw flag. |
| Existing effective override | A raw-public booking under private display override opens with its original unchecked choice. Editing its title and saving preserves the raw-public flag and effective-private response. |
| Actual calendar resize | Pointer interaction with the booking's end resize handle changes 11:00 to 11:30 local time. SQL and actual API read-back retain raw-public and effective-private flags. |
| Explicit manager | The editor with an explicit room management grant can choose public despite the employee mandatory-private setting. The real preview/create persists that public choice under the editor's stable owner ID. |
| Permitted custom search | The employee's actual calendar search finds the existing booking by its permitted custom-field value, including the edited title and resized interval. |
| Saved user theme and phone | Saved Dark Professional overrides remain active at 390×844. The mandatory-public checkbox is unchecked/disabled, a real booking saves correctly, and custom-value search returns the expected result without horizontal overflow. |

No page errors or browser console errors occurred in the functional run. Its 266 captured API responses are all HTTP 200. The rendered company logo is intact. Dialog targets and page widths are checked, and screenshots were visually inspected for readable controls, focus, bounded layout and the saved dark theme.

The screenshot-loop helper then captures **eight additional nonblank frames**: two Playwright plus two Puppeteer frames each for the 1440×1050 Admin dialog and 390×844 employee dialog. All eight geometry assertions pass, with zero console/page errors. Each scene's four image hashes match exactly; all frames were inspected. [Desktop loop review](privacy-policy-ui/admin-loop-review.json), [phone loop review](privacy-policy-ui/phone-loop-review.json), [helper adaptation](privacy-policy-ui/loop-helper-adaptation.json). The global skill helper remains unchanged; a scoped copy selects installed Edge and bounded viewport screenshots.

[Admin controls](privacy-policy-ui/admin-privacy-desktop.png), [existing override editor](privacy-policy-ui/override-editor-desktop.png), [desktop search](privacy-policy-ui/custom-search-desktop.png), [phone editor](privacy-policy-ui/mandatory-public-phone.png), [phone search](privacy-policy-ui/custom-search-phone.png).

## Reproduction and boundaries

The harness refuses a different commit, modified source, host, port or database. It reads a private `tmp/privacy-policy-ui/private-fixtures.json` in the candidate containing synthetic login credentials and fixture IDs. That private file, HARs and browser profiles are deliberately excluded from this packet. The public fixture summary retains the tested owned IDs. Provision three fresh accounts and six rooms with the policies above, assign the manager explicit grants, and seed the raw-public override entry with visible `project` and hidden `internal` fields before a fresh main run. The date used here is **2027-01-11**, in **Africa/Johannesburg**.

Run the public harness from the main repository root with Node22, `--experimental-strip-types`, and the privately supplied `--env-file=tmp/phase-review/privacy-policy-ui.env`. Use `PRIVACY_UI_MODE=cleanup` only after screenshots to deactivate the owned fixtures and compare all protected source fingerprints. A repeated main run against the already-booked fixture is intentionally unsuitable: use a distinct fresh fixture to avoid conflicting reservations.

The initial owned Vite setup needed the repository's real React/Tempo plugins, an absolute Luxon alias, the explicit API URL and an artifact-only watcher exclusion. Its frontend process was corrected with lead authorization after checking process identity. This was isolated harness setup, with no product changes. The API was never restarted and its ordinary **1000 requests per 15 minutes** limit was retained. The final phone screenshot batch waited for the natural limiter reset rather than changing the server or cap.

Before that batch, actual health headers changed naturally from remaining176/reset1797842722 to remaining999/reset1797843634. After all four phone frames, remaining762 was confirmed, still with limit1000. No rate-limit response occurred. Both browser contexts are closed. [Final cleanup](privacy-policy-ui/cleanup.json) confirms all **203** protected source/package hashes match setup, all three owned users are inactive, and the owned area is inactive/restricted. History is retained; no database was dropped or reinitialised. Credentials, tokens, private profiles and HAR files are excluded from the [public hash manifest](privacy-policy-ui/evidence-manifest.json).

BOOK-05 actual control/editor interaction obligations in this packet are qualified. Whole-row closure still depends on the independently executed pinned-source save/view/import comparison and any concrete behavioural obligation identified by that comparison. BOOK-06 associative-choice label search remains open. Production configuration and representative export evidence remain separate deployment rows. This verifier does not change matrix status.
