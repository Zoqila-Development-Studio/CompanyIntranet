# Report organizer-email copy and booking interactions

Reference: MRBS1.13.2 `87e8b90a77554915cf0386fae1abd343e01969b3`. Rows: **REPORT-04** organizer-email Copy and **REPORT-01** booking-detail/bulk-delete interactions. This packet does not change source/native code, configuration, application records, services or matrix statuses. No delete, booking edit, notification or import is submitted.

Evidence: [pure helper cases](report-interactions-readonly/pure-helper-results.json), [browser observations](report-interactions-readonly/browser-results.json), [source digest](report-interactions-readonly/source-digest.json), [browser reproduction](report-interactions-readonly/reproduce-browser.mjs), [helper reproduction](report-interactions-readonly/reproduce-pure.cjs) and [manifest](report-interactions-readonly/manifest.json). Private organizer addresses, passwords, session/CSRF values and raw report pages are excluded from artifacts. Browser clipboard calls use a local stub that records counts and equality flags only; OS clipboard integration is not qualified.

## Actual unchanged-configuration UI evidence

**Eleven real source browser checks pass**, plus **three pure helper checks**. Admin and standard synthetic-account sessions are the only authentication changes. Requests allow normal login and read-only report POSTs; no booking/delete endpoint is submitted. All browser contexts closed normally after the run. Configuration stayed byte-identical with SHA-256 `38f95146886eb2098afe6168d47312e6162d93e89813647045a0058a680a1728`.

| Actual case | Observed result |
|---|---|
| Administrator detailed report | Twelve existing rows, twelve booking title links, Copy email addresses present; no bulk-delete button or row-selection checkboxes under current disabled configuration. |
| Organizer Copy, unfiltered | Three distinct persisted organizers copied once each. Only counts/equality flags are retained. |
| Local search `Team Standup` | One visible organizer, but Copy still includes all three form-result organizers. |
| Hidden creator column | Copy still includes all three organizers despite hiding that column. |
| Second ten-row page | Copy still includes all three organizers across the complete report dataset. |
| Title link / booking detail | Booking1 opens `view_entry.php?id=1`; Edit/Delete/Copy controls are present for the administrator. None is submitted. |
| Browser Back | Returns to the report. Its observed restored search is recorded without asserting general persistence beyond this navigation. |
| Server/form title filter | Submitting title match `Team Standup` narrows the dataset and Copy to one organizer. |
| Clipboard rejection | Source UI displays failure feedback when the browser-local transport stub rejects. |
| Standard employee report | Default administrator-only report and organizer Copy control are unavailable. |
| Standard owner detail | Alice opens her own public booking directly and sees owner editing actions without report access. |

The first collection attempt encountered a test-inspector issue: a named form input can shadow the DOM `form.action` property. Collecting the attribute with `getAttribute('action')` fixed the inspector. The complete eleven-check run then passed; no source product change was made. The optional bulk workflow stays unexecuted rather than changing its setting for this pass.

## Organizer-email selection contract

`report.php:1082-1096` emits organizer `mailto:` links only for `is_admin()` and only if the persisted account has a nonempty email. Its displayed name remains the creator value. Missing/unmatched accounts provide no address. `js/report.js.php:346-363` adds the **Copy email addresses** button only when `args.isAdmin`; unlike generic Copy/CSV/Excel/PDF/Print, it calls `extractEmailAddresses(dt,'#col_create_by',true)`.

`js/datatables.js.php:88-143` reads `dt.columns(columnSelector).data()` with **no search/page modifier**. It searches the first anchor in a cell/root, accepts a case-sensitive lower-case `mailto:` prefix, strips that prefix, ignores empty addresses, exact-deduplicates values, calls JavaScript's ordinary `Array.sort()` when requested and joins with comma-space. It does not normalize case or parse a complete email-recipient grammar. Consequently hidden organizer columns and rows outside local search/current page remain eligible. The **server/form report filter** still limits the underlying dataset.

Actual generated source helper execution, with explicit jQuery/DataTables/clipboard/message stubs, proves exact-case deduplication, sort, skipped plain/empty/nonmatching-scheme values, omitted selector modifier and rejection feedback. It uses only synthetic `.invalid` inputs. This is source algorithm evidence with disclosed stubs, not a claim about live email delivery or OS clipboard permissions.

