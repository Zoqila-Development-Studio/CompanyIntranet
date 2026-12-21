const { randomUUID, createHash } = require("crypto");
const { DateTime } = require("luxon");
const { RRule } = require("rrule");
const { z } = require("zod");
const { pool } = require("../database/connection");
const roomFields = require("./room-field-values");
const entryFields = require("./entry-fields");
const periods = require("./periods");
const resolution = require("./resolution");
const quotaIntervals = require("./quota-intervals");
const { storedPrivacy, effectivePrivacy } = require("./privacy");
const { alignmentMode, roundRange } = require("./slot-rounding");

class BookingError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}
const json = (value) => (typeof value === "string" ? JSON.parse(value) : value);
const defaults = {
  open: "07:00",
  close: "19:00",
  slotMinutes: 30,
  forceSlots: false,
  slotAlignment: "free",
  timesAlongTop: false,
  defaultDurationMinutes: 60,
  defaultAllDay: false,
  maxDurationMinutes: 480,
  maxDurationPeriods: null,
  periodBookingOpens: "00:00",
  minAdvanceMinutes: 0,
  maxAdvanceDays: 365,
  minCancelMinutes: 0,
  maxCancelDays: 3650,
  allowOwnChanges: true,
  approvals: false,
  privateEnabled: true,
  privateDefault: false,
  privateMandatory: false,
  approvedImmutable: false,
  confirmedDefault: true,
  periods: [],
  types: ["Internal", "External"],
  invalidTypes: [],
  holidays: [],
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  quotas: {},
  customFields: [],
  exemptTypes: [],
  privateOverride: "none",
  preventSimultaneous: false,
  registrationEnabled: true,
  userRegistrationBookings: false,
  showRegistrantNames: false,
  remindersEnabled: true,
  confirmationEnabled: true,
  reminderIntervalMinutes: 2880,
  workingDays: [1, 2, 3, 4, 5],
  allowMultiDay: false,
  allowMultiRoom: true,
  allowRepeats: true,
  measureMaxToStart: true,
};
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/);
const closingTime = z.union([hhmm, z.literal("24:00")]);
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) => DateTime.fromISO(value, { zone: "UTC" }).isValid,
    "Use a valid calendar date",
  );
const policySchema = z
  .object({
    open: hhmm.optional(),
    close: closingTime.optional(),
    slotMinutes: z
      .number()
      .min(1 / 60)
      .max(1440)
      .refine(
        (value) => Math.abs(value * 60 - Math.round(value * 60)) < 0.000001,
        "Use a whole number of seconds",
      )
      .optional(),
    forceSlots: z.boolean().optional(),
    slotAlignment: z.enum(["free", "round", "strict"]).optional(),
    timesAlongTop: z.boolean().optional(),
    defaultDurationMinutes: z
      .number()
      .min(1 / 60)
      .max(527040)
      .refine(
        (value) => Math.abs(value * 60 - Math.round(value * 60)) < 0.000001,
        "Use a whole number of seconds",
      )
      .optional(),
    defaultAllDay: z.boolean().optional(),
    maxDurationMinutes: z
      .number()
      .min(1 / 60)
      .max(527040)
      .nullable()
      .optional(),
    maxDurationPeriods: z
      .number()
      .int()
      .min(1)
      .max(21900)
      .nullable()
      .optional(),
    periodBookingOpens: hhmm.optional(),
    minAdvanceMinutes: z
      .number()
      .min(-527040)
      .max(527040)
      .nullable()
      .optional(),
    maxAdvanceDays: z.number().min(-3660).max(3660).nullable().optional(),
    minCancelMinutes: z.number().min(-527040).max(527040).nullable().optional(),
    maxCancelDays: z.number().min(-3660).max(3660).nullable().optional(),
    allowOwnChanges: z.boolean().optional(),
    approvals: z.boolean().optional(),
    privateEnabled: z.boolean().optional(),
    privateDefault: z.boolean().optional(),
    privateMandatory: z.boolean().optional(),
    approvedImmutable: z.boolean().optional(),
    confirmedDefault: z.boolean().optional(),
    privateOverride: z.enum(["none", "private", "public"]).optional(),
    preventSimultaneous: z.boolean().optional(),
    importHosts: z
      .array(
        z
          .string()
          .min(1)
          .max(300)
          .regex(/^[a-z0-9.\-]+(?::\d+)?$/),
      )
      .max(50)
      .optional(),
    registrationEnabled: z.boolean().optional(),
    userRegistrationBookings: z.boolean().optional(),
    showRegistrantNames: z.boolean().optional(),
    remindersEnabled: z.boolean().optional(),
    confirmationEnabled: z.boolean().optional(),
    reminderIntervalMinutes: z.number().int().min(0).max(527040).optional(),
    workingDays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .optional(),
    allowMultiDay: z.boolean().optional(),
    allowMultiRoom: z.boolean().optional(),
    allowRepeats: z.boolean().optional(),
    measureMaxToStart: z.boolean().optional(),
    periods: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(80),
          start: hhmm.optional(),
          end: closingTime.optional(),
        }),
      )
      .max(60)
      .optional(),
    types: z.array(z.string().min(1).max(40)).min(1).max(30).optional(),
    invalidTypes: z.array(z.string()).optional(),
    exemptTypes: z.array(z.string()).optional(),
    quotaCountExemptTypes: z.array(z.string().max(40)).max(30).optional(),
    quotaDurationExemptTypes: z.array(z.string().max(40)).max(30).optional(),
    holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).optional(),
    quotas: z
      .record(
        z.enum(["day", "week", "month", "year", "future"]),
        z.object({
          count: z.number().int().min(0).max(2147483647).optional(),
          minutes: z
            .number()
            .min(0)
            .max(2147483647 / 60)
            .refine(
              (value) =>
                Math.abs(value * 60 - Math.round(value * 60)) < 0.000001,
              "Use a whole number of seconds",
            )
            .optional(),
        }),
      )
      .optional(),
    customFields: entryFields.definitionsSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const message = periods.validate(value.periods);
    if (message)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["periods"], message });
  });
const contactSchema = z
  .array(z.string().trim().max(254).email())
  .max(20000)
  .transform((values) => [...new Set(values)])
  .refine(
    (values) => Buffer.byteLength(values.join(", "), "utf8") <= 65535,
    "Contact list exceeds 65535 bytes",
  );
const metadataSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    sort_key: z.string().max(120).optional(),
    admin_emails: contactSchema.optional(),
    description: z.string().max(2000).optional(),
    custom_fields: z.unknown().optional(),
    room_fields_revision: z.number().int().positive().optional(),
    active: z.boolean().default(true),
    restricted: z.boolean().default(false),
    policy: policySchema.default({}),
    site: z.string().trim().min(1).max(120).optional(),
    timezone: z.string().max(80).optional(),
    area_id: z.string().uuid().optional(),
    capacity: z.number().int().min(0).max(100000).default(0),
    equipment: z.array(z.string().max(120)).max(50).default([]),
  })
  .strict();
