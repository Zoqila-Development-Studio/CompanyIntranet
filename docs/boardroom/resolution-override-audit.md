# Global resolution override: source audit and open work

The pinned source is MRBS 1.13.2, commit `87e8b90a77554915cf0386fae1abd343e01969b3`. This is a source audit and implementation backlog, **not runtime verification**. ADMIN-02 remains in progress.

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