Native requirements: expose only an explicitly authorized administrator/contact workflow; use current report/room/user/group permissions and persisted account visibility; never infer an address from a username or reveal private organizers through hidden/grouped/redacted rows. Distinguish the source all-form-results organizer-copy scope from client-filtered visible-column exports in its label/confirmation. The earlier generic Copy export evidence does not qualify this separate control.

## Booking detail actions

`report.php:1099-1110` wraps the title in a `view_entry.php?id=<integer>` link with a stable `data-id` for the individual entry. It does not open the editor directly. `view_entry.php:795-837` separately checks page authorization, loads current booking/area settings, resolves ownership and private visibility. `:1062-1083` shows Edit/Delete only for an enabled room and a writable creator/admin; Copy depends on `only_admin_can_copy_others_entries` or writability; export requires detail visibility and either clock mode or periods with actual clock mapping.

`view_entry.php:435-539` evaluates deletion policy for edit/delete buttons and adds confirmation to deletion. Source comments acknowledge that a series button can remain enabled when this individual occurrence passes but some series members would fail policy. Native must enforce the whole requested scope on the server and give explicit results instead of copying that UI weakness. No details write action is invoked here. Default configuration permits copying another user's public entry; room-scoped native manage grants replace the source's global role mechanism explicitly.

## Optional bulk deletion: settings, scope and safety differences

Source **`auth['show_bulk_delete']=false` by default**, and JavaScript is required. When enabled, `js/report.js.php:99-326` adds a Delete entries button only for global `args.isAdmin`. It supplies no row selection checkboxes. The intended source action targets report rows as a batch, with a confirmation containing the cached entry count, progress, asynchronous chunks (`del_entries_ajax_batch_size=5000`) and at most `del_entries_parallel_requests=2` concurrent requests. Cancel aborts requests only before `HEADERS_RECEIVED`; it cannot undo already sent/deleted entries. Reload refreshes the dataset/count afterwards.

There is a **cached-selection hazard**, distinct from generic filtered export semantics. `initDeleteButton:115-126` snapshots `rows({filter:'applied'}).data().toArray()` only during initialization and after reload. No search/draw binding recalculates it. Actual extracted helper execution with a stub table proves its cached12-row count stays12 after the table's filtered rows become1, until explicit reinitialization. The lack of a later UI refresh binding is static evidence; enabled bulk UI has not been exercised because this read-only pass does not change the disabled setting. Native must recompute and confirm an explicit current target set at action time, use stable booking IDs rather than parsing a possibly reordered first HTML cell and fence pending/stale report responses.

`ajax/del_entries.php:27-93` checks CSRF, page authorization and global `is_book_admin()`; it does **not** recheck the UI show-bulk flag, ordinary booking policies or each room's manage grant. The pinned role helper currently ignores its room argument. It validates numeric nonnegative individual IDs, then deletes those entries and orphan repeat rows. Database participant foreign keys cascade on deleted entries (`tables.my.sql:179-192`). No cancellation emails are sent.1.13.2 wraps each received chunk in a transaction and locks affected rooms; multiple browser chunks are not a single all-or-nothing operation. Physical deletion is not a historical cancellation/audit record.

Native implementation must retain current server-side room/area grants, editor restrictions, stable owner identity, audit/history and shared room-lock invariants. A disclosed bulk-cancel/history mechanism can be its equivalent, but neither disabled UI nor a report view grants authorization. Preview exact current count/scope, confirm, revalidate all target IDs and policies on the server, and report completed/failed/cancelled scope explicitly. Do not reproduce cached-filter targets, silent partial series behaviour, per-room permission bypasses or opaque partial batches.

## Version and completion limits

Compared statically with reported-production1.12.2 tag `38d51e05f4a0ab39820f3830ca5dcae5f34d8546`: organizer selection/data traversal, exact deduplication and sorting remain the same;1.13.2 changes the successful count message to ICU plural selection. Bulk handler1.12.2 lacks the newer `BookingLocks` transaction/room locks. These tag differences do not establish current production patches/settings or an older-version runtime comparison.

Default/public fixture interactions can be observed read-only, but no private booking, disabled room, unmatched organizer, scoped manager or active bulk-delete fixture is introduced here. Enabled bulk confirmation/progress/cancel, actual delete effects, concurrent writes, audit/notification choices and native contact redaction remain local acceptance work. They are not new external blockers. REPORT-01/04 stay open until native equivalents and these remaining cases have evidence.

