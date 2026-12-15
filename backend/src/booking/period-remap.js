const { createHash } = require("node:crypto");
const { DateTime } = require("luxon");
const { z } = require("zod");
const s = require("./service");
const periods = require("./periods");

const instant = z.string().max(40);
const choicesSchema = z.record(
  z.object({ start: instant, end: instant }).strict(),
);
const approvalSchema = z
  .object({
    rooms: z
      .array(
        z
          .object({
            room_id: z.string().uuid(),
            revision: z.string().regex(/^[a-f0-9]{64}$/),
            choices: choicesSchema,
          })
          .strict(),
      )
      .max(10000),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.rooms.map((room) => room.room_id)).size ===
      value.rooms.length,
    "Each room may be reviewed only once",
  );
const canonical = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
        )
      : typeof item === "bigint"
        ? String(item)
        : item,
  );
const local = (ms, zone) =>
  DateTime.fromMillis(ms, { zone }).toFormat("yyyy-MM-dd'T'HH:mm:ss");

function suggestion(before, after, start, end) {
  const meta = periods.metadata(before, start, end);
  if (after.policy.periods.length) {
    if (!meta.period_count) return { start: "", end: "" };
    const first = after.policy.periods.findIndex(
      (p) => p.name === meta.period_start,
    );
    const last = after.policy.periods.findIndex(
      (p) => p.name === meta.period_end,
    );
    return {
      start:
        first < 0
          ? ""
          : local(
              periods
                .windows(after.policy, meta.period_start_date, after.timezone)
                [first].start.toMillis(),
              after.timezone,
            ),
      end:
        last < 0
          ? ""
          : local(
              periods
                .windows(after.policy, meta.period_end_date, after.timezone)
                [last].end.toMillis(),
              after.timezone,
            ),
    };
  }
  if (meta.period_count && meta.period_clock_start)
    return {
      // Preserve mapped wall times, explicitly showing any timezone consequence.
      start: DateTime.fromISO(meta.period_clock_start)
        .setZone(before.timezone)
        .toFormat("yyyy-MM-dd'T'HH:mm:ss"),
      end: DateTime.fromISO(meta.period_clock_end)
        .setZone(before.timezone)
        .toFormat("yyyy-MM-dd'T'HH:mm:ss"),
    };
  return { start: "", end: "" };
}

