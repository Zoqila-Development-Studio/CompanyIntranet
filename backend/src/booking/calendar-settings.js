const express = require("express");
const { randomUUID } = require("node:crypto");
const { DateTime } = require("luxon");
const { z } = require("zod");
const s = require("./service");
const router = express.Router();
const identifier = z.union([z.literal(""), z.string().uuid()]);
const view = z.enum(["day", "week", "month", "year"]);
const optionsSchema = z
  .object({
    defaultView: view.default("day"),
    defaultAreaId: identifier.default(""),
    defaultRoomId: identifier.default(""),
    defaultViewAll: z.boolean().default(true),
    viewAllAlwaysGoToDayView: z.boolean().default(false),
    rememberSelection: z.boolean().default(true),
    weekStartsOn: z.number().int().min(0).max(6).default(0),
    hiddenDays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .default([])
      .transform((x) => [...new Set(x)].sort()),
    yearStartMonth: z.number().int().min(0).max(12).default(1),
    maxSlotsForYearView: z.number().int().min(0).max(172800).default(4),
    showMiniCalendars: z.boolean().default(true),
    miniCalendarsAbove: z.boolean().default(false),
    showWeekNumbers: z.boolean().default(false),
    miniCalendarWeekNumbers: z.boolean().default(false),
    showTimezone: z.boolean().default(false),
    showTimeline: z.boolean().default(true),
    defaultTimesAlongTop: z.boolean().default(false),
    defaultDurationPeriods: z.number().int().min(1).max(21900).default(1),
    forceResolution: z.boolean().default(false),
    newAreaPolicy: s.policySchema
      .default({})
      .refine(
        (policy) => !Object.hasOwn(policy, "timesAlongTop"),
        "Use the dedicated default orientation setting",
      ),
    showSlotEndTime: z.boolean().default(false),
    rowLabelsBothSides: z.boolean().default(false),
    columnLabelsBothEnds: z.boolean().default(false),
    refreshSeconds: z.number().int().min(0).max(2147483).default(0),
  })
  .strict();
const selectionSchema = z
  .object({
    areaId: identifier,
    roomId: identifier,
    view,
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((x) => DateTime.fromISO(x).isValid, "Choose a valid date"),
  })
  .strict();
