const { DateTime } = require("luxon");
const { z } = require("zod");
const s = require("./service");
const entrySearch = require("./entry-search");
const table = require("./report-table");

const querySchema = z
  .object({
    search: z
      .string()
      .min(1)
      .max(500)
      .refine((value) => value.trim().length > 0, "Enter a search term"),
    // Source Search ignores an invalid optional From date. Normalize it out of
    // both the effective query and the form response rather than shift its date.
    from_date: z
      .string()
      .max(2000)
      .optional()
      .transform((value) =>
        value &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        DateTime.fromISO(value, { zone: "UTC" }).toISODate() === value
          ? value
          : "",
      ),
  })
  .strict();
const columns = ["title", "owner_name", "local_start", "notes"];
const columnLabels = {
  title: "Brief description",
  owner_name: "Created by",
  local_start: "Start time",
  notes: "Description",
};

/** All permitted historical rooms; no calendar selection or one-year bound. */
async function searchRows(conn, user, query) {
  const options = s.parse(querySchema, query);
  const rooms = await s.listRooms(conn, user);
  const result = [];
  let bytes = 0;
  for (const room of rooms) {
    const after = options.from_date
      ? DateTime.fromISO(options.from_date, { zone: room.timezone })
          .startOf("day")
          .toMillis()
      : null;
    let cursor = "";
    while (true) {
      const rows = await conn.query(
        `SELECT b.*,u.name owner_name,u.email owner_email FROM booking_reservations b LEFT JOIN users u ON u.id=b.owner_id WHERE b.room_id=? AND b.id>?${after === null ? "" : " AND b.end_utc_ms>?"} ORDER BY b.id LIMIT 500`,
        [room.id, cursor, ...(after === null ? [] : [after])],
      );
      const visible = [];
      for (const raw of rows) {
        // Native audit-only cancellations/rejections correspond to deleted
        // source entries, so global Search excludes them for every role.
        if (!["approved", "pending"].includes(raw.status)) continue;
        const row = s.redacted(raw, room.permissions, user, room);
        // Availability-only access supplies no searchable booking details.
        // Omit Busy placeholders rather than match a synthetic title.
        if (!Object.hasOwn(row, "owner_id")) continue;
        visible.push(row);
      }
      for (const row of await entrySearch.matchingRows(
        conn,
        visible,
        room.policy.customFields,
        options.search,
      )) {
        const value = {
          ...row,
          room_name: room.name,
          area_name: room.area_name,
          area_id: room.area_id,
          timezone: room.timezone,
          room_active: !!Number(room.active) && !!Number(room.area_active),
          local_start: DateTime.fromISO(row.start)
            .setZone(room.timezone)
            .toISO(),
          local_end: DateTime.fromISO(row.end).setZone(room.timezone).toISO(),
        };
        bytes += Buffer.byteLength(JSON.stringify(value), "utf8");
        // Fail explicitly rather than truncate, and count only redacted matches.
        // Otherwise response limits could themselves reveal hidden content.
        if (result.length >= 50000 || bytes > 12 * 1024 * 1024)
          throw new s.BookingError(
            400,
            "This search is too large. Use a more specific term or a later From date.",
          );
        result.push(value);
      }
      if (rows.length < 500) break;
      cursor = rows.at(-1).id;
    }
  }
  return table.reportTableRows(
    result,
    columns,
    "",
    [{ column: "title", direction: "asc" }],
    "en-ZA",
  );
}
module.exports = { querySchema, columns, columnLabels, searchRows };