async function prepare(conn, before, after, suppliedChoices = {}) {
  const choices = s.parse(choicesSchema, suppliedChoices);
  const rows = await conn.query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms,id FOR UPDATE",
    [before.id],
  );
  const seriesIds = [
    ...new Set(rows.map((row) => row.series_id).filter(Boolean)),
  ].sort();
  const series = [];
  for (const id of seriesIds) {
    const entries = await conn.query(
      "SELECT * FROM booking_series WHERE id=? FOR UPDATE",
      [id],
    );
    const elsewhere = await conn.query(
      "SELECT id FROM booking_reservations WHERE series_id=? AND room_id<>? LIMIT 1",
      [id, before.id],
    );
    if (elsewhere.length)
      throw new s.BookingError(
        409,
        "A series spans rooms; reconcile its room ownership before remapping",
      );
    if (entries.length) series.push(entries[0]);
  }
  const items = rows.map((row) => ({
    key: "booking:" + row.id,
    id: row.id,
    series_id: row.series_id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    revision: row.revision,
    start: Number(row.start_utc_ms),
    end: Number(row.end_utc_ms),
  }));
  for (const group of series) {
    const rule = s.json(group.rule),
      fallback = rows.find((row) => row.series_id === group.id);
    const anchor =
      rule.anchor ||
      (rule.source === "mrbs" && rule.source_rule?.start_time !== undefined
        ? {
            start: new Date(
              Number(rule.source_rule.start_time) * 1000,
            ).toISOString(),
            end: new Date(
              Number(rule.source_rule.end_time) * 1000,
            ).toISOString(),
          }
        : {
            start: new Date(Number(fallback.start_utc_ms)).toISOString(),
            end: new Date(Number(fallback.end_utc_ms)).toISOString(),
          });
    items.push({
      key: "series:" + group.id,
      id: group.id,
      title: "Repeat anchor",
      kind: "series",
      status: "anchor",
      start: DateTime.fromISO(anchor.start).toMillis(),
      end: DateTime.fromISO(anchor.end).toMillis(),
      exceptions: rule.exceptions || [],
      until: rule.until || null,
    });
  }
  const keys = new Set(items.map((item) => item.key));
  if (Object.keys(choices).some((key) => !keys.has(key)))
    throw new s.BookingError(
      400,
      "Remap choices contain an unknown reservation or repeat anchor",
    );
  const issues = [],
    conflicts = [],
    normalized = {};
  const review = items.map((item) => {
    const meta = periods.metadata(before, item.start, item.end);
    const selected =
      choices[item.key] || suggestion(before, after, item.start, item.end);
    normalized[item.key] = selected;
    let start = null,
      end = null,
      issue = "";
    try {
      if (!selected.start || !selected.end)
        throw Error("Choose both new boundaries");
      start = s.fromLocal(selected.start, after.timezone).toMillis();
      end = s.fromLocal(selected.end, after.timezone).toMillis();
      if (end <= start || end - start > 366 * 86400000)
        throw Error("Choose a positive range of at most 366 days");
      const oldDate =
        meta.period_start_date ||
        DateTime.fromMillis(item.start, { zone: before.timezone }).toISODate();
      if (
        DateTime.fromMillis(start, { zone: after.timezone }).toISODate() !==
        oldDate
      )
        throw Error(
          "Keep the original local start date so recurrence exceptions retain their dates",
        );
      if (
        after.policy.periods.length &&
        !periods.metadata(after, start, end).period_count
      )
        throw Error("Choose complete destination periods");
    } catch (e) {
      issue = e.message;
      issues.push({ key: item.key, room_id: before.id, message: issue });
    }
    return {
      ...item,
      start: new Date(item.start).toISOString(),
      end: new Date(item.end).toISOString(),
      old_range:
        meta.period_range ||
        `${local(item.start, before.timezone)} – ${local(item.end, before.timezone)}`,
      start_date:
        meta.period_start_date ||
        DateTime.fromMillis(item.start, { zone: before.timezone }).toISODate(),
      end_date:
        meta.period_end_date ||
        DateTime.fromMillis(item.end, { zone: before.timezone }).toISODate(),
      proposed: selected,
      next_start: start,
      next_end: end,
      issue,
      next_range: !issue
        ? periods.metadata(after, start, end).period_range ||
          `${local(start, after.timezone)} – ${local(end, after.timezone)}`
        : "",
    };
  });
  const active = review
    .filter(
      (item) => !item.issue && ["approved", "pending"].includes(item.status),
    )
    .sort((a, b) => a.next_start - b.next_start || a.next_end - b.next_end);
  for (let i = 0; i < active.length; i++)
    for (
      let j = i + 1;
      j < active.length && active[j].next_start < active[i].next_end;
      j++
    )
      conflicts.push({
        room_id: before.id,
        date: active[j].start_date,
        ids: [active[i].id, active[j].id],
        message: "Remapped reservations overlap",
      });
  const revision = createHash("sha256")
    .update(canonical({ before, after, rows, series, choices: normalized }))
    .digest("hex");
  return {
    room_id: before.id,
    room_name: before.name,
    revision,
    choices: normalized,
    from_timezone: before.timezone,
    timezone: after.timezone,
    policy: after.policy,
    count: rows.length,
    series_count: series.length,
    items: review,
    issues,
    conflicts,
    // Never expose source/internal columns in the HTTP preview.
    _series: series,
  };
}

async function authorize(conn, before, after, approval) {
  if (!periods.needsRemap(before, after)) return null;
  const history = await conn.query(
    "SELECT id FROM booking_reservations WHERE room_id=? LIMIT 1",
    [before.id],
  );
  if (!history.length) return null;
  const selection = approval?.rooms.find((item) => item.room_id === before.id);
  if (!selection)
    throw new s.BookingError(
      409,
      "Existing bookings need a reviewed period remap before changing period order, timezone or scheduling mode",
      { period_transition: true },
    );
  const plan = await prepare(conn, before, after, selection.choices);
  if (plan.revision !== selection.revision)
    throw new s.BookingError(
      409,
      "The schedule or remap choices changed. Review the period remap again",
      { period_transition: true },
    );
  if (plan.issues.length || plan.conflicts.length)
    throw new s.BookingError(
      409,
      "Period remap rejected atomically; resolve the preview findings",
      {
        period_transition: true,
        issues: plan.issues,
        conflicts: plan.conflicts,
      },
    );
  return plan;
}