const bookingSchema = z
  .object({
    room_id: z.string().uuid(),
    title: z.string().trim().min(1).max(200),
    notes: z.string().max(20000).default(""),
    start: z.string().min(10).max(40),
    end: z.string().min(10).max(40),
    type: z.string().max(40).default("Internal"),
    private: z.boolean().optional(),
    confirmed: z.boolean().optional(),
    fields: z.record(z.string().max(2000)).default({}),
    kind: z.enum(["booking", "maintenance"]).default("booking"),
    registration: z
      .object({
        enabled: z.boolean(),
        limit: z.number().int().min(1).max(100000),
        opensMinutes: z.number().int().min(0).max(527040).default(20160),
        closesMinutes: z.number().int().min(0).max(527040).default(0),
      })
      .optional(),
    recurrence: z
      .object({
        frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
        interval: z.number().int().min(1).max(365).default(1),
        count: z.number().int().min(1).max(366).default(1),
        overflow: z.enum(["clamp", "skip"]).default("clamp"),
        weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
        monthDay: z.number().int().min(1).max(31).optional(),
        nthWeekday: z
          .object({
            day: z.number().int().min(0).max(6),
            nth: z
              .number()
              .int()
              .min(-5)
              .max(5)
              .refine((n) => n !== 0),
          })
          .optional(),
        until: calendarDate.optional(),
        exceptions: z.array(calendarDate).max(366).default([]),
      })
      .superRefine((rule, context) => {
        if (rule.frequency !== "weekly" && rule.weekdays?.length)
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Weekdays apply to weekly recurrence",
            path: ["weekdays"],
          });
        if (rule.frequency !== "monthly" && (rule.monthDay || rule.nthWeekday))
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Monthly date/weekday options require monthly recurrence",
          });
        if (rule.monthDay && rule.nthWeekday)
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Choose a monthly date or weekday pattern, not both",
          });
      })
      .optional(),
    revision: z.number().int().positive().optional(),
    series_revision: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    preserve_schedule: z.boolean().default(false),
    scope: z.enum(["occurrence", "series"]).default("occurrence"),
  })
  .strict();
