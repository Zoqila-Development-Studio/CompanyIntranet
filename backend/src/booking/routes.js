const express = require("express");
const { randomUUID, randomBytes, createHash } = require("crypto");
const path = require("path");
const { DateTime } = require("luxon");
const { verifyToken } = require("../middleware/auth");
const { query } = require("../database/connection");
const s = require("./service");
const roomFields = require("./room-field-values");
const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const hash = (text) => createHash("sha256").update(text).digest("hex");
const ok = (res, data) => res.json({ success: true, data });
const bool = (x) => !!Number(x);
const safeRoom = (r) => ({
  ...r,
  active: bool(r.active),
  restricted: bool(r.restricted),
  area_active: bool(r.area_active),
  area_restricted: bool(r.area_restricted),
});
async function listedRooms(conn, req) {
  const includeInactive = req.query.include_inactive;
  if (
    includeInactive !== undefined &&
    !["true", "false"].includes(includeInactive)
  )
    throw new s.BookingError(400, "include_inactive must be true or false");
  return (await s.listRooms(conn, req.user)).filter(
    (r) =>
      includeInactive === "true" ||
      r.permissions.manage ||
      (bool(r.active) && bool(r.area_active)),
  );
}
async function status(conn, r) {
  const now = Date.now(),
    start = DateTime.fromMillis(now, { zone: r.timezone })
      .startOf("day")
      .toMillis(),
    end = DateTime.fromMillis(now, { zone: r.timezone })
      .plus({ days: 1 })
      .startOf("day")
      .toMillis();
  let rows = await conn.query(
    `SELECT start_utc_ms,end_utc_ms,kind FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') AND start_utc_ms<? AND end_utc_ms>? ORDER BY start_utc_ms`,
    [r.id, end, start - (r.policy.periods.length ? 86400000 : 0)],
  );
  let periodWindows;
  if (require("./periods").untimed(r.policy)) {
    const p = require("./periods"),
      date = DateTime.fromMillis(now, { zone: r.timezone }).toISODate(),
      units = p.windows(r.policy, date, r.timezone);
    return {
      room: r.name,
      timezone: r.timezone,
      verified_at: new Date(now).toISOString(),
      valid_until: new Date(now + 45000).toISOString(),
      status: "Unknown",
      period_mode: "untimed",
      status_reason:
        "Configure period clock times to verify current and next availability.",
      next: null,
      blocks: rows
        .filter(
          (row) =>
            Number(row.start_utc_ms) < units.at(-1).end.toMillis() &&
            Number(row.end_utc_ms) > units[0].start.toMillis(),
        )
        .map((row) => {
          const info = p.metadata(
            r,
            Math.max(Number(row.start_utc_ms), units[0].start.toMillis()),
            Math.min(Number(row.end_utc_ms), units.at(-1).end.toMillis()),
          );
          return {
            period_start: info.period_start || "Reserved period",
            period_end: info.period_end || "Mapping requires review",
          };
        }),
    };
  }
  if (r.policy.periods.length) {
    const p = require("./periods"),
      day = DateTime.fromMillis(now, { zone: r.timezone }).startOf("day");
    const future = await conn.query(
      "SELECT start_utc_ms,end_utc_ms,kind FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') AND start_utc_ms>=? ORDER BY start_utc_ms LIMIT 1",
      [r.id, end],
    );
    try {
      rows = p.clockBlocks(
        r,
        [...rows, ...future],
        [-1, 0, 1].map((delta) => day.plus({ days: delta }).toISODate()),
      );
    } catch {
      throw new s.BookingError(
        409,
        "A reservation's period mapping must be reviewed before verifying live wall status",
      );
    }
    periodWindows = p.realWindows(r.policy, day.toISODate(), r.timezone);
    const previous = p.realWindows(
      r.policy,
      day.minus({ days: 1 }).toISODate(),
      r.timezone,
    );
    if (
      now < periodWindows[0].start.toMillis() &&
      now < previous.at(-1).end.toMillis()
    )
      periodWindows = previous;
  }
  const blocks = rows
    .filter((x) => Number(x.start_utc_ms) < end && Number(x.end_utc_ms) > start)
    .map((x) => ({
      start: new Date(Number(x.start_utc_ms)).toISOString(),
      end: new Date(Number(x.end_utc_ms)).toISOString(),
    }));
  const current = rows.find(
    (x) => Number(x.start_utc_ms) <= now && Number(x.end_utc_ms) > now,
  );
  const upcoming = r.policy.periods.length
    ? rows.filter((x) => Number(x.start_utc_ms) > now).slice(0, 1)
    : await conn.query(
        "SELECT start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') AND start_utc_ms>? ORDER BY start_utc_ms LIMIT 1",
        [r.id, now],
      );
  const window = periodWindows
    ? { start: periodWindows[0].start, end: periodWindows.at(-1).end }
    : s.operatingWindow(now, r);
  const closed =
    !r.active ||
    !r.area_active ||
    !r.policy.weekdays.includes(window.start.weekday % 7) ||
    r.policy.holidays.includes(window.start.toISODate()) ||
    now < window.start.toMillis() ||
    now >= window.end.toMillis() ||
    (periodWindows &&
      !periodWindows.some(
        (p) => p.start.toMillis() <= now && p.end.toMillis() > now,
      )) ||
    current?.kind === "maintenance";
  const transitions = rows
    .flatMap((x) => [Number(x.start_utc_ms), Number(x.end_utc_ms)])
    .filter((t) => t > now);
  const validUntil = Math.min(
    now + 45000,
    ...transitions,
    ...[window.start.toMillis(), window.end.toMillis()].filter((t) => t > now),
    ...(periodWindows || [])
      .flatMap((p) => [p.start.toMillis(), p.end.toMillis()])
      .filter((t) => t > now),
  );
  return {
    room: r.name,
    timezone: r.timezone,
    verified_at: new Date(now).toISOString(),
    valid_until: new Date(validUntil).toISOString(),
    status: closed ? "Closed" : current ? "Busy" : "Available",
    next: upcoming.length
      ? {
          start: new Date(Number(upcoming[0].start_utc_ms)).toISOString(),
          end: new Date(Number(upcoming[0].end_utc_ms)).toISOString(),
        }
      : null,
    blocks,
  };
}

