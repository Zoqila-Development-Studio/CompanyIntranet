# Global resolution override: source audit and open work

The pinned source is MRBS 1.13.2, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. This records a source audit, twelve pinned-runtime comparisons and the native implementation backlog. It is **not native parity verification**. ADMIN-02 remains in progress.

[`areadefaults.inc.php`, lines 49–55](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/areadefaults.inc.php#L49) defines the new-area resolution and an optional `force_resolution` flag, false by default. [`clean_area_row()`](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/functions.inc#L1753) substitutes the configured default resolution for stored area resolution when the flag is enabled and the area is not in period mode. It operates on the loaded row; this is not a bulk database rewrite. Switching the flag off should expose the stored value again. Period areas explicitly bypass the substitution.

This differs from native `forceSlots`, which rejects endpoints that do not align to a room's effective slot boundaries. Native `slotMinutes` currently inherits area/room policy. No global substitution exists yet. The new `newAreaPolicy.slotMinutes` copies on area creation, which also does not provide this override.

The source stores the **start of the last slot**. [`Calendar::getNTimeSlots()`](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/lib/MRBS/Calendar/Calendar.php#L150) adds the effective resolution, handles midnight and floors the resulting slot count. Native policy stores the exclusive closing boundary, and its MRBS importer derives that boundary from the exported last-slot start plus the exported resolution. An implementation must explicitly reconcile this distinction; changing only a CSS grid interval is insufficient.

The next batch must compare the actual pinned application before implementing the native equivalent:

1. Create clock areas with different stored resolutions and confirm loaded values, day/week labels and new-booking defaults with the flag off, on and off again. Confirm stored SQL values remain intact.
2. Exercise period areas alongside clock areas to prove their ordinal coordinates and named units remain unchanged.
3. Compare exact final boundaries for divisible and nondivisible resolutions, midnight/overnight operation, default durations, All Day and explicit dragged endpoints. Record any source defect and the exact native treatment.
4. Verify existing off-grid bookings remain visible and retain timestamps; changing a presentation/default setting must not silently rewrite history. Compare source edit behaviour for these reservations rather than assuming it.
5. Expose explicit administrator controls in Admin Panel → Boardroom. Return the effective policy to authorised calendars/forms while preserving raw area/room policy for management. Enforce its applicable write rules on the server, including previews, batches, recurrence, approvals, imports and maintenance.
6. Serialize any validation-affecting configuration change with existing room writers using the same global/area/room lock order. Test a settings/write race and current permissions, not only a helper function.
7. Rehearse imported last-slot boundaries and review stored versus effective values. Verify global edits are revision checked/audited and no editor-role bypass exists. Repeat company/saved-dark desktop/tablet views and combined Whiteboards navigation.

Production's current flag and post-snapshot configuration are not assumed. The December 8 snapshot is historical evidence; DEPLOY-01 still needs current drift verification. No production setting or reservation was changed for this audit.

[Static version comparison](booking-defaults-version-review.json) checks upstream 1.12.2 (`38d51e05f4a0ab39820f3830ca5dcae5f34d8546`) against 1.13.2. Area-default declarations differ only in the INSTALL.md documentation reference; both have the same non-period override condition and one-period default. This does not substitute for running 1.12.2 or checking live configuration. Version-specific display differences remain explicit: 1.12.2 declares day/week `clipped`, removed in 1.13.2, and the newer entry form generates a localised maximum-duration string for periods. CAL-04 and localisation remain open. The PHP-session/locale configuration changes recorded there remain separate authentication/localisation equivalents, not settings to copy into intranet authentication.

## Pinned runtime observations — December 15

[Twelve source checks](../review/phase-2/resolution-override-source-results.json) and the [completed log](../review/phase-2/resolution-override-source.txt) qualify the reference behaviour below. Four owned synthetic areas and a real form-created 09:00–10:30 reservation were tested in the isolated MRBS containers on loopback 8187. Global configuration was restored byte-for-byte and all owned fixtures removed in finally; no production or native reservation changed. The source actor was an administrator. Employee-role write/approval/import comparisons and the native override are still pending.

The global configured resolution was 20 minutes. Valid default hours used first/last slot starts of 08:00/16:00; the source requires their difference to divide evenly by the configured resolution. Existing areas had 30-minute, 45-minute, named-period and overnight schedules. The global flag was tested off, on and off again; SQL retained every stored area resolution and the original reservation timestamps throughout.

| Area | Flag off | Flag on: calendar | Flag on: new form / All Day |
|---|---|---|---|
| 30-minute clock, first 08:00 / last start 16:00 | 17 slots, ends 16:30 | 25 slots, ends 16:20 | 25 slots, ends 16:20 |
| 45-minute clock, first 08:00 / last start 16:15 | 12 slots, ends 17:00 | 25 slots, ends 16:20 | 27 slots, ends 17:00 |
| Overnight, first 21:00 / last start 01:30 | 10 slots, ends 02:00 next day | 14 slots, ends 01:40 next day | 15 slots, ends 02:00 next day |
| Four named periods | Four unchanged units | Four unchanged units | Same three-unit default and four-unit All Day |

The override changes administrator form values to 20 minutes without changing SQL. Stored 90-minute new-booking defaults round to 100 minutes. Disabling the override restores all original forms, calendar labels and edit values. The real 09:00–10:30 reservation retains its SQL timestamps, but its edit form displays **09:00–09:20** under the override when its original end no longer appears in the generated options. No edit was submitted. A global default day whose interval is not divisible by 20 minutes returns a configuration error before login; [capture](../review/phase-2/resolution-override-source-invalid-global-resolution.png). Review the [forced administrator value](../review/phase-2/resolution-override-source-forced-resolution-admin.png).

These are source inconsistencies that a native equivalent must address explicitly. The entry form calculates its per-area first/last data before `clean_area_row()` substitutes the resolution; its generated options can therefore differ from the calendar's effective boundaries. Source [`edit_entry_handler.php`](https://github.com/meeting-room-booking-system/mrbs-code/blob/87e8b90a77554915cf0386fae1abd343e01969b3/web/edit_entry_handler.php#L570) also rounds submitted starts down and ends up to resolution boundaries. That write path has been read, **not yet runtime-qualified for this override**; current native `forceSlots` rejection is a different mechanism.

The intended native treatment is a single effective scheduling model shared by calendars, forms and server validation, with raw configured policy retained separately and current stored reservations preserved. A title-only edit must never silently shorten or round a confirmed interval because the global resolution changed. Any deliberate treatment of the source's inconsistent final boundaries must be documented with native comparisons. Global configuration validation, off-grid create/edit semantics, write/configuration races, current grants, approvals/imports and repeated combined UI checks remain implementation/verification work. None of these twelve source checks closes ADMIN-02.
