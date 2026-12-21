# Actual MRBS booking mail handlers and SMTP

**28 authenticated handler workflow groups passed through unmodified MRBS, real SQL, its shutdown MailQueue, PHPMailer and an actual loopback SMTP receiver.** There are **23 captured MIME messages**. No transport subclass, reflection seam or mail helper facade is used. The separate [19 helper/three stubbed MIME audit](../../../boardroom/mail-workflow-readonly-audit.md) remains useful but is not counted again. This packet does not close MAIL-01/02/03 or any other parity row.

The fixed source is MRBS1.13.2 **`87e8b90a77554915cf0386fae1abd343e01969b3`**. A fresh owned archive serves `127.0.0.1:8198` and `mrbs_mail_handlers_review` on loopback3317, with two areas/rooms and three synthetic persisted DB-auth users (admin level2, two ordinary users level1). All2095 pinned runtime files match before/after hashes. Only newly owned local configuration files differ from the archive. Native product/schema/permissions/transactions, matrix statuses, production and existing source runtimes8193/8195/8196/8197 are untouched.

The SMTP receiver binds only `127.0.0.1:1028`, accepts only `@example.invalid` envelope addresses and writes messages locally. It has **no relay, delivery, outbound connection or SMTP authentication implementation**. Source transport is configured directly to that address with SMTP auth/TLS off for this isolated sink. Source timezone network refresh is disabled; actual bundled Africa/Johannesburg VTIMEZONE is loaded and cached by MRBS in its own DB. No external message, production request or mailbox login occurs. This qualifies local SMTP acceptance and MIME composition, not an externally received inbox or a calendar client's behavior.

## Actual workflows and messages

All cases are in [workflow-results.json](workflow-results.json), with actual SQL snapshots, current settings and decoded message parts. [SMTP events](smtp-events.jsonl) retain the envelope/time/hash for each raw message under `smtp/`; [HTTP events](http-events.json) link credential-redacted bodies under `responses/`. SMTP files are exact receiver DATA bytes. HTTP bodies are decoded/redacted UTF-8 captures, not wire bytes. The original Python text writer applied Windows newline conversion after hashing the decoded text; curated HTTP metadata therefore retains that original hash as `decodedRedactedTextSha256` and records the actual saved file hash as `responseSha256`. Original metadata remains in `preliminary/`; final reproducers use binary writes to keep those hashes identical. Canonical manifest hashes always describe actual file bytes.

| Cases | Observed result |
| --- | --- |
| Create | One REQUEST message with multipart plain/HTML/calendar, separate `.ics`, Auto-Submitted, actor Reply-To, configured global/area/room contacts and persisted booker. Actual Africa/Johannesburg VTIMEZONE is included. |
| Change | Message contains old/new title and description. SQL/ICS retain UID and advance sequence. The earlier creation MIME remains unchanged. |
| Cross-area move | Recipients include both old and new area/room contacts, configured global contact and booker. New SQL room identity is verified. |
| Owner cancellation | Source physically deletes the entry; retained pre-delete snapshot drives CANCEL, STATUS:CANCELLED, same UID and incremented sequence. |
| Pending create and approval | Actual ordinary booking is pending. Administrator approves it; SQL clears pending and REQUEST is addressed to booker in To, administrative contacts in Cc. |
| More information | Actual administrator textarea POST persists info text/user and reminder timestamp. Booker's message has the reason, actor From and no calendar/attachment despite iCalendar being enabled. |
| Owner response | Owner's direct attempt to use administrator more-info handler is denied without a message or changed info. Source has no standalone `respond` action. Owner responds through a normal edit: REQUEST mail, still pending, changed description; the replacement entry loses previous info metadata. External email reply is only enabled by the message headers and is not tested here. |
| Rejection | Actual administrator reason POST physically deletes the row and produces CANCEL with the reason, booker To and administrator Cc. |
| Reminders | Owner's current view hides the reminder button when reminders are disabled and its fresh two-working-day interval is unmet. Direct owner handler still updates reminded and sends ordinary mail without a calendar. Another ordinary account is denied. Fixed-From variant uses configured From and adds the acting administrator in Cc. |
| No-mail choices | Employee forgery while disallowed is ignored and mail is sent. Authorized employee suppression works. Admin-only suppression denies employee forgery and allows the administrator. Form checkbox exposure matches each choice. These are request choices, not stored recipient preferences. |
| Event/global switches | Global disabled and individual new/change/delete switches suppress SMTP while the corresponding real booking create/edit/delete still succeeds. |
| Approval recipients alone | Enabling only book-admin-on-approval while other recipient classes are off produces a pending booking and no delivery. The actual helper inconsistency is now confirmed through the full pipeline. |
| Cc flattening | Configured Cc becomes To and Cc is absent under treat-Cc-as-To. |
| Private/details=false | Configured contacts without persisted source accounts receive private title in subject/plain/ICS SUMMARY. Private notes are also in actual ICS DESCRIPTION despite details=false. These disclosures must not be copied into native per-recipient rendering. |
| Recurring series with skipped collision | One actual recurring write creates two dates around a source blocker and emits one message with RRULE and EXDATE; supporting blocker receipt is retained separately. |
| Unmapped periods | Booking is saved; ordinary plain/HTML mail has the period label and no calendar. |
| Mapped periods | Actual period0 maps to08:00–09:00 Africa/Johannesburg in REQUEST+VTIMEZONE. |
| Discontinuous periods | A single booking spanning08:00–09:00 and10:00–11:00 yields two distinct real-time calendar messages/UIDs, preserving the gap rather than a single continuous interval. |