// Device credentials are intentionally separate from employee authentication.
router.post(
  "/display/:room/pair",
  wrap(async (req, res) => {
    const code = String(req.body.code || "");
    if (code.length < 8 || code.length > 100)
      throw new s.BookingError(400, "Invalid pairing code");
    const credential = randomBytes(32).toString("base64url");
    await s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.room, true);
      if (!r.active || !r.area_active)
        throw new s.BookingError(403, "Display unavailable");
      const devices = await conn.query(
        "SELECT id FROM booking_devices WHERE room_id=? AND pairing_hash=? AND pairing_expires>? AND revoked=FALSE FOR UPDATE",
        [r.id, hash(code), Date.now()],
      );
      if (!devices.length)
        throw new s.BookingError(403, "Pairing code expired or invalid");
      await conn.query(
        "UPDATE booking_devices SET credential_hash=?,pairing_hash=NULL,pairing_expires=NULL WHERE id=?",
        [hash(credential), devices[0].id],
      );
    });
    res.cookie("room_device_" + req.params.room, credential, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      maxAge: 365 * 86400000,
      path: "/api/booking/display/" + req.params.room,
    });
    ok(res, { paired: true });
  }),
);
router.get(
  "/display/:room/status",
  wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const key = "room_device_" + req.params.room;
    const raw = (req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(key + "="));
    const token = raw ? decodeURIComponent(raw.slice(key.length + 1)) : "";
    if (!token) throw new s.BookingError(401, "Pair this display");
    await s.transaction(async (conn) => {
      const devices = await conn.query(
        "SELECT id FROM booking_devices WHERE room_id=? AND credential_hash=? AND revoked=FALSE",
        [req.params.room, hash(token)],
      );
      if (!devices.length)
        throw new s.BookingError(401, "Display credential revoked. Pair again");
      const r = await s.room(conn, req.params.room);
      await conn.query("UPDATE booking_devices SET last_seen=? WHERE id=?", [
        Date.now(),
        devices[0].id,
      ]);
      ok(res, {
        ...(await status(conn, r)),
        verification: String(req.query.request || "").slice(0, 100),
      });
    });
  }),
);
router.get(
  "/calendar/:credential.ics",
  wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const tokens = await query(
      "SELECT t.*,u.status,u.role,u.id user_id FROM booking_calendar_tokens t JOIN users u ON u.id=t.owner_id WHERE t.credential_hash=? AND t.revoked=FALSE",
      [hash(req.params.credential)],
    );
    if (!tokens.length || tokens[0].status !== "active")
      throw new s.BookingError(
        401,
        "Calendar subscription revoked or account inactive",
      );
    const token = tokens[0];
    const rows = await s.transaction((conn) =>
      require("./reports").calendarRows(
        conn,
        { id: token.user_id, role: token.role },
        {
          room: token.room_id || undefined,
          include_history: "true",
          start: new Date(Date.now() - 7 * 86400000).toISOString(),
          end: new Date(Date.now() + 358 * 86400000).toISOString(),
        },
      ),
    );
    const content = require("./reports").ical(rows);
    res.type("text/calendar").send(content);
  }),
);
router.use(verifyToken);
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get(
  "/global-policy",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    const rows = await query(
      "SELECT policy FROM booking_global_policy WHERE id=1",
    );
    ok(res, rows.length ? s.json(rows[0].policy) : {});
  }),
);
router.put(
  "/global-policy",
  wrap(async (req, res) => {
    if (req.user.role !== "admin")
      throw new s.BookingError(403, "Administrator required");
    if (Object.hasOwn(req.body, "timesAlongTop"))
      throw new s.BookingError(
        400,
        "Configure calendar orientation on the site / area",
      );
    const policy = s.parse(s.policySchema, req.body);
    await s.transaction((conn) =>
      conn.query("UPDATE booking_global_policy SET policy=? WHERE id=1", [
        JSON.stringify(policy),
      ]),
    );
    ok(res, { saved: true });
  }),
);
router.get(
  "/subscriptions",
  wrap(async (req, res) =>
    ok(
      res,
      await query(
        "SELECT id,room_id,revoked FROM booking_calendar_tokens WHERE owner_id=?",
        [req.user.id],
      ),
    ),
  ),
);
router.post(
  "/subscriptions",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const roomId = req.body.room_id || null;
      if (roomId)
        s.requirePermission(
          await s.permissions(conn, req.user, await s.room(conn, roomId)),
          "availability",
        );
      const id = randomUUID(),
        credential = randomBytes(32).toString("base64url");
      await conn.query(
        "INSERT INTO booking_calendar_tokens (id,owner_id,room_id,credential_hash) VALUES (?,?,?,?)",
        [id, req.user.id, roomId, hash(credential)],
      );
      ok(res, { id, path: "/api/booking/calendar/" + credential + ".ics" });
    }),
  ),
);
router.delete(
  "/subscriptions/:id",
  wrap(async (req, res) => {
    const result = await query(
      "UPDATE booking_calendar_tokens SET revoked=TRUE WHERE id=? AND owner_id=?",
      [req.params.id, req.user.id],
    );
    if (!result.affectedRows)
      throw new s.BookingError(404, "Subscription not found");
    ok(res, { revoked: true });
  }),
);
router.get(
  "/rooms",
  wrap(async (req, res) =>
    s.transaction(async (conn) =>
      ok(res, (await listedRooms(conn, req)).map(safeRoom)),
    ),
  ),
);
router.get(
  "/areas",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const areas = await conn.query(
        "SELECT * FROM booking_areas ORDER BY site,sort_key,name,id",
      );
      const visible = new Set(
        (await listedRooms(conn, req)).map((r) => r.area_id),
      );
      ok(
        res,
        areas
          .filter((a) => req.user.role === "admin" || visible.has(a.id))
          .map((a) => ({
            ...a,
            active: bool(a.active),
            restricted: bool(a.restricted),
            policy: s.json(a.policy),
            admin_emails: s.json(a.admin_emails || "[]"),
          })),
      );
    }),
  ),
);
router.get(
  "/directory",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const rooms = await s.listRooms(conn, req.user);
      if (req.user.role !== "admin" && !rooms.some((r) => r.permissions.manage))
        throw new s.BookingError(403, "Room management required");
      ok(res, {
        users: await conn.query(
          "SELECT id,name,email FROM users WHERE status='active'",
        ),
        groups: await conn.query("SELECT id,name FROM `groups`"),
      });
    }),
  ),
);
for (const type of ["areas", "rooms"])
  for (const method of ["post", "put"])
    router[method](
      "/" + type + (method === "put" ? "/:id" : ""),
      wrap(async (req, res) => {
        const raw = { ...req.body };
        const ack = raw.ack_future;
        delete raw.ack_future;
        const remap =
          raw.period_remap === undefined
            ? undefined
            : s.parse(
                require("./period-remap").approvalSchema,
                raw.period_remap,
              );
        delete raw.period_remap;
        if (remap && method !== "put")
          throw new s.BookingError(
            400,
            "Period remapping requires an existing area or room",
          );
        const data = s.parse(s.metadataSchema, raw);
        if (
          type === "rooms" &&
          Object.hasOwn(raw.policy || {}, "timesAlongTop")
        )
          throw new s.BookingError(
            400,
            "Configure calendar orientation on the site / area",
          );
        if (
          type === "areas" &&
          (data.description !== undefined ||
            data.custom_fields !== undefined ||
            data.room_fields_revision !== undefined)
        )
          throw new s.BookingError(
            400,
            "Descriptions and custom room fields apply to rooms",
          );
        const id = req.params.id || randomUUID();
        const supplied = (key, fallback) =>
          Object.hasOwn(raw, key) ? data[key] : fallback;
        await s.transaction(async (conn) => {
          const remapPlans = [];
          await conn.query(
            "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
          );
          if (type === "areas") {
            if (req.user.role !== "admin")
              throw new s.BookingError(403, "Administrator required");
            if (method === "post") {
              const defaults =
                await require("./calendar-settings").configuration(conn);
              data.policy = {
                ...defaults.newAreaPolicy,
                timesAlongTop: defaults.defaultTimesAlongTop,
                ...data.policy,
              };
            }
            const old =
              method === "put"
                ? await conn.query(
                    "SELECT * FROM booking_areas WHERE id=? FOR UPDATE",
                    [id],
                  )
                : [];
            if (method === "put" && !old.length)
              throw new s.BookingError(404, "Area not found");
            const zone =
              data.timezone ?? old[0]?.timezone ?? "Africa/Johannesburg";
            const site = data.site ?? old[0]?.site;
            if (!DateTime.now().setZone(zone).isValid)
              throw new s.BookingError(400, "Invalid IANA timezone");
            if (!site) throw new s.BookingError(400, "Site required");
            await s.resolvePolicy(conn, {
              ...s.defaults,
              ...supplied(
                "policy",
                old[0] ? s.json(old[0].policy) : data.policy,
              ),
            });
            if (method === "put") {
              const rooms = await conn.query(
                "SELECT id FROM booking_rooms WHERE area_id=? ORDER BY id FOR UPDATE",
                [id],
              );
              for (const room of rooms) {
                const previous = await s.room(conn, room.id);
                remapPlans.push(
                  await require("./period-remap").authorize(
                    conn,
                    previous,
                    {
                      ...previous,
                      timezone: zone,
                      policy: await s.resolvePolicy(conn, {
                        ...s.defaults,
                        ...supplied("policy", s.json(old[0].policy)),
                        ...previous.room_policy,
                      }),
                    },
                    remap,
                  ),
                );
              }
              const future = await require("./lifecycle").futureReservations(
                conn,
                id,
                true,
              );
              if (
                future.length &&
                JSON.stringify(future.map((x) => x.id).sort()) !==
                  JSON.stringify(Array.isArray(ack) ? ack.slice().sort() : [])
              )
                throw new s.BookingError(
                  409,
                  "Review future bookings before changing area availability",
                  { future },
                );
              await conn.query(
                "UPDATE booking_areas SET name=?,site=?,timezone=?,active=?,restricted=?,policy=?,sort_key=?,admin_emails=? WHERE id=?",
                [
                  data.name,
                  site,
                  zone,
                  supplied("active", bool(old[0].active)),
                  supplied("restricted", bool(old[0].restricted)),
                  JSON.stringify(supplied("policy", s.json(old[0].policy))),
                  data.sort_key ?? old[0].sort_key,
                  JSON.stringify(
                    data.admin_emails ?? s.json(old[0].admin_emails),
                  ),
                  id,
                ],
              );
            } else
              await conn.query(
                "INSERT INTO booking_areas (id,name,site,timezone,active,restricted,policy,sort_key,admin_emails) VALUES (?,?,?,?,?,?,?,?,?)",
                [
                  id,
                  data.name,
                  site,
                  zone,
                  data.active,
                  data.restricted,
                  JSON.stringify(data.policy),
                  data.sort_key ?? "",
                  JSON.stringify(data.admin_emails ?? []),
                ],
              );
          } else {
            if (method === "post" && req.user.role !== "admin")
              throw new s.BookingError(403, "Administrator required");
            const old =
              method === "put"
                ? await conn.query(
                    "SELECT area_id FROM booking_rooms WHERE id=?",
                    [id],
                  )
                : [];
            if (method === "put" && !old.length)
              throw new s.BookingError(404, "Room not found");
            const destination = data.area_id || old[0]?.area_id;
            if (!destination) throw new s.BookingError(400, "Area required");
            const areaIds = [
              ...new Set([destination, ...old.map((r) => r.area_id)]),
            ].sort();
            const lockedAreas = await conn.query(
              `SELECT id FROM booking_areas WHERE id IN (${areaIds.map(() => "?").join(",")}) ORDER BY id FOR UPDATE`,
              areaIds,
            );
            if (lockedAreas.length !== areaIds.length)
              throw new s.BookingError(404, "Area not found");
            // The area/global locks serialize case-insensitive duplicate checks,
            // including two concurrent creations and moves into the same area.
            const ensureName = async () => {
              const duplicate = await conn.query(
                "SELECT id FROM booking_rooms WHERE area_id=? AND name=? AND id<>?",
                [destination, data.name, id],
              );
              if (duplicate.length)
                throw new s.BookingError(
                  409,
                  "A room with this name already exists in the destination area",
                );
            };
            if (method === "put") {
              const r = await s.room(conn, id, true);
              s.requirePermission(
                await s.permissions(conn, req.user, r),
                "manage",
              );
              if (destination !== r.area_id && req.user.role !== "admin")
                throw new s.BookingError(
                  403,
                  "Administrator required to move rooms between areas",
                );
              await ensureName();
              const target = await conn.query(
                "SELECT timezone,policy FROM booking_areas WHERE id=?",
                [destination],
              );
              remapPlans.push(
                await require("./period-remap").authorize(
                  conn,
                  r,
                  {
                    ...r,
                    area_id: destination,
                    timezone: target[0].timezone,
                    policy: await s.resolvePolicy(conn, {
                      ...s.defaults,
                      ...s.json(target[0].policy),
                      ...supplied("policy", r.room_policy),
                    }),
                  },
                  remap,
                ),
              );
              const future = await require("./lifecycle").futureReservations(
                conn,
                id,
              );
              if (
                future.length &&
                JSON.stringify(future.map((x) => x.id).sort()) !==
                  JSON.stringify(Array.isArray(ack) ? ack.slice().sort() : [])
              )
                throw new s.BookingError(
                  409,
                  "Review future bookings before changing room availability",
                  { future },
                );
              const customFields = roomFields.update(
                await roomFields.configuration(conn),
                data.custom_fields,
                r.custom_fields,
                data.room_fields_revision,
              );
              await conn.query(
                "UPDATE booking_rooms SET area_id=?,name=?,capacity=?,equipment=?,active=?,restricted=?,policy=?,sort_key=?,admin_emails=?,description=?,custom_fields=? WHERE id=?",
                [
                  destination,
                  data.name,
                  supplied("capacity", r.capacity),
                  JSON.stringify(supplied("equipment", r.equipment)),
                  supplied("active", bool(r.active)),
                  supplied("restricted", bool(r.restricted)),
                  JSON.stringify(supplied("policy", r.room_policy)),
                  data.sort_key ?? r.sort_key,
                  JSON.stringify(data.admin_emails ?? r.admin_emails),
                  data.description ?? r.description,
                  JSON.stringify(customFields),
                  id,
                ],
              );
              if (destination !== r.area_id)
                await s.audit(conn, req.user, id, null, "room-moved", {
                  from_area: r.area_id,
                  to_area: destination,
                  previous_timezone: r.timezone,
                  preserved_utc: true,
                });
            } else {
              if (req.user.role !== "admin")
                throw new s.BookingError(403, "Administrator required");
              if (!data.area_id) throw new s.BookingError(400, "Area required");
              const [parent] = await conn.query(
                "SELECT policy FROM booking_areas WHERE id=?",
                [destination],
              );
              await s.resolvePolicy(conn, {
                ...s.defaults,
                ...s.json(parent.policy),
                ...data.policy,
              });
              await ensureName();
              const customFields = roomFields.update(
                await roomFields.configuration(conn),
                data.custom_fields,
                {},
                data.room_fields_revision,
              );
              await conn.query(
                "INSERT INTO booking_rooms (id,area_id,name,capacity,equipment,active,restricted,policy,sort_key,admin_emails,description,custom_fields) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                [
                  id,
                  destination,
                  data.name,
                  data.capacity,
                  JSON.stringify(data.equipment),
                  data.active,
                  data.restricted,
                  JSON.stringify(data.policy),
                  data.sort_key ?? "",
                  JSON.stringify(data.admin_emails ?? []),
                  data.description ?? "",
                  JSON.stringify(customFields),
                ],
              );
            }
            await s.audit(
              conn,
              req.user,
              id,
              null,
              method === "post" ? "room-created" : "room-updated",
            );
          }
          if (
            remap?.rooms.some(
              (selection) =>
                !remapPlans.some((plan) => plan?.room_id === selection.room_id),
            )
          )
            throw new s.BookingError(
              400,
              "Period remap contains an unaffected room",
            );
          await require("./period-remap").apply(conn, req.user, remapPlans);
        });
        ok(res, { id });
      }),
    );
