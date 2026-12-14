const express = require("express");
const s = require("./service");
const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);

// No date horizon: availability changes must review all future reservations,
// including recurring dates several years away and reservations already underway.
async function futureReservations(conn, id, area = false) {
  const rows = await conn.query(
    `SELECT b.id,b.room_id,b.title,b.status,b.kind,b.start_utc_ms,b.end_utc_ms,r.name room_name,a.timezone,r.policy room_policy,a.policy area_policy
    FROM booking_reservations b JOIN booking_rooms r ON r.id=b.room_id JOIN booking_areas a ON a.id=r.area_id
    WHERE ${area ? "a.id" : "r.id"}=? AND b.end_utc_ms>? AND b.status IN ('approved','pending') ORDER BY b.start_utc_ms,b.id`,
    [id, Date.now()],
  );
  return rows.map(
    ({ start_utc_ms, end_utc_ms, room_policy, area_policy, ...row }) => ({
      ...row,
      start: new Date(Number(start_utc_ms)).toISOString(),
      end: new Date(Number(end_utc_ms)).toISOString(),
      ...require("./periods").metadata(
        {
          timezone: row.timezone,
          policy: {
            ...s.defaults,
            ...s.json(area_policy),
            ...s.json(room_policy),
          },
        },
        Number(start_utc_ms),
        Number(end_utc_ms),
      ),
    }),
  );
}
router.get(
  "/areas/:id/future",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    res.json({
      success: true,
      data: await s.transaction(async (conn) => {
        const rows = await conn.query(
          "SELECT id FROM booking_areas WHERE id=?",
          [req.params.id],
        );
        if (!rows.length) throw new s.BookingError(404, "Area not found");
        return futureReservations(conn, req.params.id, true);
      }),
    });
  }),
);
for (const type of ["rooms", "areas"])
  router.delete(
    "/" + type + "/:id",
    wrap(async (req, res) => {
      if (type === "areas" && req.user.role !== "admin")
        throw new s.BookingError(403, "Administrator required");
      await s.transaction(async (conn) => {
        // Match reservation/import/metadata lock order. Creation and deletion cannot
        // race through an empty-entity check or leave an orphan reservation.
        await conn.query(
          "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
        );
        const table = type === "areas" ? "booking_areas" : "booking_rooms";
        const found = await conn.query(
          "SELECT * FROM " + table + " WHERE id=?",
          [req.params.id],
        );
        if (!found.length)
          throw new s.BookingError(
            404,
            type === "areas" ? "Area not found" : "Room not found",
          );
        const entity = found[0];
        await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
          type === "areas" ? entity.id : entity.area_id,
        ]);
        if (type === "rooms") {
          const room = await s.room(conn, entity.id, true);
          s.requirePermission(
            await s.permissions(conn, req.user, room),
            "manage",
          );
        }
        if (req.body?.confirm_name !== entity.name)
          throw new s.BookingError(
            400,
            "Confirm the current name before deleting",
          );
        if (type === "areas") {
          const rooms = await conn.query(
            "SELECT id,name FROM booking_rooms WHERE area_id=? ORDER BY id FOR UPDATE",
            [entity.id],
          );
          if (rooms.length)
            throw new s.BookingError(
              409,
              "Move or remove every room before deleting this area. Deactivation preserves its history.",
              { rooms },
            );
        } else {
          const history = await conn.query(
            "SELECT id FROM booking_reservations WHERE room_id=? LIMIT 1",
            [entity.id],
          );
          if (history.length)
            throw new s.BookingError(
              409,
              "This room has booking history. Deactivate it to preserve reservations.",
            );
          await conn.query("DELETE FROM booking_devices WHERE room_id=?", [
            entity.id,
          ]);
          await conn.query(
            "DELETE FROM booking_calendar_tokens WHERE room_id=?",
            [entity.id],
          );
          await conn.query("DELETE FROM booking_ical_sources WHERE room_id=?", [
            entity.id,
          ]);
          await s.audit(conn, req.user, entity.id, null, "room-deleted", {
            name: entity.name,
            area_id: entity.area_id,
          });
        }
        await conn.query(
          "DELETE FROM booking_grants WHERE scope_type=? AND scope_id=?",
          [type === "areas" ? "area" : "room", entity.id],
        );
        await conn.query("DELETE FROM " + table + " WHERE id=?", [entity.id]);
      });
      res.json({ success: true, data: { id: req.params.id, deleted: true } });
    }),
  );
module.exports = { router, futureReservations };