async function apply(conn, user, plans) {
  for (const plan of plans.filter(Boolean)) {
    for (const item of plan.items) {
      if (item.kind === "series") {
        const group = plan._series.find((group) => group.id === item.id);
        await conn.query("UPDATE booking_series SET rule=? WHERE id=?", [
          JSON.stringify({
            ...s.json(group.rule),
            anchor: {
              start: new Date(item.next_start).toISOString(),
              end: new Date(item.next_end).toISOString(),
            },
          }),
          item.id,
        ]);
      } else {
        await conn.query(
          "UPDATE booking_reservations SET start_utc_ms=?,end_utc_ms=?,revision=revision+1 WHERE id=?",
          [item.next_start, item.next_end, item.id],
        );
        await s.audit(conn, user, plan.room_id, item.id, "period-remapped", {
          start: item.start,
          end: item.end,
          next_start: new Date(item.next_start).toISOString(),
          next_end: new Date(item.next_end).toISOString(),
          from_timezone: plan.from_timezone,
          timezone: plan.timezone,
        });
      }
    }
    await s.audit(conn, user, plan.room_id, null, "period-remap-applied", {
      revision: plan.revision,
      reservations: plan.count,
      series: plan.series_count,
    });
  }
}

const router = require("express").Router();
for (const type of ["areas", "rooms"])
  router.post(`/${type}/:id/period-remap-preview`, (req, res, next) => {
    s.transaction(async (conn) => {
      const target = s.parse(
        z
          .object({
            policy: s.policySchema,
            timezone: z.string().max(80).optional(),
            area_id: z.string().uuid().optional(),
          })
          .strict(),
        req.body?.target,
      );
      const choices = s.parse(z.record(choicesSchema), req.body?.choices || {});
      if (
        Object.keys(req.body || {}).some(
          (key) => !["target", "choices"].includes(key),
        )
      )
        throw new s.BookingError(
          400,
          "Use target settings and remap choices only",
        );
      if (
        (type === "areas" && target.area_id !== undefined) ||
        (type === "rooms" && target.timezone !== undefined)
      )
        throw new s.BookingError(
          400,
          "Set the timezone on the area and the destination area on the room",
        );
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      let pairs = [];
      if (type === "areas") {
        if (req.user.role !== "admin")
          throw new s.BookingError(403, "Administrator required");
        const found = await conn.query(
          "SELECT * FROM booking_areas WHERE id=? FOR UPDATE",
          [req.params.id],
        );
        if (!found.length) throw new s.BookingError(404, "Area not found");
        const timezone = target.timezone || found[0].timezone;
        if (!DateTime.now().setZone(timezone).isValid)
          throw new s.BookingError(400, "Invalid IANA timezone");
        const rooms = await conn.query(
          "SELECT id FROM booking_rooms WHERE area_id=? ORDER BY id FOR UPDATE",
          [req.params.id],
        );
        for (const row of rooms) {
          const before = await s.room(conn, row.id);
          pairs.push([
            before,
            {
              ...before,
              timezone,
              policy: await s.resolvePolicy(conn, {
                ...s.defaults,
                ...target.policy,
                ...before.room_policy,
              }),
            },
          ]);
        }
      } else {
        const before = await s.room(conn, req.params.id, true);
        s.requirePermission(
          await s.permissions(conn, req.user, before),
          "manage",
        );
        const destination = target.area_id || before.area_id;
        if (destination !== before.area_id && req.user.role !== "admin")
          throw new s.BookingError(
            403,
            "Administrator required to move rooms between areas",
          );
        const areas = await conn.query(
          "SELECT * FROM booking_areas WHERE id=? FOR UPDATE",
          [destination],
        );
        if (!areas.length) throw new s.BookingError(404, "Area not found");
        if (Object.hasOwn(target.policy, "timesAlongTop"))
          throw new s.BookingError(
            400,
            "Configure calendar orientation on the site / area",
          );
        pairs.push([
          before,
          {
            ...before,
            area_id: destination,
            timezone: areas[0].timezone,
            policy: await s.resolvePolicy(conn, {
              ...s.defaults,
              ...s.json(areas[0].policy),
              ...target.policy,
            }),
          },
        ]);
      }
      const rooms = [];
      for (const [before, after] of pairs)
        if (periods.needsRemap(before, after)) {
          const plan = await prepare(conn, before, after, choices[before.id]);
          if (plan.count) {
            const { _series, ...publicPlan } = plan;
            rooms.push(publicPlan);
          }
        }
      if (
        Object.keys(choices).some(
          (id) => !rooms.some((room) => room.room_id === id),
        )
      )
        throw new s.BookingError(
          400,
          "Remap choices contain an unaffected room",
        );
      return {
        rooms,
        can_apply: rooms.every(
          (room) => !room.issues.length && !room.conflicts.length,
        ),
      };
    }).then((data) => res.json({ success: true, data }), next);
  });

module.exports = {
  router,
  approvalSchema,
  prepare,
  authorize,
  apply,
  suggestion,
};