router.get(
  "/rooms/:id/future",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      ok(res, await require("./lifecycle").futureReservations(conn, r.id));
    }),
  ),
);
router.get(
  "/rooms/:id/grants",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      ok(
        res,
        await conn.query(
          "SELECT * FROM booking_grants WHERE (scope_type='room' AND scope_id=?) OR (scope_type='area' AND scope_id=?)",
          [r.id, r.area_id],
        ),
      );
    }),
  ),
);
router.put(
  "/rooms/:id/grants",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id, true);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      const scope = req.body.scope || "room";
      if (
        !["room", "area"].includes(scope) ||
        (scope === "area" && req.user.role !== "admin")
      )
        throw new s.BookingError(403, "Invalid grant scope");
      const grants = req.body.grants;
      if (!Array.isArray(grants) || grants.length > 500)
        throw new s.BookingError(400, "Invalid grants");
      for (const g of grants) {
        if (
          !["user", "group"].includes(g.subject_type) ||
          !["availability", "details", "book", "approve", "manage"].includes(
            g.permission,
          )
        )
          throw new s.BookingError(400, "Invalid grant");
        const exists = await conn.query(
          g.subject_type === "user"
            ? "SELECT id FROM users WHERE id=?"
            : "SELECT id FROM `groups` WHERE id=?",
          [g.subject_id],
        );
        if (!exists.length)
          throw new s.BookingError(400, "Grant subject not found");
      }
      const scopeId = scope === "room" ? r.id : r.area_id;
      await conn.query(
        "DELETE FROM booking_grants WHERE scope_type=? AND scope_id=?",
        [scope, scopeId],
      );
      for (const g of grants)
        await conn.query(
          "INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,?,?,?,?,?)",
          [
            randomUUID(),
            scope,
            scopeId,
            g.subject_type,
            g.subject_id,
            g.permission,
          ],
        );
      await s.audit(conn, req.user, r.id, null, "grants-updated", {
        scope,
        grants,
      });
      ok(res, { saved: true });
    }),
  ),
);
router.get(
  "/reservations",
  wrap(async (req, res) =>
    s.transaction(async (conn) =>
      ok(res, await s.listBookings(conn, req.user, req.query)),
    ),
  ),
);
router.get(
  "/reservations/:id",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const rows = await conn.query(
        "SELECT b.*,u.name owner_name,u.email owner_email,UNIX_TIMESTAMP(b.created_at)*1000 created_utc_ms FROM booking_reservations b LEFT JOIN users u ON u.id=b.owner_id WHERE b.id=?",
        [req.params.id],
      );
      if (!rows.length) throw new s.BookingError(404, "Booking not found");
      const row = rows[0],
        r = await s.room(conn, row.room_id),
        p = await s.permissions(conn, req.user, r);
      s.requirePermission(p, "availability");
      const value = s.redacted(row, p, req.user, r);
      if (value.notes !== undefined)
        value.approval_messages = await conn.query(
          "SELECT m.id,m.kind,m.body,m.created_ms,u.name author FROM booking_approval_messages m JOIN users u ON u.id=m.author_id WHERE m.reservation_id=? ORDER BY m.created_ms DESC,m.id LIMIT 100",
          [row.id],
        );
      if (value.can_edit && row.series_id) {
        const series = await conn.query(
          "SELECT rule FROM booking_series WHERE id=?",
          [row.series_id],
        );
        const stored = series.length ? s.json(series[0].rule) : {},
          pattern = Object.fromEntries(
            [
              "frequency",
              "overflow",
              "interval",
              "count",
              "weekdays",
              "monthDay",
              "nthWeekday",
              "until",
              "exceptions",
            ]
              .filter((key) => stored[key] !== undefined)
              .map((key) => [key, stored[key]]),
          );
        if (pattern.frequency && !pattern.overflow)
          pattern.overflow = stored.source === "mrbs" ? "clamp" : "skip";
        value.recurrence = Object.keys(pattern).length ? pattern : null;
        const members = await conn.query(
          "SELECT id,revision,room_id,owner_id,status,start_utc_ms,end_utc_ms FROM booking_reservations WHERE series_id=? AND status IN ('approved','pending')",
          [row.series_id],
        );
        value.series_revision = s.seriesRevision(members);
        value.can_edit_series =
          members.every((item) => item.room_id === r.id) &&
          new Set(members.map((item) => item.owner_id)).size <= 1 &&
          (p.manage ||
            members.every(
              (item) =>
                item.owner_id === req.user.id &&
                s.withinChangeWindow(item, r) &&
                !(r.policy.approvedImmutable && item.status === "approved"),
            ));
        if (!value.can_edit_series && !p.manage) value.recurrence = null;
        const starts = await conn.query(
          "SELECT MIN(start_utc_ms) first_start FROM booking_reservations WHERE series_id=? AND room_id=?",
          [row.series_id, r.id],
        );
        if (stored.anchor?.start && stored.anchor?.end) {
          value.series_start = stored.anchor.start;
          value.series_end = stored.anchor.end;
          value.series_anchor_inferred = false;
        } else if (
          stored.source === "mrbs" &&
          Number.isFinite(Number(stored.source_rule?.start_time)) &&
          Number.isFinite(Number(stored.source_rule?.end_time))
        ) {
          value.series_start = new Date(
            Number(stored.source_rule.start_time) * 1000,
          ).toISOString();
          value.series_end = new Date(
            Number(stored.source_rule.end_time) * 1000,
          ).toISOString();
          value.series_anchor_inferred = false;
        } else {
          value.series_start = new Date(
            Number(starts[0].first_start),
          ).toISOString();
          value.series_end = new Date(
            Number(starts[0].first_start) +
              Number(row.end_utc_ms) -
              Number(row.start_utc_ms),
          ).toISOString();
          value.series_anchor_inferred = true;
        }
      }
      ok(res, value);
    }),
  ),
);
router.post(
  "/batch/preview",
  wrap(async (req, res) =>
    ok(res, await require("./batch").writeBatch(req.user, req.body, true)),
  ),
);
router.post(
  "/batch",
  wrap(async (req, res) =>
    ok(res, await require("./batch").writeBatch(req.user, req.body)),
  ),
);
router.post(
  "/batch/actions",
  wrap(async (req, res) =>
    ok(res, await require("./batch").actionBatch(req.user, req.body)),
  ),
);
router.post(
  "/preview",
  wrap(async (req, res) =>
    ok(res, await s.writeBooking(req.user, req.body, req.query.id, true)),
  ),
);
router.post(
  "/reservations",
  wrap(async (req, res) => ok(res, await s.writeBooking(req.user, req.body))),
);
router.put(
  "/reservations/:id",
  wrap(async (req, res) =>
    ok(res, await s.writeBooking(req.user, req.body, req.params.id)),
  ),
);
router.post(
  "/reservations/:id/:action(cancel|approve|reject|confirm|remind|more_info|respond)",
  wrap(async (req, res) =>
    ok(
      res,
      await s.actionBooking(
        req.user,
        req.params.id,
        req.params.action,
        req.body,
      ),
    ),
  ),
);
router.get(
  "/rooms/:id/audit",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      if (req.user.role !== "admin") {
        const r = await s.room(conn, req.params.id);
        s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      }
      ok(
        res,
        await conn.query(
          "SELECT a.*,u.name actor FROM booking_audit a LEFT JOIN users u ON u.id=a.actor_id WHERE a.room_id=? ORDER BY a.created_at DESC LIMIT 1000",
          [req.params.id],
        ),
      );
    }),
  ),
);
router.get(
  "/reservations/:id/registrations",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const entries = await conn.query(
        "SELECT * FROM booking_reservations WHERE id=?",
        [req.params.id],
      );
      if (!entries.length) throw new s.BookingError(404, "Booking not found");
      const row = entries[0],
        r = await s.room(conn, row.room_id),
        p = await s.permissions(conn, req.user, r);
      s.requirePermission(p, "availability");
      if (
        s.effectivePrivacy(row.private, r.policy) &&
        !p.details &&
        !p.manage &&
        row.owner_id !== req.user.id
      )
        throw new s.BookingError(403, "Booking details permission required");
      const config = s.json(row.fields).__registration;
      if (!config?.enabled)
        throw new s.BookingError(400, "Registration is not enabled");
      const rows = await conn.query(
        "SELECT x.user_id,u.name FROM booking_registrations x JOIN users u ON u.id=x.user_id WHERE reservation_id=?",
        [row.id],
      );
      ok(res, {
        config,
        count: rows.length,
        registered: rows.some((x) => x.user_id === req.user.id),
        ...(p.manage ||
        row.owner_id === req.user.id ||
        r.policy.showRegistrantNames
          ? { registrants: rows }
          : {}),
      });
    }),
  ),
);
for (const method of ["post", "delete"])
  router[method](
    "/reservations/:id/registrations",
    wrap(async (req, res) =>
      s.transaction(async (conn) => {
        const entries = await conn.query(
          "SELECT * FROM booking_reservations WHERE id=?",
          [req.params.id],
        );
        if (!entries.length) throw new s.BookingError(404, "Booking not found");
        const row = entries[0],
          r = await s.room(conn, row.room_id, true),
          p = await s.permissions(conn, req.user, r);
        s.requirePermission(p, "availability");
        if (
          s.effectivePrivacy(row.private, r.policy) &&
          !p.details &&
          !p.manage &&
          row.owner_id !== req.user.id
        )
          throw new s.BookingError(403, "Booking details permission required");
        const userId = req.body.user_id || req.user.id;
        if (userId !== req.user.id && !p.manage)
          throw new s.BookingError(403, "You may only register yourself");
        const config = s.json(row.fields).__registration;
        if (
          !config?.enabled ||
          !r.policy.registrationEnabled ||
          row.status !== "approved"
        )
          throw new s.BookingError(400, "Registration is not enabled");
        const minutes = (Number(row.start_utc_ms) - Date.now()) / 60000;
        if (minutes > config.opensMinutes || minutes < config.closesMinutes)
          throw new s.BookingError(400, "Registration window is closed");
        const registrations = await conn.query(
          "SELECT user_id FROM booking_registrations WHERE reservation_id=? FOR UPDATE",
          [row.id],
        );
        if (method === "post") {
          if (registrations.length >= config.limit)
            throw new s.BookingError(409, "Registration is full");
          const users = await conn.query(
            "SELECT id FROM users WHERE id=? AND status='active'",
            [userId],
          );
          if (!users.length)
            throw new s.BookingError(400, "Active user required");
          if (!registrations.some((x) => x.user_id === userId))
            await conn.query(
              "INSERT INTO booking_registrations (id,reservation_id,user_id,registered_by) VALUES (?,?,?,?)",
              [randomUUID(), row.id, userId, req.user.id],
            );
        } else
          await conn.query(
            "DELETE FROM booking_registrations WHERE reservation_id=? AND user_id=?",
            [row.id, userId],
          );
        await s.audit(
          conn,
          req.user,
          r.id,
          row.id,
          method === "post" ? "registered" : "registration-cancelled",
          { user_id: userId },
        );
        ok(res, { saved: true });
      }),
    ),
  );