const parse = (schema, input) => {
  const r = schema.safeParse(input);
  if (!r.success)
    throw new BookingError(
      400,
      r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  return r.data;
};
async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
async function schedulingOptions(conn) {
  const [row] = await conn.query(
    "SELECT payload FROM booking_calendar_settings WHERE id=1",
  );
  return row ? json(row.payload) : {};
}
function effectivePolicy(policy, settings) {
  try {
    return resolution.effectivePolicy(policy, settings);
  } catch (error) {
    throw new BookingError(400, error.message);
  }
}
async function resolvePolicy(conn, policy) {
  return effectivePolicy(policy, await schedulingOptions(conn));
}
async function room(conn, id, lock = false) {
  if (lock) {
    // All writers, including approvals, grants and device provisioning, use
    // the same lock order as imports and area/room lifecycle changes.
    await conn.query(
      "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
    );
    const meta = await conn.query(
      "SELECT area_id FROM booking_rooms WHERE id=?",
      [id],
    );
    if (!meta.length) throw new BookingError(404, "Room not found");
    await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
      meta[0].area_id,
    ]);
  }
  const rows = await conn.query(
    `SELECT r.*, a.name area_name, a.site, a.timezone, a.active area_active, a.restricted area_restricted, a.policy area_policy, a.admin_emails area_admin_emails, cs.payload calendar_payload FROM booking_rooms r JOIN booking_areas a ON a.id=r.area_id LEFT JOIN booking_calendar_settings cs ON cs.id=1 WHERE r.id=?${lock ? " FOR UPDATE" : ""}`,
    [id],
  );
  if (!rows.length) throw new BookingError(404, "Room not found");
  const { calendar_payload, ...r } = rows[0];
  const configured = { ...defaults, ...json(r.area_policy), ...json(r.policy) };
  const settings = calendar_payload ? json(calendar_payload) : {};
  return {
    ...r,
    room_policy: json(r.policy),
    policy: effectivePolicy(configured, settings),
    resolution_override:
      settings.forceResolution && !configured.periods.length
        ? {
            slotMinutes: settings.newAreaPolicy?.slotMinutes ?? 30,
            savedSlotMinutes: configured.slotMinutes,
            savedClose: configured.close,
          }
        : null,
    equipment: json(r.equipment),
    admin_emails: json(r.admin_emails || "[]"),
    area_admin_emails: json(r.area_admin_emails || "[]"),
    custom_fields: json(r.custom_fields || "{}"),
  };
}
async function permissions(conn, user, r) {
  if (user.role === "admin")
    return {
      availability: true,
      details: true,
      book: true,
      approve: true,
      manage: true,
    };
  // Membership is resolved on every request, never trusted from the JWT/browser.
  const grants = await conn.query(
    `SELECT scope_type, scope_id, permission FROM booking_grants g WHERE
    ((scope_type='room' AND scope_id=?) OR (scope_type='area' AND scope_id=?)) AND
    ((subject_type='user' AND subject_id=?) OR (subject_type='group' AND subject_id IN (SELECT group_id FROM user_groups WHERE user_id=?)))`,
    [r.id, r.area_id, user.id, user.id],
  );
  const has = (scope, permission) =>
    grants.some(
      (g) =>
        g.scope_type === scope &&
        (g.permission === permission || g.permission === "manage"),
    );
  const areaAllowed = (permission) =>
    !r.area_restricted || has("area", permission);
  const roomAllowed = (permission) =>
    !r.restricted || has("room", permission) || has("area", permission);
  const result = {};
  for (const permission of [
    "availability",
    "details",
    "book",
    "approve",
    "manage",
  ]) {
    const explicit = has("room", permission) || has("area", permission);
    result[permission] =
      areaAllowed(permission) &&
      roomAllowed(permission) &&
      (explicit || ["availability", "book"].includes(permission));
  }
  return result;
}
const requirePermission = (p, key) => {
  if (!p[key]) throw new BookingError(403, `Room ${key} permission required`);
};
async function audit(conn, user, roomId, id, action, details = {}) {
  await conn.query(
    "INSERT INTO booking_audit (id,room_id,reservation_id,actor_id,action,details) VALUES (?,?,?,?,?,?)",
    [randomUUID(), roomId, id, user.id, action, JSON.stringify(details)],
  );
}
async function queueMail(conn, r, owner, id, event) {
  const recipients = new Set([owner]);
  if (["pending", "remind", "respond"].includes(event)) {
    const users = await conn.query(
      "SELECT id,role FROM users WHERE status='active'",
    );
    for (const u of users)
      if ((await permissions(conn, u, r)).approve) recipients.add(u.id);
  }
  for (const recipient of recipients)
    await conn.query(
      "INSERT INTO booking_mail_outbox (id,recipient_id,event,reservation_id) VALUES (?,?,?,?)",
      [randomUUID(), recipient, event, id],
    );
}
function fromLocal(value, zone) {
  const t = DateTime.fromISO(value, { zone, setZone: true });
  if (!t.isValid) throw new BookingError(400, "Invalid booking date/time");
  // Reject DST gaps instead of silently moving the requested local time.
  if (
    !/[zZ]|[+-]\d\d:\d\d$/.test(value) &&
    t.toFormat("yyyy-MM-dd'T'HH:mm") !== value.slice(0, 16)
  )
    throw new BookingError(
      400,
      "This local time does not exist in the area timezone",
    );
  return t.setZone(zone);
}
function expand(input, zone, allowZero = false) {
  const start = fromLocal(input.start, zone),
    end = fromLocal(input.end, zone),
    duration = end.toMillis() - start.toMillis();
  if (duration < 0 || (!allowZero && duration === 0))
    throw new BookingError(400, "End must be after start");
  if (duration > 366 * 86400000)
    throw new BookingError(400, "A reservation may span at most 366 days");
  if (!input.recurrence)
    return [{ start: start.toMillis(), end: end.toMillis() }];
  const r = input.recurrence;
  const interval = r.interval ?? 1,
    count = r.count ?? 1;
  if (
    !Number.isInteger(interval) ||
    interval < 1 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 366
  )
    throw new BookingError(400, "Invalid recurrence interval or count");
  // RRule works on floating local calendar fields. Resolve each result in the area
  // timezone separately, so weekly meetings retain wall time across DST changes.
  const options = {
    freq: {
      daily: RRule.DAILY,
      weekly: RRule.WEEKLY,
      monthly: RRule.MONTHLY,
      yearly: RRule.YEARLY,
    }[r.frequency],
    interval: r.interval,
    count: r.count,
    dtstart: DateTime.utc(
      start.year,
      start.month,
      start.day,
      start.hour,
      start.minute,
      start.second,
    ).toJSDate(),
  };
  if (r.weekdays?.length)
    options.byweekday = r.weekdays.map(
      (d) =>
        [RRule.SU, RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA][
          d
        ],
    );
  if (r.monthDay) options.bymonthday = r.monthDay;
  if (r.nthWeekday)
    options.byweekday = [
      RRule.SU,
      RRule.MO,
      RRule.TU,
      RRule.WE,
      RRule.TH,
      RRule.FR,
      RRule.SA,
    ][r.nthWeekday.day].nth(r.nthWeekday.nth);
  if (r.until) options.until = new Date(r.until + "T23:59:59.999Z");
  let dates;
  if (
    (r.overflow ?? "clamp") === "clamp" &&
    (r.frequency === "yearly" || (r.frequency === "monthly" && !r.nthWeekday))
  ) {
    // MRBS's native date recurrence clamps missing month/leap days, then
    // restores the original selected day in later months/years. RFC calendar
    // imports retain their own expansion; an explicit skip mode also remains
    // available for existing RFC-style native series.
    dates = [];
    const day = r.frequency === "monthly" ? r.monthDay || start.day : start.day;
    let cursor = DateTime.utc(
      start.year,
      start.month,
      1,
      start.hour,
      start.minute,
      start.second,
    );
    const floatingStart = DateTime.utc(
      start.year,
      start.month,
      start.day,
      start.hour,
      start.minute,
      start.second,
    );
    if (
      r.frequency === "monthly" &&
      cursor.set({ day: Math.min(day, cursor.daysInMonth) }) < floatingStart
    )
      cursor = cursor.plus({ months: 1 });
    for (let index = 0; index < count; index++) {
      const candidate = cursor.set({ day: Math.min(day, cursor.daysInMonth) });
      if (!candidate.isValid)
        throw new BookingError(
          400,
          "Recurrence exceeds the supported calendar range",
        );
      if (r.until && candidate.toISODate() > r.until) break;
      dates.push(candidate.toJSDate());
      cursor = cursor.plus(
        r.frequency === "monthly" ? { months: interval } : { years: interval },
      );
    }
  } else dates = new RRule(options).all();
  if (!dates.length)
    throw new BookingError(400, "Recurrence has no occurrences");
  return dates
    .map((d) => {
      let value = DateTime.fromObject(
        {
          year: d.getUTCFullYear(),
          month: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
          hour: d.getUTCHours(),
          minute: d.getUTCMinutes(),
          second: d.getUTCSeconds(),
          millisecond: start.millisecond,
        },
        { zone },
      );
      // A floating recurrence date can map to two real instants when clocks
      // repeat. Prefer the anchor's explicit offset if that fold exists;
      // otherwise retain the sole area-local instant for the date.
      value =
        value
          .getPossibleOffsets()
          .find((candidate) => candidate.offset === start.offset) || value;
      if (value.hour !== d.getUTCHours() || value.minute !== d.getUTCMinutes())
        throw new BookingError(
          400,
          "Recurring local time does not exist on " + value.toISODate(),
        );
      return value;
    })
    .filter((t) => !r.exceptions.includes(t.toISODate()))
    .map((t) => ({ start: t.toMillis(), end: t.toMillis() + duration }));
}
function policyCheck(input, occurrences, r, manager, historicalFields = {}) {
  const p = r.policy,
    now = Date.now();
  if (!r.active || !r.area_active)
    throw new BookingError(409, "Room or area is inactive");
  if (input.recurrence && !manager && !p.allowRepeats)
    throw new BookingError(
      403,
      "Repeating bookings require room management permission",
    );
  for (const o of occurrences) {
    const a = DateTime.fromMillis(o.start, { zone: r.timezone }),
      b = DateTime.fromMillis(o.end, { zone: r.timezone });
    const ahead = (instant) =>
      p.periods.length
        ? periods.aheadMinutes(p, instant, now, r.timezone)
        : (instant - now) / 60000;
    const minimum =
      p.periods.length && p.minAdvanceMinutes !== null
        ? Math.trunc(p.minAdvanceMinutes / 1440) * 1440
        : p.minAdvanceMinutes;
    const maximum =
      p.periods.length && p.maxAdvanceDays !== null
        ? Math.trunc(p.maxAdvanceDays)
        : p.maxAdvanceDays;
    if (
      !manager &&
      ((minimum !== null && ahead(o.start) < minimum) ||
        (maximum !== null &&
          ahead(p.measureMaxToStart ? o.start : o.end) > maximum * 1440))
    )
      throw new BookingError(
        400,
        "Booking is outside the advance booking window",
      );
    const firstWindow = operatingWindow(o.start, r),
      lastWindow = operatingWindow(o.end - 1, r);
    if (!manager && p.holidays.includes(firstWindow.start.toISODate()))
      throw new BookingError(400, "Bookings are not allowed on this holiday");
    if (!manager && !p.weekdays.includes(firstWindow.start.weekday % 7))
      throw new BookingError(400, "Bookings are not allowed on this weekday");
    if (p.periods.length && !periods.metadata(r, o.start, o.end).period_count)
      throw new BookingError(400, "Select complete periods");
    if (input.kind === "maintenance" && manager) continue;
    if (!p.types.includes(input.type) || p.invalidTypes.includes(input.type))
      throw new BookingError(400, "Booking type is not allowed");
    if (
      !p.exemptTypes.includes(input.type) &&
      !p.periods.length &&
      p.maxDurationMinutes !== null &&
      o.end - o.start > p.maxDurationMinutes * 60000
    )
      throw new BookingError(400, "Booking exceeds maximum duration");
    const multiDay =
      firstWindow.start.toMillis() !== lastWindow.start.toMillis();
    if (
      (multiDay && !p.allowMultiDay) ||
      o.start < firstWindow.start.toMillis() ||
      o.start >= firstWindow.end.toMillis() ||
      o.end <= lastWindow.start.toMillis() ||
      o.end > lastWindow.end.toMillis()
    )
      throw new BookingError(400, "Booking is outside operating hours");
    if (multiDay && !manager) {
      for (
        let day = firstWindow.start.startOf("day");
        day <= lastWindow.start;
        day = day.plus({ days: 1 })
      ) {
        if (
          p.holidays.includes(day.toISODate()) ||
          !p.weekdays.includes(day.weekday % 7)
        )
          throw new BookingError(400, "Booking crosses a closed date");
      }
    }
    const slot = Math.round(p.slotMinutes * 60);
    if (
      alignmentMode(p) === "strict" &&
      !p.periods.length &&
      ((o.start - firstWindow.start.toMillis()) % (slot * 1000) ||
        (o.end - lastWindow.start.toMillis()) % (slot * 1000) ||
        a.millisecond ||
        b.millisecond)
    )
      throw new BookingError(400, "Use the configured slot length");
    if (
      p.periods.length &&
      !p.exemptTypes.includes(input.type) &&
      p.maxDurationPeriods !== null &&
      periods.metadata(r, o.start, o.end).period_count > p.maxDurationPeriods
    )
      throw new BookingError(400, "Booking exceeds maximum number of periods");
  }
  const fieldError = entryFields.validate(p.customFields, input.fields, historicalFields);
  if (fieldError) throw new BookingError(400, fieldError);
}
function preservedScheduleRoom(r) {
  if (!r.resolution_override) return r;
  const policy = {
    ...r.policy,
    slotMinutes: r.resolution_override.savedSlotMinutes,
    close: r.resolution_override.savedClose,
  };
  delete policy._closingDayOffset;
  return { ...r, policy };
}
function operatingWindow(instant, r) {
  const local = DateTime.fromMillis(instant, { zone: r.timezone }),
    date = local.toISODate();
  if (r.policy.periods.length) {
    let units = periods.windows(r.policy, date, r.timezone);
    if (local < units[0].start && units.at(-1).end.toISODate() !== date)
      units = periods.windows(
        r.policy,
        local.minus({ days: 1 }).toISODate(),
        r.timezone,
      );
    return { start: units[0].start, end: units.at(-1).end };
  }
  let start = DateTime.fromISO(date + "T" + r.policy.open, {
      zone: r.timezone,
    }),
    end = DateTime.fromISO(date + "T" + r.policy.close, { zone: r.timezone });
  if (r.policy._closingDayOffset !== undefined)
    end = end.plus({ days: r.policy._closingDayOffset });
  else if (end <= start) end = end.plus({ days: 1 });
  if (local < start && end.toISODate() !== start.toISODate()) {
    start = start.minus({ days: 1 });
    end = end.minus({ days: 1 });
  }
  return { start, end };
}
function roundsBookings(r) {
  return !r.policy.periods.length && alignmentMode(r.policy) === "round";
}
function normalizeBookingRange(occurrence, r) {
  if (!roundsBookings(r)) return occurrence;
  try {
    return roundRange(occurrence, r, operatingWindow);
  } catch (error) {
    throw new BookingError(400, error.message);
  }
}
function redacted(row, p, user, r) {
  const own = row.owner_id === user.id,
    canSee = own || p.details || p.manage;
  const value = {
    id: row.id,
    room_id: row.room_id,
    start: new Date(Number(row.start_utc_ms)).toISOString(),
    end: new Date(Number(row.end_utc_ms)).toISOString(),
    ...periods.metadata(r, Number(row.start_utc_ms), Number(row.end_utc_ms)),
    status: row.status,
    kind: row.kind,
    title: canSee ? row.title : "Busy",
    can_edit:
      ["approved", "pending"].includes(row.status) &&
      (p.manage ||
        (own &&
          row.kind !== "maintenance" &&
          p.book &&
          r.policy.allowOwnChanges &&
          !(r.policy.approvedImmutable && row.status === "approved") &&
          withinChangeWindow(row, r))),
    can_remind: (own || p.approve) && canRemind(row, r),
    revision: row.revision,
    series_id: row.series_id,
  };
  if (canSee)
    Object.assign(value, {
      notes: row.notes,
      owner_id: row.owner_id,
      owner_name: row.owner_name,
      owner_email: row.owner_email,
      type: row.type,
      private: effectivePrivacy(row.private, r.policy),
      stored_private: !!row.private,
      confirmed: !!row.confirmed,
      fields: Object.fromEntries(
        Object.entries(json(row.fields)).filter(
          ([key]) =>
            !key.startsWith("__") &&
            (own ||
              p.manage ||
              r.policy.customFields.some((f) => f.key === key && !f.hidden)),
        ),
      ),
      registration: json(row.fields).__registration,
    });
  if (canSee) {
    value.field_labels = entryFields.present(r.policy.customFields, value.fields);
    value.field_report_labels = entryFields.present(r.policy.customFields, value.fields, { report: true });
    value.field_search_values = entryFields.searchValues(r.policy.customFields, value.fields);
  }
  return value;
}
function withinChangeWindow(row, r, now = Date.now()) {
  const aheadOf = (instant) =>
    r.policy.periods.length
      ? periods.aheadMinutes(r.policy, instant, now, r.timezone)
      : (instant - now) / 60000;
  const ahead = aheadOf(Number(row.start_utc_ms));
  const maximumAhead = aheadOf(
    Number(r.policy.measureMaxToStart ? row.start_utc_ms : row.end_utc_ms),
  );
  const minimum =
    r.policy.periods.length && r.policy.minCancelMinutes !== null
      ? Math.trunc(r.policy.minCancelMinutes / 1440) * 1440
      : r.policy.minCancelMinutes;
  const maximum =
    r.policy.periods.length && r.policy.maxCancelDays !== null
      ? Math.trunc(r.policy.maxCancelDays)
      : r.policy.maxCancelDays;
  return (
    (minimum === null || ahead >= minimum) &&
    (maximum === null || maximumAhead <= maximum * 1440)
  );
}
function canRemind(row, r, now = Date.now()) {
  if (!r.policy.remindersEnabled || row.status !== "pending") return false;
  let cursor = DateTime.fromMillis(
      Number(row.last_reminded_ms) || Number(row.created_utc_ms) || now,
      { zone: r.timezone },
    ),
    minutes = 0;
  const required = r.policy.reminderIntervalMinutes;
  while (cursor.toMillis() < now && minutes < required) {
    const end = Math.min(
      cursor.plus({ days: 1 }).startOf("day").toMillis(),
      now,
    );
    if (r.policy.workingDays.includes(cursor.weekday % 7))
      minutes += (end - cursor.toMillis()) / 60000;
    cursor = DateTime.fromMillis(end, { zone: r.timezone });
  }
  return minutes >= required;
}
async function conflicts(conn, r, occurrences, exclude = []) {
  const all = [];
  const ordered = [...occurrences].sort((a, b) => a.start - b.start),
    internal = new Set();
  for (let i = 0; i < ordered.length; i++)
    for (
      let j = i + 1;
      j < ordered.length && ordered[j].start < ordered[i].end;
      j++
    ) {
      internal.add(ordered[i]);
      internal.add(ordered[j]);
    }
  for (const o of occurrences) {
    const rows = await conn.query(
      `SELECT id FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') AND start_utc_ms<? AND end_utc_ms>?${exclude.length ? " AND id NOT IN (" + exclude.map(() => "?").join(",") + ")" : ""} FOR UPDATE`,
      [r.id, o.end, o.start, ...exclude],
    );
    if (rows.length || internal.has(o))
      all.push({
        date: DateTime.fromMillis(o.start, { zone: r.timezone }).toISODate(),
        start: new Date(o.start).toISOString(),
        end: new Date(o.end).toISOString(),
      });
  }
  return all;
}
async function quotas(
  conn,
  user,
  r,
  input,
  occurrences,
  exclude,
  global = false,
) {
  const proposed = occurrences
    .map((entry) => ({
      ...entry,
      type: entry.type ?? input.type,
      kind: entry.kind ?? input.kind,
      period: !!r.policy.periods?.length,
    }))
    .filter((entry) => entry.kind !== "maintenance");
  if (!proposed.length) return;
  const settings = await schedulingOptions(conn);
  const now = Date.now();
  const countExempt =
    r.policy.quotaCountExemptTypes ?? r.policy.exemptTypes ?? [];
  const durationExempt =
    r.policy.quotaDurationExemptTypes ?? r.policy.exemptTypes ?? [];

  for (const [interval, limit] of Object.entries(r.policy.quotas)) {
    if (limit.count === undefined && limit.minutes === undefined) continue;
    const windows = quotaIntervals.windows(
      proposed,
      interval,
      r.timezone,
      settings.weekStartsOn ?? 0,
      now,
    );
    if (!windows.length) continue;
    const existing = await conn.query(
      `SELECT b.id,b.start_utc_ms,b.end_utc_ms,b.type,r.policy room_policy,a.policy area_policy
       FROM booking_reservations b JOIN booking_rooms r ON r.id=b.room_id JOIN booking_areas a ON a.id=r.area_id
       WHERE ${global ? "" : "r.area_id=? AND "}b.owner_id=? AND b.kind='booking'
       AND b.status IN ('approved','pending') AND r.active=TRUE AND a.active=TRUE
       AND b.start_utc_ms<? AND b.end_utc_ms>?`,
      [
        ...(global ? [] : [r.area_id]),
        user.id,
        windows.at(-1).end,
        windows[0].start,
      ],
    );
    const excluded = new Set(exclude);
    const entries = existing
      .filter((entry) => !excluded.has(entry.id))
      .map((entry) => ({
        start: Number(entry.start_utc_ms),
        end: Number(entry.end_utc_ms),
        type: entry.type,
        period: !!{ ...json(entry.area_policy), ...json(entry.room_policy) }
          .periods?.length,
      }))
      .concat(proposed);
    for (const window of windows) {
      const intersects = (entry) =>
        entry.start < window.end && entry.end > window.start;
      const checkCount =
        limit.count !== undefined &&
        proposed.some(
          (entry) => intersects(entry) && !countExempt.includes(entry.type),
        );
      const checkDuration =
        limit.minutes !== undefined &&
        !r.policy.periods?.length &&
        proposed.some(
          (entry) => intersects(entry) && !durationExempt.includes(entry.type),
        );
      if (!checkCount && !checkDuration) continue;
      const { count, milliseconds } = quotaIntervals.usage(
        entries,
        window,
        countExempt,
        durationExempt,
      );
      if (
        (checkCount && count > limit.count) ||
        (checkDuration && milliseconds > Math.round(limit.minutes * 60000))
      )
        throw new BookingError(
          409,
          `${interval} ${global ? "global" : "area"} booking quota exceeded`,
        );
    }
  }
}
async function bookingQuotas(
  conn,
  user,
  r,
  globalPolicy,
  input,
  occurrences,
  exclude,
) {
  await quotas(conn, user, r, input, occurrences, exclude);
  await quotas(
    conn,
    user,
    {
      ...r,
      policy: {
        ...r.policy,
        quotas: globalPolicy.quotas || {},
        quotaCountExemptTypes:
          globalPolicy.quotaCountExemptTypes ??
          globalPolicy.exemptTypes ??
          r.policy.quotaCountExemptTypes ??
          r.policy.exemptTypes,
        quotaDurationExemptTypes:
          globalPolicy.quotaDurationExemptTypes ??
          globalPolicy.exemptTypes ??
          r.policy.quotaDurationExemptTypes ??
          r.policy.exemptTypes,
      },
    },
    input,
    occurrences,
    exclude,
    true,
  );
}
async function listRooms(conn, user) {
  const fieldConfiguration = await roomFields.configuration(conn);
  const ids = await conn.query(
    "SELECT r.id FROM booking_rooms r JOIN booking_areas a ON a.id=r.area_id ORDER BY a.site,a.sort_key,a.name,a.id,r.sort_key,r.name,r.id",
  );
  const result = [];
  for (const id of ids) {
    const r = await room(conn, id.id);
    const p = await permissions(conn, user, r);
    if (p.availability || p.manage)
      result.push(
        roomFields.view({ ...r, permissions: p }, fieldConfiguration, p.manage),
      );
  }
  return result;
}
async function listBookings(conn, user, query = {}) {
  const localDates =
    query.start_date !== undefined || query.end_date !== undefined;
  if (
    localDates &&
    ![query.start_date, query.end_date].every(
      (value) =>
        typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        DateTime.fromISO(value, { zone: "UTC" }).toISODate() === value,
    )
  )
    throw new BookingError(400, "Choose valid area-local calendar dates");
  const start = localDates
      ? DateTime.fromISO(query.start_date, { zone: "UTC" }).toMillis()
      : query.start
        ? Date.parse(query.start)
        : Date.now() - 86400000,
    end = localDates
      ? DateTime.fromISO(query.end_date, { zone: "UTC" }).toMillis()
      : query.end
        ? Date.parse(query.end)
        : Date.now() + 31 * 86400000;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 367 * 86400000
  )
    throw new BookingError(
      400,
      "Choose a valid date range of at most one year",
    );
  const rooms = await listRooms(conn, user);
  const result = [];
  for (const r of rooms.filter(
    (r) =>
      (query.include_history === "true" ||
        (Number(r.active) && Number(r.area_active))) &&
      (!query.room || r.id === query.room) &&
      (!query.area || r.area_id === query.area),
  )) {
    const areaStart = localDates
        ? DateTime.fromISO(query.start_date, { zone: r.timezone })
            .startOf("day")
            .toMillis()
        : start,
      areaEnd = localDates
        ? DateTime.fromISO(query.end_date, { zone: r.timezone })
            .startOf("day")
            .toMillis()
        : end;
    const rows = await conn.query(
      `SELECT b.*,u.name owner_name,u.email owner_email,UNIX_TIMESTAMP(b.created_at)*1000 created_utc_ms FROM booking_reservations b LEFT JOIN users u ON u.id=b.owner_id WHERE b.room_id=? AND b.start_utc_ms<? AND b.end_utc_ms>?${query.mine === "true" ? " AND b.owner_id=?" : ""} ORDER BY b.start_utc_ms`,
      [r.id, areaEnd, areaStart, ...(query.mine === "true" ? [user.id] : [])],
    );
    for (const row of rows) {
      if (
        !query.status &&
        query.include_history !== "true" &&
        !["approved", "pending"].includes(row.status)
      )
        continue;
      if (
        ["cancelled", "rejected"].includes(row.status) &&
        !r.permissions.manage &&
        row.owner_id !== user.id
      )
        continue;
      if (query.status && row.status !== query.status) continue;
      const item = redacted(row, r.permissions, user, r);
      if (
        query.search &&
        !JSON.stringify([
          item.title,
          item.notes,
          item.type,
          item.owner_id,
          item.owner_name,
          item.owner_email,
          ...Object.values(item.field_search_values || {}),
        ])
          .toLowerCase()
          .includes(String(query.search).toLowerCase())
      )
        continue;
      result.push({
        ...item,
        room_name: r.name,
        area_name: r.area_name,
        timezone: r.timezone,
      });
    }
  }
  return result.sort((a, b) => a.start.localeCompare(b.start));
}
function seriesRevision(rows) {
  return createHash("sha256")
    .update(
      JSON.stringify(
        rows
          .map((row) => [
            row.id,
            row.revision,
            row.room_id,
            row.owner_id,
            row.status,
            String(row.start_utc_ms),
            String(row.end_utc_ms),
          ])
          .sort((a, b) => a[0].localeCompare(b[0])),
      ),
    )
    .digest("hex");
}
async function writeBooking(user, raw, id, preview = false, connection = null) {
  const input = parse(bookingSchema, raw);
  if (
    input.preserve_schedule &&
    (!id || input.scope !== "series" || input.recurrence)
  )
    throw new BookingError(
      400,
      "Keeping existing dates requires an existing series and no replacement recurrence",
    );
  const work = async (conn) => {
    const globals = await conn.query(
      "SELECT policy FROM booking_global_policy WHERE id=1 FOR UPDATE",
    );
    const globalPolicy = globals.length ? json(globals[0].policy) : {};
    // Serialize area quota decisions as well as room overlaps, in a stable lock order.
    const meta = await conn.query(
      "SELECT area_id FROM booking_rooms WHERE id=?",
      [input.room_id],
    );
    if (!meta.length) throw new BookingError(404, "Room not found");
    await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
      meta[0].area_id,
    ]);
    const r = await room(conn, input.room_id, true),
      p = await permissions(conn, user, r);
    requirePermission(p, "book");
    if (Object.keys(input.fields).some((k) => k.startsWith("__")))
      throw new BookingError(400, "Reserved field name");
    if (
      input.registration?.enabled &&
      (!r.policy.registrationEnabled ||
        (!p.manage && !r.policy.userRegistrationBookings))
    )
      throw new BookingError(
        403,
        "Registration bookings are not enabled for this user",
      );
    if (input.kind === "maintenance") requirePermission(p, "manage");
    let previous = [];
    if (id) {
      const rows = await conn.query(
        "SELECT * FROM booking_reservations WHERE id=? AND room_id=? FOR UPDATE",
        [id, r.id],
      );
      if (!rows.length) throw new BookingError(404, "Booking not found");
      const old = rows[0];
      if (old.kind === "maintenance") requirePermission(p, "manage");
      if (!["approved", "pending"].includes(old.status))
        throw new BookingError(409, "Booking is no longer active");
      if (!p.manage && (old.owner_id !== user.id || !r.policy.allowOwnChanges))
        throw new BookingError(403, "You cannot change this booking");
      if (!input.revision || old.revision !== input.revision)
        throw new BookingError(409, "Booking changed. Reload before editing");
      if (!p.manage && r.policy.approvedImmutable && old.status === "approved")
        throw new BookingError(403, "Approved bookings cannot be changed");
      if (input.preserve_schedule && !old.series_id)
        throw new BookingError(400, "Booking is not part of a series");
      if (
        old.series_id &&
        input.scope === "series" &&
        !input.recurrence &&
        !input.preserve_schedule
      )
        throw new BookingError(
          400,
          "Whole-series editing requires an explicit recurrence pattern",
        );
      previous =
        old.series_id && input.scope === "series"
          ? await conn.query(
              "SELECT * FROM booking_reservations WHERE series_id=? AND status IN ('approved','pending') ORDER BY start_utc_ms,id FOR UPDATE",
              [old.series_id],
            )
          : rows;
      if (previous.some((x) => x.room_id !== r.id))
        throw new BookingError(400, "Series cannot span rooms");
      if (previous.some((x) => x.kind === "maintenance"))
        requirePermission(p, "manage");
      if (
        input.scope === "series" &&
        ((input.preserve_schedule && !input.series_revision) ||
          (input.series_revision &&
            input.series_revision !== seriesRevision(previous)))
      )
        throw new BookingError(409, "Series changed. Reload before editing");
      if (!p.manage && previous.some((row) => row.owner_id !== user.id))
        throw new BookingError(
          403,
          "You cannot change other owners in this series",
        );
      if (new Set(previous.map((row) => row.owner_id)).size > 1)
        throw new BookingError(
          409,
          "This series has different owners. Edit occurrences individually",
        );
      if (
        !p.manage &&
        r.policy.approvedImmutable &&
        previous.some((row) => row.status === "approved")
      )
        throw new BookingError(403, "Approved bookings cannot be changed");
      if (!p.manage && previous.some((row) => !withinChangeWindow(row, r)))
        throw new BookingError(400, "Outside cancellation/edit window");
    }
    if (!id) input.fields = entryFields.defaults(r.policy.customFields, input.fields);
    if (input.preserve_schedule) {
      const selected = previous.find((row) => row.id === id);
      if (
        fromLocal(input.start, r.timezone).toMillis() !==
          Number(selected.start_utc_ms) ||
        fromLocal(input.end, r.timezone).toMillis() !==
          Number(selected.end_utc_ms)
      )
        throw new BookingError(
          400,
          "Keeping existing dates cannot change the selected booking time",
        );
      const selectedFields = json(selected.fields);
      const changes = Object.fromEntries(
        ["title", "notes", "type", "kind", "private", "confirmed"]
          .filter(
            (key) =>
              Object.hasOwn(raw, key) &&
              input[key] !==
                (["private", "confirmed"].includes(key)
                  ? !!selected[key]
                  : selected[key]),
          )
          .map((key) => [key, input[key]]),
      );
      const fieldChanges = Object.fromEntries(
        Object.entries(input.fields).filter(
          ([key, value]) => value !== selectedFields[key],
        ),
      );
      const registrationChanged =
        Object.hasOwn(raw, "registration") &&
        JSON.stringify(input.registration) !==
          JSON.stringify(selectedFields.__registration);
      const occurrences = previous.map((row) => ({
        start: Number(row.start_utc_ms),
        end: Number(row.end_utc_ms),
      }));
      const overlap = await conflicts(
        conn,
        r,
        occurrences,
        previous.map((row) => row.id),
      );
      if (overlap.length)
        throw new BookingError(
          409,
          "Conflicting dates; no bookings were changed",
          { conflicts: overlap },
        );
      const planned = previous.map((row, i) => {
        const fields = {
          ...json(row.fields),
          ...fieldChanges,
          ...(registrationChanged
            ? { __registration: input.registration }
            : {}),
        };
        const next = {
          ...row,
          private: !!row.private,
          confirmed: !!row.confirmed,
          ...changes,
          fields,
        };
        // Reuse current policy validation without expanding or replacing the source recurrence.
        policyCheck(next, [occurrences[i]], preservedScheduleRoom(r), p.manage, json(row.fields));
        next.private = storedPrivacy(r.policy, next.private, p.manage);
        if (!r.policy.confirmationEnabled) next.confirmed = true;
        return { row, next };
      });
      if (!p.manage)
        await bookingQuotas(
          conn,
          user,
          r,
          globalPolicy,
          input,
          planned.map(({ next }, index) => ({
            ...occurrences[index],
            type: next.type,
            kind: next.kind,
          })),
          previous.map((row) => row.id),
        );
      if (preview)
        return {
          occurrences: occurrences.map((o) => ({
            start: new Date(o.start).toISOString(),
            end: new Date(o.end).toISOString(),
          })),
          conflicts: [],
        };
      for (const { row, next } of planned) {
        const changed =
          ["title", "notes", "type", "kind"].some(
            (key) => row[key] !== next[key],
          ) ||
          !!row.private !== next.private ||
          !!row.confirmed !== next.confirmed ||
          JSON.stringify(json(row.fields)) !== JSON.stringify(next.fields);
        if (!changed) continue;
        const status =
          next.kind === "maintenance" || !r.policy.approvals || p.approve
            ? "approved"
            : "pending";
        await conn.query(
          "UPDATE booking_reservations SET title=?,notes=?,type=?,kind=?,private=?,confirmed=?,fields=?,status=?,revision=revision+1 WHERE id=?",
          [
            next.title,
            next.notes,
            next.type,
            next.kind,
            next.private,
            next.confirmed,
            JSON.stringify(next.fields),
            status,
            row.id,
          ],
        );
        await audit(conn, user, r.id, row.id, "edited", {
          series_id: row.series_id,
          preserved_schedule: true,
        });
        await queueMail(
          conn,
          r,
          row.owner_id,
          row.id,
          status === "pending" ? "pending" : "changed",
        );
      }
      return {
        ids: previous.map((row) => row.id),
        series_id: selected.series_id,
        preserved_schedule: true,
      };
    }
    const rounding = input.kind !== "maintenance" && roundsBookings(r);
    let scheduleInput = input;
    let occurrences = expand(input, r.timezone, rounding);
    if (!occurrences.length)
      throw new BookingError(400, "No occurrences remain after exceptions");
    const previousTimes = new Set(
      previous.map((row) => `${row.start_utc_ms}/${row.end_utc_ms}`),
    );
    const sameSchedule =
      previous.length === occurrences.length &&
      occurrences.every((occurrence) =>
        previousTimes.has(`${occurrence.start}/${occurrence.end}`),
      );
    if (!sameSchedule && rounding) {
      // Normalize the anchor before expansion so a saved series reopens with
      // the actual reserved boundaries. Reapply the room's operating-day
      // origin to each occurrence, including dates with timezone transitions.
      const anchor = normalizeBookingRange(
        {
          start: fromLocal(input.start, r.timezone).toMillis(),
          end: fromLocal(input.end, r.timezone).toMillis(),
        },
        r,
      );
      scheduleInput = {
        ...input,
        start: new Date(anchor.start).toISOString(),
        end: new Date(anchor.end).toISOString(),
      };
      occurrences = expand(scheduleInput, r.timezone).map((occurrence) =>
        normalizeBookingRange(occurrence, r),
      );
    }
    policyCheck(
      input,
      occurrences,
      sameSchedule ? preservedScheduleRoom(r) : r,
      p.manage,
      previous.length ? json(previous.find((row) => row.id === id)?.fields || previous[0].fields) : {},
    );
    const exclude = previous.map((x) => x.id),
      overlaps = await conflicts(conn, r, occurrences, exclude);
    if (overlaps.length)
      throw new BookingError(
        409,
        "Conflicting dates; no bookings were changed",
        { conflicts: overlaps },
      );
    if (!p.manage)
      await bookingQuotas(
        conn,
        user,
        r,
        globalPolicy,
        input,
        occurrences,
        exclude,
      );
    if (globalPolicy.preventSimultaneous && !p.manage)
      for (const o of occurrences) {
        const other = await conn.query(
          `SELECT id FROM booking_reservations WHERE owner_id=? AND status IN ('approved','pending') AND start_utc_ms<? AND end_utc_ms>?${exclude.length ? " AND id NOT IN (" + exclude.map(() => "?").join(",") + ")" : ""} FOR UPDATE`,
          [user.id, o.end, o.start, ...exclude],
        );
        if (other.length)
          throw new BookingError(
            409,
            "You already have a simultaneous reservation",
          );
      }
    if (preview)
      return {
        occurrences: occurrences.map((o) => ({
          start: new Date(o.start).toISOString(),
          end: new Date(o.end).toISOString(),
        })),
        conflicts: [],
      };
    const series = input.recurrence ? randomUUID() : null;
    const owner = previous[0]?.owner_id || user.id;
    if (series)
      await conn.query(
        "INSERT INTO booking_series (id,owner_id,rule) VALUES (?,?,?)",
        [
          series,
          owner,
          JSON.stringify({
            ...input.recurrence,
            anchor: {
              start: fromLocal(scheduleInput.start, r.timezone).toUTC().toISO(),
              end: fromLocal(scheduleInput.end, r.timezone).toUTC().toISO(),
            },
          }),
        ],
      );
    if (previous.length)
      for (const old of previous) {
        await conn.query(
          "UPDATE booking_reservations SET status='cancelled',revision=revision+1 WHERE id=?",
          [old.id],
        );
        if (old.series_id && input.scope === "occurrence") {
          const rules = await conn.query(
            "SELECT rule FROM booking_series WHERE id=? FOR UPDATE",
            [old.series_id],
          );
          const rule = json(rules[0].rule);
          rule.exceptions = [
            ...new Set([
              ...(rule.exceptions || []),
              DateTime.fromMillis(Number(old.start_utc_ms), {
                zone: r.timezone,
              }).toISODate(),
            ]),
          ];
          await conn.query("UPDATE booking_series SET rule=? WHERE id=?", [
            JSON.stringify(rule),
            old.series_id,
          ]);
        }
        await audit(conn, user, r.id, old.id, "superseded");
      }
    const ids = [];
    for (const o of occurrences) {
      const nextId = randomUUID();
      ids.push(nextId);
      const status =
        input.kind === "maintenance" || !r.policy.approvals || p.approve
          ? "approved"
          : "pending";
      await conn.query(
        `INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,type,private,confirmed,kind,status,fields,calendar_source_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          nextId,
          r.id,
          owner,
          series,
          o.start,
          o.end,
          input.title,
          input.notes,
          input.type,
          storedPrivacy(r.policy, input.private, p.manage),
          r.policy.confirmationEnabled
            ? (input.confirmed ?? r.policy.confirmedDefault)
            : true,
          input.kind,
          status,
          JSON.stringify({
            ...input.fields,
            ...(input.registration
              ? { __registration: input.registration }
              : {}),
          }),
          previous[0]?.calendar_source_id || null,
        ],
      );
      await audit(conn, user, r.id, nextId, id ? "edited" : "created", {
        series_id: series,
        start: o.start,
        end: o.end,
      });
      await queueMail(
        conn,
        r,
        owner,
        nextId,
        status === "pending" ? "pending" : id ? "changed" : "created",
      );
    }
    return { ids, series_id: series };
  };
  return connection ? work(connection) : transaction(work);
}
async function actionBooking(
  user,
  id,
  action,
  { scope = "occurrence", revision, reason = "" } = {},
  connection = null,
) {
  if (
    ![
      "cancel",
      "approve",
      "reject",
      "confirm",
      "remind",
      "more_info",
      "respond",
    ].includes(action) ||
    !["occurrence", "series"].includes(scope)
  )
    throw new BookingError(400, "Invalid action or scope");
  if (
    ["more_info", "respond"].includes(action) &&
    (!String(reason).trim() || String(reason).length > 2000)
  )
    throw new BookingError(
      400,
      "A message of 1 to 2000 characters is required",
    );
  const work = async (conn) => {
    const meta = await conn.query(
      "SELECT room_id FROM booking_reservations WHERE id=?",
      [id],
    );
    if (!meta.length) throw new BookingError(404, "Booking not found");
    const r = await room(conn, meta[0].room_id, true),
      p = await permissions(conn, user, r);
    const current = await conn.query(
      "SELECT *,UNIX_TIMESTAMP(created_at)*1000 created_utc_ms FROM booking_reservations WHERE id=? FOR UPDATE",
      [id],
    );
    const old = current[0];
    if (old.revision !== Number(revision))
      throw new BookingError(409, "Booking changed. Reload before acting");
    if (["approve", "reject", "more_info"].includes(action))
      requirePermission(p, "approve");
    else if (action === "remind") {
      if (
        !r.policy.remindersEnabled ||
        (!p.approve && (old.owner_id !== user.id || !p.book))
      )
        throw new BookingError(
          403,
          "You cannot send a reminder for this booking",
        );
      if (!canRemind(old, r))
        throw new BookingError(
          409,
          "Reminder interval has not elapsed in working days",
        );
    } else if (action === "respond") {
      if (old.owner_id !== user.id || !p.book)
        throw new BookingError(403, "Only the booker may respond");
    } else if (
      !p.manage &&
      (old.owner_id !== user.id || !r.policy.allowOwnChanges || !p.book)
    )
      throw new BookingError(403, "You cannot change this booking");
    const rows =
      scope === "series" && old.series_id
        ? await conn.query(
            "SELECT * FROM booking_reservations WHERE series_id=? FOR UPDATE",
            [old.series_id],
          )
        : current;
    if (rows.some((row) => row.room_id !== r.id))
      throw new BookingError(400, "Series cannot span rooms");
    if (
      rows.some(
        (row) =>
          row.kind === "maintenance" &&
          ["approved", "pending"].includes(row.status),
      )
    )
      requirePermission(p, "manage");
    if (
      ((["cancel", "confirm"].includes(action) && !p.manage) ||
        (action === "remind" && !p.approve) ||
        action === "respond") &&
      rows.some(
        (row) =>
          ["approved", "pending"].includes(row.status) &&
          row.owner_id !== user.id,
      )
    )
      throw new BookingError(
        403,
        "You cannot act for other owners in this series",
      );
    if (!["approved", "pending"].includes(old.status))
      throw new BookingError(409, "Booking is no longer active");
    if (
      ["approve", "reject", "more_info", "respond", "remind"].includes(
        action,
      ) &&
      old.status !== "pending"
    )
      throw new BookingError(409, "This action requires a pending booking");
    if (action === "approve") {
      if (!r.active || !r.area_active)
        throw new BookingError(409, "Cannot approve an inactive room");
      const active = rows.filter((row) =>
          ["approved", "pending"].includes(row.status),
        ),
        overlap = await conflicts(
          conn,
          r,
          active.map((row) => ({
            start: Number(row.start_utc_ms),
            end: Number(row.end_utc_ms),
          })),
          active.map((row) => row.id),
        );
      if (overlap.length)
        throw new BookingError(409, "Approval conflicts", {
          conflicts: overlap,
        });
    }
    for (const row of rows) {
      if (!["approved", "pending"].includes(row.status)) continue;
      if (
        ["approve", "reject", "more_info", "respond", "remind"].includes(
          action,
        ) &&
        row.status !== "pending"
      )
        continue;
      if (!p.manage && r.policy.approvedImmutable && row.status === "approved")
        throw new BookingError(403, "Approved bookings cannot be changed");
      if (action === "confirm" && !r.policy.confirmationEnabled)
        throw new BookingError(400, "Confirmation is disabled");
      if (action === "cancel" && !p.manage && !withinChangeWindow(row, r))
        throw new BookingError(400, "Outside cancellation window");
      if (["more_info", "respond"].includes(action)) {
        await conn.query(
          "INSERT INTO booking_approval_messages (id,reservation_id,author_id,kind,body,created_ms) VALUES (?,?,?,?,?,?)",
          [
            randomUUID(),
            row.id,
            user.id,
            action === "more_info" ? "request" : "response",
            String(reason).trim(),
            Date.now(),
          ],
        );
        await conn.query(
          "UPDATE booking_reservations SET revision=revision+1,last_reminded_ms=? WHERE id=?",
          [Date.now(), row.id],
        );
      } else if (action === "remind")
        await conn.query(
          "UPDATE booking_reservations SET last_reminded_ms=? WHERE id=?",
          [Date.now(), row.id],
        );
      else if (action === "confirm")
        await conn.query(
          "UPDATE booking_reservations SET confirmed=TRUE,revision=revision+1 WHERE id=?",
          [row.id],
        );
      else
        await conn.query(
          "UPDATE booking_reservations SET status=?,revision=revision+1 WHERE id=?",
          [
            { cancel: "cancelled", approve: "approved", reject: "rejected" }[
              action
            ],
            row.id,
          ],
        );
      if (action === "cancel" && scope === "occurrence" && row.series_id) {
        const rules = await conn.query(
          "SELECT rule FROM booking_series WHERE id=? FOR UPDATE",
          [row.series_id],
        );
        const rule = json(rules[0].rule);
        rule.exceptions = [
          ...new Set([
            ...(rule.exceptions || []),
            DateTime.fromMillis(Number(row.start_utc_ms), {
              zone: r.timezone,
            }).toISODate(),
          ]),
        ];
        await conn.query("UPDATE booking_series SET rule=? WHERE id=?", [
          JSON.stringify(rule),
          row.series_id,
        ]);
      }
      await audit(conn, user, r.id, row.id, action, {
        reason: String(reason).slice(0, 2000),
      });
      await queueMail(conn, r, row.owner_id, row.id, action);
    }
    return { success: true };
  };
  return connection ? work(connection) : transaction(work);
}
module.exports = {
  BookingError,
  json,
  defaults,
  parse,
  metadataSchema,
  contactSchema,
  policySchema,
  bookingSchema,
  transaction,
  room,
  schedulingOptions,
  effectivePolicy,
  resolvePolicy,
  permissions,
  requirePermission,
  audit,
  fromLocal,
  expand,
  policyCheck,
  operatingWindow,
  roundsBookings,
  normalizeBookingRange,
  withinChangeWindow,
  redacted,
  storedPrivacy,
  effectivePrivacy,
  canRemind,
  conflicts,
  listRooms,
  listBookings,
  writeBooking,
  seriesRevision,
  actionBooking,
};