const prefKey = "booking_calendar_selection";
async function configuration(conn, lock = false) {
  const rows = await conn.query(
    "SELECT payload,revision FROM booking_calendar_settings WHERE id=1" +
      (lock ? " FOR UPDATE" : ""),
  );
  if (!rows.length)
    throw new s.BookingError(503, "Calendar settings are not installed");
  return {
    ...s.parse(optionsSchema, s.json(rows[0].payload)),
    revision: rows[0].revision,
  };
}
async function allowedRooms(conn, user, areaId, roomId) {
  if (!areaId && !roomId) return [];
  const candidates = await conn.query(
    "SELECT r.id FROM booking_rooms r JOIN booking_areas a ON a.id=r.area_id WHERE r.active=TRUE AND a.active=TRUE AND (r.area_id=? OR r.id=?) ORDER BY r.id",
    [areaId, roomId],
  );
  const permitted = [];
  for (const candidate of candidates) {
    const r = await s.room(conn, candidate.id);
    const permissions = await s.permissions(conn, user, r);
    if (permissions.availability) permitted.push({ ...r, permissions });
  }
  return permitted;
}
function permittedSelection(raw, rooms) {
  const parsed = selectionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const value = { ...parsed.data },
    room = rooms.find((r) => r.id === value.roomId);
  if (!rooms.some((r) => r.area_id === value.areaId)) value.areaId = "";
  if (!room || (value.areaId && room.area_id !== value.areaId))
    value.roomId = "";
  if (value.roomId && !value.areaId) value.areaId = room.area_id;
  return {
    ...value,
    ...(value.areaId !== parsed.data.areaId ||
    value.roomId !== parsed.data.roomId
      ? { locationChanged: true }
      : {}),
  };
}
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const administrator = (user) => {
  if (user.role !== "admin")
    throw new s.BookingError(
      403,
      "Administrator required to configure calendars",
    );
};
router.get(
  "/calendar/settings",
  wrap(async (req, res) => {
    const data = await s.transaction(async (conn) => {
      const config = await configuration(conn),
        rooms = await allowedRooms(
          conn,
          req.user,
          config.defaultAreaId,
          config.defaultRoomId,
        );
      if (!rooms.some((r) => r.area_id === config.defaultAreaId))
        config.defaultAreaId = "";
      if (
        !rooms.some(
          (r) =>
            r.id === config.defaultRoomId &&
            (!config.defaultAreaId || r.area_id === config.defaultAreaId),
        )
      )
        config.defaultRoomId = "";
      return config;
    });
    res.json({ success: true, data });
  }),
);
router.get(
  "/calendar/configuration",
  wrap(async (req, res) => {
    administrator(req.user);
    res.json({ success: true, data: await s.transaction(configuration) });
  }),
);
router.put(
  "/calendar/configuration",
  wrap(async (req, res) => {
    administrator(req.user);
    const { revision, options } = s.parse(
      z
        .object({
          revision: z.number().int().positive(),
          options: optionsSchema,
        })
        .strict(),
      req.body,
    );
    const saved = await s.transaction(async (conn) => {
      // Validation-affecting settings and room writers share this first lock.
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      const current = await configuration(conn, true);
      if (current.revision !== revision)
        throw new s.BookingError(
          409,
          "Calendar settings changed. Reload before saving; your draft is still available.",
        );
      if (options.forceResolution) {
        s.effectivePolicy({ ...s.defaults, ...options.newAreaPolicy }, options);
        const areas = await conn.query(
          "SELECT id,policy FROM booking_areas ORDER BY id",
        );
        for (const area of areas) {
          const policy = { ...s.defaults, ...s.json(area.policy) };
          s.effectivePolicy(policy, options);
          const rooms = await conn.query(
            "SELECT policy FROM booking_rooms WHERE area_id=? ORDER BY id",
            [area.id],
          );
          for (const room of rooms)
            s.effectivePolicy({ ...policy, ...s.json(room.policy) }, options);
        }
      }
      if (options.defaultAreaId) {
        const rows = await conn.query(
          "SELECT id FROM booking_areas WHERE id=?",
          [options.defaultAreaId],
        );
        if (!rows.length)
          throw new s.BookingError(400, "Default area does not exist");
      }
      if (options.defaultRoomId) {
        const rows = await conn.query(
          "SELECT area_id FROM booking_rooms WHERE id=?",
          [options.defaultRoomId],
        );
        if (
          !rows.length ||
          (options.defaultAreaId && rows[0].area_id !== options.defaultAreaId)
        )
          throw new s.BookingError(
            400,
            "Default room must belong to the selected area",
          );
      }
      await conn.query(
        "UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",
        [JSON.stringify(options)],
      );
      await conn.query(
        "INSERT INTO booking_calendar_settings_audit(id,actor_id,revision,payload) VALUES(?,?,?,?)",
        [randomUUID(), req.user.id, revision + 1, JSON.stringify(options)],
      );
      return { ...options, revision: revision + 1 };
    });
    res.json({ success: true, data: saved });
  }),
);
router.get(
  "/calendar/selection",
  wrap(async (req, res) => {
    const data = await s.transaction(async (conn) => {
      if (!(await configuration(conn)).rememberSelection) return null;
      const rows = await conn.query(
        "SELECT pref_value FROM user_preferences WHERE user_id=? AND pref_key=?",
        [req.user.id, prefKey],
      );
      if (!rows.length) return null;
      let saved;
      try {
        saved = JSON.parse(rows[0].pref_value);
      } catch {
        return null;
      }
      const validated = selectionSchema.safeParse(saved);
      if (!validated.success) return null;
      saved = validated.data;
      return permittedSelection(
        saved,
        await allowedRooms(conn, req.user, saved?.areaId, saved?.roomId),
      );
    });
    res.json({ success: true, data });
  }),
);
router.put(
  "/calendar/selection",
  wrap(async (req, res) => {
    const selection = s.parse(selectionSchema, req.body);
    const data = await s.transaction(async (conn) => {
      if (!(await configuration(conn)).rememberSelection)
        throw new s.BookingError(
          403,
          "Remembering calendar choices is disabled",
        );
      const permitted = permittedSelection(
        selection,
        await allowedRooms(conn, req.user, selection.areaId, selection.roomId),
      );
      if (
        permitted.areaId !== selection.areaId ||
        permitted.roomId !== selection.roomId
      )
        throw new s.BookingError(
          403,
          "Choose an area and room you can currently view",
        );
      await conn.query(
        "INSERT INTO user_preferences(user_id,pref_key,pref_value) VALUES(?,?,?) ON DUPLICATE KEY UPDATE pref_value=VALUES(pref_value)",
        [req.user.id, prefKey, JSON.stringify(selection)],
      );
      return selection;
    });
    res.json({ success: true, data });
  }),
);
router.delete(
  "/calendar/selection",
  wrap(async (req, res) => {
    await s.transaction((conn) =>
      conn.query(
        "DELETE FROM user_preferences WHERE user_id=? AND pref_key=?",
        [req.user.id, prefKey],
      ),
    );
    res.json({ success: true, data: null });
  }),
);
module.exports = {
  router,
  optionsSchema,
  selectionSchema,
  configuration,
  permittedSelection,
};
