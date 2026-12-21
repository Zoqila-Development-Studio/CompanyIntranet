const express = require("express");
const s = require("./service");
const fields = require("./room-field-values");
const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const administrator = (user) => {
  if (user.role !== "admin")
    throw new s.BookingError(
      403,
      "Administrator required to configure room fields",
    );
};
router.get(
  "/room-fields",
  wrap(async (req, res) => {
    administrator(req.user);
    const config = await s.transaction((conn) => fields.configuration(conn));
    res.json({ success: true, data: config });
  }),
);
router.put(
  "/room-fields",
  wrap(async (req, res) => {
    administrator(req.user);
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).some(
        (key) => !["revision", "definitions"].includes(key),
      ) ||
      !Number.isSafeInteger(req.body.revision) ||
      req.body.revision < 1
    )
      throw new s.BookingError(
        400,
        "Supply the reviewed field revision and definitions",
      );
    const next = fields.definitions(req.body.definitions);
    const result = await s.transaction(async (conn) => {
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      const current = await fields.configuration(conn, true);
      if (current.revision !== req.body.revision)
        throw new s.BookingError(
          409,
          "Room field configuration changed; reload before saving",
        );
      if (
        current.definitions.some(
          (old) => !next.some((field) => field.key === old.key),
        )
      )
        throw new s.BookingError(
          409,
          "Retire existing fields instead of deleting their history",
        );
      // All booking/lifecycle writers take the common global lock first. Materialise
      // old defaults before changing definitions, so new defaults affect new rooms
      // without silently replacing existing values.
      const rooms = await conn.query(
        "SELECT id,name,custom_fields FROM booking_rooms ORDER BY id FOR UPDATE",
      );
      const updates = [],
        issues = [];
      for (const room of rooms) {
        try {
          const previous = fields.values(
            current.definitions,
            {},
            s.json(room.custom_fields),
            { allowRetired: true },
          );
          const updated = fields.values(next, {}, previous, {
            allowRetired: true,
          });
          if (
            JSON.stringify(updated) !==
            JSON.stringify(s.json(room.custom_fields))
          )
            updates.push({ id: room.id, values: updated });
        } catch (e) {
          if (!(e instanceof fields.RoomFieldError)) throw e;
          issues.push({ room: room.id, name: room.name, message: e.message });
        }
      }
      if (issues.length)
        throw new s.BookingError(
          409,
          "Existing room values do not fit the proposed fields; no changes were saved",
          { issues: issues.slice(0, 100) },
        );
      for (const update of updates) {
        await conn.query(
          "UPDATE booking_rooms SET custom_fields=? WHERE id=?",
          [JSON.stringify(update.values), update.id],
        );
        await s.audit(
          conn,
          req.user,
          update.id,
          null,
          "room-fields-configured",
          { revision: current.revision + 1 },
        );
      }
      const write = await conn.query(
        "UPDATE booking_room_fields SET definitions=?,revision=revision+1,updated_by=? WHERE id=1 AND revision=?",
        [JSON.stringify(next), req.user.id, current.revision],
      );
      if (!write.affectedRows)
        throw new s.BookingError(
          409,
          "Room field configuration changed; reload before saving",
        );
      return { revision: current.revision + 1, definitions: next };
    });
    res.json({ success: true, data: result });
  }),
);
module.exports = { router };