router.get(
  "/rooms/:id/devices",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      ok(
        res,
        await conn.query(
          "SELECT id,name,revoked,last_seen,pairing_expires FROM booking_devices WHERE room_id=?",
          [r.id],
        ),
      );
    }),
  ),
);
router.post(
  "/rooms/:id/devices",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id, true);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      const code = randomBytes(8).toString("base64url"),
        id = randomUUID();
      await conn.query(
        "INSERT INTO booking_devices (id,room_id,name,pairing_hash,pairing_expires) VALUES (?,?,?,?,?)",
        [
          id,
          r.id,
          String(req.body.name || "Wall tablet").slice(0, 100),
          hash(code),
          Date.now() + 600000,
        ],
      );
      await s.audit(conn, req.user, r.id, null, "device-provisioned", {
        device: id,
      });
      ok(res, {
        id,
        code,
        expires_in: 600,
        display_path: "/boardroom-display/" + r.id,
      });
    }),
  ),
);
router.post(
  "/rooms/:id/devices/:device/:action",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id, true);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      const action = req.params.action;
      if (!["rotate", "revoke"].includes(action))
        throw new s.BookingError(400, "Invalid device action");
      const code =
        action === "rotate" ? randomBytes(8).toString("base64url") : null;
      const result = await conn.query(
        "UPDATE booking_devices SET credential_hash=NULL,revoked=?,pairing_hash=?,pairing_expires=? WHERE id=? AND room_id=?",
        [
          action === "revoke",
          code ? hash(code) : null,
          code ? Date.now() + 600000 : null,
          req.params.device,
          r.id,
        ],
      );
      if (!result.affectedRows)
        throw new s.BookingError(404, "Device not found");
      await s.audit(conn, req.user, r.id, null, "device-" + action, {
        device: req.params.device,
      });
      ok(res, { code });
    }),
  ),
);
router.get(
  "/rooms/:id/display-preview",
  wrap(async (req, res) =>
    s.transaction(async (conn) => {
      const r = await s.room(conn, req.params.id);
      s.requirePermission(await s.permissions(conn, req.user, r), "manage");
      ok(res, await status(conn, r));
    }),
  ),
);
router.use(require("./reports"));
router.use(require("./search-router"));
router.use(require("./lifecycle").router);
router.use(require("./notice").router);
router.use(require("./calendar-import").router);
router.use(require("./importer").router);
router.use(require("./room-fields").router);
router.use(require("./calendar-settings").router);
router.use(require("./period-remap").router);
router.use((err, req, res, next) => {
  if (err instanceof s.BookingError || err instanceof roomFields.RoomFieldError)
    return res.status(err.status).json({
      success: false,
      message: err.message,
      ...(err.conflicts ? { conflicts: err.conflicts } : {}),
      ...(err.issues ? { issues: err.issues } : {}),
      ...(err.future ? { future: err.future } : {}),
      ...(err.period_transition ? { period_transition: true } : {}),
    });
  next(err);
});
module.exports = { router, status };
