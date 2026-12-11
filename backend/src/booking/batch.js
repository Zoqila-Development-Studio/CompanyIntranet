const s = require("./service");

// Each constituent write uses the same service and current room lock. One outer
// transaction protects every room/date, quota, audit record and mail message.
async function writeBatch(user, raw, preview = false) {
  if (
    !Array.isArray(raw.bookings) ||
    !raw.bookings.length ||
    raw.bookings.length > 25
  )
    throw new s.BookingError(400, "Supply 1 to 25 bookings");
  const inputs = raw.bookings.map((input) => s.parse(s.bookingSchema, input));
  if (inputs.reduce((n, input) => n + (input.recurrence?.count || 1), 0) > 500)
    throw new s.BookingError(400, "Batch exceeds 500 occurrences");
  return s.transaction(async (conn) => {
    await conn.query(
      "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
    );
    const ids = [...new Set(inputs.map((x) => x.room_id))].sort();
    const meta = await conn.query(
      "SELECT id,area_id FROM booking_rooms WHERE id IN (" +
        ids.map(() => "?").join(",") +
        ") ORDER BY area_id,id",
      ids,
    );
    if (meta.length !== ids.length)
      throw new s.BookingError(404, "Room not found");
    for (const area of [...new Set(meta.map((x) => x.area_id))].sort())
      await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
        area,
      ]);
    for (const id of ids) {
      const room = await s.room(conn, id, true);
      s.requirePermission(await s.permissions(conn, user, room), "book");
      if (ids.length > 1 && !room.policy.allowMultiRoom)
        throw new s.BookingError(
          403,
          "Multiple-room bookings are disabled for this room",
        );
    }
    if (preview) await conn.query("SAVEPOINT booking_preview");
    const results = [],
      issues = [];
    for (let index = 0; index < inputs.length; index++) {
      const input = inputs[index];
      try {
        const result = await s.writeBooking(user, input, null, false, conn);
        const rows = await conn.query(
          "SELECT start_utc_ms,end_utc_ms FROM booking_reservations WHERE id IN (" +
            result.ids.map(() => "?").join(",") +
            ")",
          result.ids,
        );
        results.push({
          ...result,
          room_id: input.room_id,
          occurrences: rows.map((x) => ({
            start: new Date(Number(x.start_utc_ms)).toISOString(),
            end: new Date(Number(x.end_utc_ms)).toISOString(),
          })),
        });
      } catch (e) {
        if (!(e instanceof s.BookingError)) throw e;
        issues.push({
          index,
          room_id: input.room_id,
          message: e.message,
          status: e.status,
          conflicts: e.conflicts || [],
        });
      }
    }
    if (issues.length)
      throw new s.BookingError(
        issues.some((x) => x.status === 403) ? 403 : 409,
        "Batch rejected atomically; no bookings were changed",
        {
          issues,
          conflicts: issues.flatMap((x) =>
            x.conflicts.map((c) => ({ ...c, room_id: x.room_id })),
          ),
        },
      );
    if (preview) await conn.query("ROLLBACK TO SAVEPOINT booking_preview");
    return {
      results,
      ids: preview ? [] : results.flatMap((x) => x.ids),
      occurrences: results.flatMap((x) => x.occurrences),
      conflicts: [],
      preview,
    };
  });
}
async function actionBatch(user, raw) {
  if (
    !["cancel", "approve", "reject", "confirm"].includes(raw.action) ||
    !Array.isArray(raw.items) ||
    !raw.items.length ||
    raw.items.length > 100 ||
    typeof (raw.reason ?? "") !== "string" ||
    String(raw.reason || "").length > 2000
  )
    throw new s.BookingError(
      400,
      "Choose an action and 1 to 100 booking revisions",
    );
  if (
    raw.items.some(
      (item) =>
        !item ||
        typeof item.id !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(item.id) ||
        !Number.isSafeInteger(item.revision) ||
        item.revision < 1,
    ) ||
    new Set(raw.items.map((item) => item.id)).size !== raw.items.length
  )
    throw new s.BookingError(400, "Invalid or duplicate booking revision");
  return s.transaction(async (conn) => {
    await conn.query(
      "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
    );
    const ids = raw.items.map((item) => item.id),
      meta = await conn.query(
        "SELECT b.id,b.room_id,r.area_id FROM booking_reservations b JOIN booking_rooms r ON r.id=b.room_id WHERE b.id IN (" +
          ids.map(() => "?").join(",") +
          ")",
        ids,
      );
    if (meta.length !== ids.length)
      throw new s.BookingError(404, "Booking not found");
    for (const area of [...new Set(meta.map((item) => item.area_id))].sort())
      await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
        area,
      ]);
    for (const room of [...new Set(meta.map((item) => item.room_id))].sort())
      await s.room(conn, room, true);
    for (const item of raw.items)
      await s.actionBooking(
        user,
        item.id,
        raw.action,
        {
          revision: item.revision,
          scope: "occurrence",
          reason: raw.reason || "",
        },
        conn,
      );
    return { count: raw.items.length, action: raw.action };
  });
}
module.exports = { writeBatch, actionBatch };