The count is28 grouped cases, not28 independent fresh fixture deployments. Expected no-mail cases assert no new receiver file while SQL changes. Positive messages are parsed from actual received bytes with Python's MIME parser. No external inbox/calendar-client, UI rendering or physical-browser acceptance is claimed.

## Source gaps and stronger native mappings

Pinned [recipient logic](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions_mail.inc#L684), [composition/dispatch](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions_mail.inc#L797), [actual transport](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/MailQueue.php#L167), [decisions/reminder authorization](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/approve_entry_handler.php#L45), [calendar period conversion](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/ICalendar/Event.php#L102) and [decision-note interpolation](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions_mail.inc#L377) provide the exact contracts.

- Private title/notes in subjects, bodies and attachments are actual captured disclosures. Native must resolve each current account/room/detail grant, including old/new room context, and redact every representation. A configured arbitrary address is not proof of an authorized intranet recipient.
- Actual benign `<b data-mail-review=...>` information/rejection notes remain literal HTML markup in the received HTML, rather than escaped text. Preserve native escaping for all free text; no active script or external content is used in this probe.
- The reminder's actual server bypass and ineffective approver-only switch should have explicit stronger native equivalents: enforce pending/enabled/interval checks at write time and resolve current room approvers directly.
- Native owner responses should retain audit/conversation history; source normal edits replacing info metadata are not a reason to erase it. Current persisted roles/groups must govern direct requests. No source room-manager grant facade is used here.
- Preserve REQUEST/CANCEL semantics, stable UID/sequence, exception dates, ordinary correspondence without invitations and explicit period split behavior. Generic PUBLISH downloads are a separate flow. Per-occurrence spam and a continuous invite over a period gap are not equivalent to these source outputs.
- This pass exercises immediate real shutdown delivery, not a delayed source queue, durable retries or ordering under failure. Native transaction outbox, immutable event snapshots and current-grant delivery checks remain stronger mechanisms and require their own acceptance.

## Preserved failures and resource cleanup

The first approval attempt hit the shared local MariaDB151-connection ceiling before an approval write. The integrator independently confirmed1040. After root authorization and exact launcher/PID verification, only our previously completed/retired custom-choice API3215 PID37436 was stopped; its DB/history/config/artifacts, Vite5215, user preview and all source services were preserved. The cap stayed151. Root confirmed relief before MAIL resumed. The owned short SQL helper now uses one connection, with serial requests. [Resource record](resource-cleanup.json) and the original failure log preserve this infrastructure failure rather than marking a workflow successful.

One harness initially tried GET `view_entry.php?action=more_info`; source correctly requires following its CSRF-protected POST button. The corrected helper follows the actual view button and then textarea POST. Another mixed-account sequence received a login prompt before a new create; its cause is not established as a source defect. The runner explicitly reauthenticates the same synthetic actor before each new creation. A Python duplicate-description keyword failed before any source request and was corrected. Earlier logs and helper revisions remain under `preliminary/`. Successful groups accumulate through focused continuations; the original full attempts are not represented as exit0. Credentials, complete raw PHP error dumps, sessions and Python caches remain ignored in tmp.

[Cleanup](cleanup.json) verifies all three actors level0 with rotated passwords,34 own PHP sessions archived outside webroot, both areas/rooms disabled, and all16 current bookings/one repeat/the real timezone cache byte-identical before/after retirement. Normal source edit/delete/reject workflows physically replace/delete rows; their before-state SQL snapshots and received MIME are preserved. No history is deleted by cleanup. Owned PHP8198 and the non-relaying sink remain available for integrator review with retired actors.

## Reproduction and remaining gate

Use a fresh disposable MariaDB3317 target with guarded `mrbs_mail_handlers_review` absent/empty, pinned source, portable PHP8.4.29, Node22.12.0, Python3.13 requests/BeautifulSoup and free loopback8198/1028. Setup reads local DB connection values from ignored existing local fixture configuration, creates random example.invalid accounts, refuses a populated target and archives source unchanged. Run from the main repository root:

```powershell
node tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/setup.cjs
# Keep these two owned processes running in separate shells:
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/smtp_sink.py
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/serve.py
# Then run serially:
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/workflows.py
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/approvals.py
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/options.py
python tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/periods.py
node tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce/cleanup.cjs
```

The final helpers allow explicit continuation of already recorded groups, preserving source/SMTP observations; they do not turn a resumed read into a fresh write. Existing non-production helper paths/dependencies are recorded in the scripts. This source-only batch needs no TypeScript/Vite/browser build. [Manifest](manifest.json) preserves exact captured bytes and final reproducers; use command-local `core.longpaths=true` when verifying canonical Git blobs.

MAIL-01/02 still require approved test-mailbox receipt and calendar-client interoperability evidence. MAIL-03 still requires current production configuration/version, custom booking-Email/owner/branding and receipt authorization decisions. Reported1.12.2/December8 settings are not assumed current. Local unqualified source options include actual rate throttling, SMTP failure/retry outcomes, non-SMTP deployment backends, all locales, user-account registration/reset mail, arbitrary custom private fields, participant notifications and every series edit/approval/cancel combination. Native implementation/end-to-end permission/private/delayed-delivery comparisons remain separate work. These limitations remain explicit backlog, not silently verified rows.
