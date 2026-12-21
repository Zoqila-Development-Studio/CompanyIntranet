/** MRBS organiser-copy uses exact, case-sensitive deduplication and JS sort. */
export function reportOrganiserEmails(rows: Record<string, unknown>[]) {
  return [
    ...new Set(
      rows
        .filter(
          (row) => typeof row.owner_id === "string" && row.owner_id !== "",
        )
        .map((row) => row.owner_email)
        .filter(
          (email): email is string => typeof email === "string" && email !== "",
        ),
    ),
  ].sort();
}

/** Stable authority identity; group labels/order do not grant access. */
export function reportSessionIdentity(
  user:
    | { id?: string; role?: string; groups?: { id: string }[] }
    | null
    | undefined,
) {
  return JSON.stringify([
    user?.id || "",
    user?.role || "",
    (user?.groups || []).map((group) => group.id).sort(),
  ]);
}

export function reportDetailMatches(
  row: { id: string; room_id: string; revision: number },
  detail: { id: string; room_id: string; revision: number },
) {
  return (
    detail.id === row.id &&
    detail.room_id === row.room_id &&
    Number.isInteger(detail.revision) &&
    detail.revision >= row.revision
  );
}

/** Compare fresh room authority/policy before publishing a fetched detail payload. */
export function reportRoomAuthority(
  room:
    | {
        id: string;
        timezone?: string;
        name?: string;
        area_name?: string;
        permissions?: unknown;
        policy?: unknown;
      }
    | undefined,
) {
  return JSON.stringify(
    room
      ? [
          room.id,
          room.timezone,
          room.name,
          room.area_name,
          room.permissions,
          room.policy,
        ]
      : null,
  );
}
