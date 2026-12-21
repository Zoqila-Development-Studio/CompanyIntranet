const entryFields = require("./entry-fields");
const express = require("express");
const { randomUUID } = require("crypto");
const { DateTime } = require("luxon");
const s = require("./service");
const roomFields = require("./room-field-values");
const router = express.Router();
const standardRoomColumns = new Set([
  "id",
  "disabled",
  "area_id",
  "room_name",
  "name",
  "sort_key",
  "description",
  "capacity",
  "room_admin_email",
  "admin_emails",
  "invalid_types",
  "custom_html",
  "equipment",
]);
function sourceRoomFields(row, config) {
  const supplied = {};
  for (const field of config.definitions)
    if (
      field.source_column &&
      standardRoomColumns.has(field.source_column.toLowerCase())
    )
      throw new roomFields.RoomFieldError(
        400,
        `Custom room source column ${field.source_column} overlaps a standard room field`,
      );
  const columns = new Map(
    config.definitions.map((field) => [
      field.source_column || field.key,
      field,
    ]),
  );
  for (const key of Object.keys(row)) {
    if (standardRoomColumns.has(key)) continue;
    const field = columns.get(key);
    if (!field)
      throw new roomFields.RoomFieldError(
        400,
        `Unmapped custom room column: ${key}. Configure its typed field and source column before importing`,
      );
    let value = row[key];
    if (field.type === "boolean" && value !== null) {
      if ([0, "0", false].includes(value)) value = false;
      else if ([1, "1", true].includes(value)) value = true;
    }
    supplied[field.key] = value;
  }
  return roomFields.values(
    config.definitions,
    supplied,
    {},
    { allowRetired: true },
  );
}
function sourceMetadata(row, type) {
  const value = row[type + "_admin_email"] ?? row.admin_emails ?? "";
  const contacts =
    typeof value === "string" ? (value.trim() ? value.split(",") : []) : value;
  return s.parse(
    s.metadataSchema.pick({
      sort_key: true,
      admin_emails: true,
      description: true,
    }),
    {
      sort_key: row.sort_key === undefined ? "" : row.sort_key,
      admin_emails: contacts,
      ...(type === "room" ? { description: row.description ?? "" } : {}),
    },
  );
}

function areaPolicy(a, types, customFields) {
  const hhmm = (hour, minute) =>
    String(Number(hour) || 0).padStart(2, "0") +
    ":" +
    String(Number(minute) || 0).padStart(2, "0");
  const policy = {
    open: hhmm(a.morningstarts ?? 7, a.morningstarts_minutes),
    close: (() => {
      const end =
        (Number(a.eveningends ?? 18) * 60 +
          Number(a.eveningends_minutes ?? (a.eveningends == null ? 30 : 0))) *
          60 +
        Number(a.resolution || 1800);
      if (end === 86400) return "24:00";
      const seconds = end % 86400;
      return (
        hhmm(Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60)) +
        (seconds % 60 ? ":" + String(seconds % 60).padStart(2, "0") : "")
      );
    })(),
    slotMinutes: Number(a.resolution || 1800) / 60,
    slotAlignment: "round",
    timesAlongTop: !!Number(a.times_along_top),
    defaultDurationMinutes: Number(a.default_duration || 3600) / 60,
    defaultAllDay: !!Number(a.default_duration_all_day),
    types: types.length ? types : ["I", "E"],
    approvals: !!Number(a.approval_enabled),
    privateEnabled: !!Number(a.private_enabled),
    privateDefault: !!Number(a.private_default),
    privateMandatory: !!Number(a.private_mandatory),
    privateOverride: ["none", "private", "public"].includes(a.private_override)
      ? a.private_override
      : "none",
    confirmedDefault:
      a.confirmed_default == null ? true : !!Number(a.confirmed_default),
    confirmationEnabled: !!Number(a.confirmation_enabled),
    remindersEnabled: !!Number(a.reminders_enabled),
    customFields,
    quotas: {},
    measureMaxToStart: false,
  };
  if (Number(a.enable_periods)) {
    const source =
      typeof a.periods === "string" ? JSON.parse(a.periods) : a.periods;
    if (!source || !Object.keys(source).length)
      throw new s.BookingError(400, "Period definitions are required");
    policy.periods = Array.isArray(source)
      ? source.map((name) => ({ name }))
      : Object.entries(source).map(([name, times]) => {
          if (!Array.isArray(times) || times.length !== 2)
            throw new s.BookingError(
              400,
              "Invalid source period clock mapping",
            );
          return {
            name,
            ...(times[0] !== null || times[1] !== null
              ? { start: times[0], end: times[1] }
              : {}),
          };
        });
    policy.maxDurationPeriods = Number(a.max_duration_enabled)
      ? Number(a.max_duration_periods ?? 2)
      : null;
    policy.periodBookingOpens = a.periods_booking_opens || "00:00";
  }
  for (const [flag, field, value, divisor] of [
    ["max_duration_enabled", "maxDurationMinutes", "max_duration_secs", 60],
    [
      "min_create_ahead_enabled",
      "minAdvanceMinutes",
      "min_create_ahead_secs",
      60,
    ],
    [
      "max_create_ahead_enabled",
      "maxAdvanceDays",
      "max_create_ahead_secs",
      86400,
    ],
    [
      "min_delete_ahead_enabled",
      "minCancelMinutes",
      "min_delete_ahead_secs",
      60,
    ],
    [
      "max_delete_ahead_enabled",
      "maxCancelDays",
      "max_delete_ahead_secs",
      86400,
    ],
  ]) {
    if (Number(a.enable_periods) && field === "maxDurationMinutes") {
      policy[field] = null;
      continue;
    }
    if (a[flag] !== undefined && a[flag] !== null)
      policy[field] = Number(a[flag]) ? Number(a[value]) / divisor : null;
  }
  for (const interval of ["day", "week", "month", "year", "future"]) {
    const limit = {};
    if (Number(a["max_per_" + interval + "_enabled"]))
      limit.count = Number(a["max_per_" + interval]);
    if (Number(a["max_secs_per_" + interval + "_enabled"]))
      limit.minutes = Number(a["max_secs_per_" + interval]) / 60;
    if (Object.keys(limit).length) policy.quotas[interval] = limit;
  }
  return s.parse(s.policySchema, policy);
}
function recurrence(rep, zone, entries) {
  const frequency = { 1: "daily", 2: "weekly", 3: "monthly", 4: "yearly" }[
    Number(rep.rep_type)
  ];
  if (!frequency) throw Error("Unsupported MRBS recurrence type");
  const rule = {
    frequency,
    overflow: "clamp",
    interval: Number(rep.rep_interval) || 1,
    count: 366,
    until: DateTime.fromSeconds(Number(rep.end_date), { zone }).toISODate(),
    exceptions: [],
  };
  if (frequency === "weekly")
    rule.weekdays = String(rep.rep_opt || "")
      .split("")
      .flatMap((v, i) => (v === "1" ? [i] : []));
  if (frequency === "monthly") {
    if (rep.month_absolute) rule.monthDay = Number(rep.month_absolute);
    else if (rep.month_relative) {
      const relative = /^(-?[1-5])(SU|MO|TU|WE|TH|FR|SA)$/.exec(
        rep.month_relative,
      );
      if (!relative) throw Error("Invalid MRBS monthly recurrence");
      rule.nthWeekday = {
        nth: Number(relative[1]),
        day: ["SU", "MO", "TU", "WE", "TH", "FR", "SA"].indexOf(relative[2]),
      };
    }
  }
  const input = {
    start: new Date(Number(rep.start_time) * 1000).toISOString(),
    end: new Date(Number(rep.end_time) * 1000).toISOString(),
    recurrence: rule,
  };
  const expected = s.expand(input, zone),
    actual = new Set(
      entries
        .filter((e) => Number(e.repeat_id) === Number(rep.id))
        .map((e) =>
          DateTime.fromSeconds(Number(e.start_time), { zone }).toISODate(),
        ),
    );
  if (
    expected.length === 366 &&
    DateTime.fromMillis(expected.at(-1).start, { zone }).toISODate() <
      rule.until
  )
    throw Error("Source series exceeds the native 366-occurrence limit");
  rule.count = expected.length;
  rule.exceptions = expected
    .filter(
      (o) => !actual.has(DateTime.fromMillis(o.start, { zone }).toISODate()),
    )
    .map((o) => DateTime.fromMillis(o.start, { zone }).toISODate());
  return {
    ...rule,
    source: "mrbs",
    source_rule: rep,
    anchor: { start: input.start, end: input.end },
  };
}

// Accept data-only exports, never SQL or MRBS user/password tables.
async function dryRun(conn, user, input) {
  if (user.role !== "admin")
    throw new s.BookingError(403, "Administrator required");
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new s.BookingError(400, "Expected a data-only export object");
  if (
    !Object.hasOwn(input, "data") ||
    Object.keys(input).some(
      (key) => !["source", "data", "owners", "site", "timezone", "entry_fields"].includes(key),
    )
  )
    throw new s.BookingError(
      400,
      "Expected a data-only export with source/data/owners/site/timezone/entry_fields headers only; remove unsupported fields, accounts and passwords",
    );
  const source = input.source ?? "mrbs";
  if (typeof source !== "string" || !/^[a-zA-Z0-9._-]{1,60}$/.test(source))
    throw new s.BookingError(
      400,
      "Source must be 1–60 letters, digits, dots, underscores or hyphens",
    );
  const data = input.data;
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new s.BookingError(400, "Expected export data tables");
  if (
    Object.keys(data).some(
      (k) =>
        ![
          "areas",
          "rooms",
          "entries",
          "repeats",
          "mrbs_area",
          "mrbs_room",
          "mrbs_entry",
          "mrbs_repeat",
        ].includes(k),
    ) ||
    input.passwords !== undefined
  )
    throw new s.BookingError(
      400,
      "Export only areas, rooms, entries and repeats; remove accounts, passwords and unsupported tables",
    );
  if (
    input.owners !== undefined &&
    (!input.owners ||
      typeof input.owners !== "object" ||
      Array.isArray(input.owners) ||
      Object.values(input.owners).some(
        (v) => typeof v !== "string" || !v.trim() || v.length > 255,
      ))
  )
    throw new s.BookingError(
      400,
      "Owner mappings must map source names to native IDs or emails",
    );
  for (const [name, alias] of [
    ["areas", "mrbs_area"],
    ["rooms", "mrbs_room"],
    ["entries", "mrbs_entry"],
    ["repeats", "mrbs_repeat"],
  ])
    if (Object.hasOwn(data, name) && Object.hasOwn(data, alias))
      throw new s.BookingError(400, "Use one table name for " + name);
  const table = (name, alias) =>
    Object.hasOwn(data, name)
      ? data[name]
      : Object.hasOwn(data, alias)
        ? data[alias]
        : [];
  const areas = table("areas", "mrbs_area"),
    rooms = table("rooms", "mrbs_room"),
    entries = table("entries", "mrbs_entry"),
    repeats = table("repeats", "mrbs_repeat");
  if (
    ![areas, rooms, entries, repeats].every(Array.isArray) ||
    entries.length > 50000 ||
    repeats.length > 50000 ||
    rooms.length > 10000 ||
    areas.length > 1000 ||
    [areas, rooms, entries, repeats].some((rows) =>
      rows.some((row) => !row || typeof row !== "object" || Array.isArray(row)),
    )
  )
    throw new s.BookingError(400, "Invalid or oversized export");
  const users = await conn.query(
    "SELECT id,email,name FROM users WHERE status='active'",
  );
  const unmatched = [],
    errors = [],
    conflicts = [],
    plan = { areas: [], rooms: [], series: [], bookings: [] },
    mapping = {
      areas: Object.create(null),
      rooms: Object.create(null),
      series: Object.create(null),
    };
  // Source identities are positive MRBS integers. Validate before assigning any
  // mapping or querying native source keys, including numeric/string aliases.
  for (const [kind, rows] of [
    ["area", areas],
    ["room", rooms],
    ["entry", entries],
    ["series", repeats],
  ]) {
    const ids = new Set();
    for (const row of rows) {
      const id = row.id;
      if (
        !(
          (typeof id === "number" && Number.isSafeInteger(id) && id > 0) ||
          (typeof id === "string" && /^[1-9]\d{0,14}$/.test(id))
        )
      )
        errors.push({
          kind,
          error: "Source IDs must be positive safe integers",
        });
      else if (ids.has(String(id)))
        errors.push({ kind, id, error: "Duplicate source ID" });
      else ids.add(String(id));
    }
  }
  if (errors.length)
    return {
      source,
      counts: { areas: 0, rooms: 0, series: 0, bookings: 0, skipped: 0 },
      unmatched,
      errors,
      conflicts,
      plan,
    };
  const sourceRooms = new Map(rooms.map((r) => [String(r.id), r]));
  const sourceSeries = new Map(repeats.map((r) => [String(r.id), r]));
  const validEpoch = (value) => {
    if (
      !["number", "string"].includes(typeof value) ||
      value === "" ||
      !Number.isSafeInteger(Number(value))
    )
      return false;
    const date = new Date(Number(value) * 1000);
    return (
      Number.isFinite(date.getTime()) &&
      date.getUTCFullYear() >= 1 &&
      date.getUTCFullYear() <= 9999
    );
  };
  const customKeys = [
    ...new Set(entries.flatMap((e) => Object.keys(e))),
  ].filter(
    (k) =>
      ![
        "id",
        "start_time",
        "end_time",
        "entry_type",
        "repeat_id",
        "room_id",
        "timestamp",
        "create_by",
        "modified_by",
        "name",
        "type",
        "description",
        "status",
        "reminded",
        "info_time",
        "info_user",
        "info_text",
        "ical_uid",
        "ical_sequence",
        "ical_recur_id",
        "allow_registration",
        "registrant_limit",
        "registrant_limit_enabled",
        "registration_opens",
        "registration_opens_enabled",
        "registration_closes",
        "registration_closes_enabled",
      ].includes(k),
  );
  if (
    customKeys.some((k) => !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k)) ||
    customKeys.length > 20
  )
    throw new s.BookingError(400, "Unsupported custom booking fields");
  const entryMetadata = input.entry_fields || {};
  if (!entryMetadata || typeof entryMetadata !== "object" || Array.isArray(entryMetadata) ||
      Object.keys(entryMetadata).some((key) => !["defaults", "areas"].includes(key)) ||
      (entryMetadata.areas !== undefined && (!entryMetadata.areas || typeof entryMetadata.areas !== "object" || Array.isArray(entryMetadata.areas))))
    throw new s.BookingError(400, "Invalid data-only custom entry metadata sidecar");
  if (Object.keys(entryMetadata.areas || {}).some((id) => !areas.some((area) => String(area.id) === id)))
    throw new s.BookingError(400, "Custom entry metadata references an unknown source area");
  if (entryMetadata.defaults !== undefined) {
    try { entryFields.importedDefinitions(entryMetadata.defaults); }
    catch (error) { throw new s.BookingError(400, "Invalid default entry metadata: " + error.message); }
  }
  const definitionsFor = (area) => {
    const configured = entryMetadata.areas?.[String(area.id)] ?? entryMetadata.defaults;
    const definitions = configured === undefined ? [] : entryFields.importedDefinitions(configured);
    return [...definitions, ...customKeys.filter((key) => !definitions.some((field) => field.key === key))
      .map((key) => ({ key, label: key, required: false, hidden: true }))];
  };
  const types = [...new Set(entries.map((e) => String(e.type || "I")))];
  const key = (kind, id) => `${source}:${kind}:${id}`;
  for (const a of areas) {
    if (
      typeof (a.area_name ?? a.name) !== "string" ||
      !(a.area_name ?? a.name).trim() ||
      (a.area_name ?? a.name).length > 120
    ) {
      errors.push({
        area: a.id,
        error: "Area name must contain 1–120 characters",
      });
      continue;
    }
    const zone = a.timezone || input.timezone || "Africa/Johannesburg";
    if (!DateTime.now().setZone(zone).isValid) {
      errors.push({ area: a.id, error: "Invalid timezone" });
      continue;
    }
    const existing = await conn.query(
      "SELECT id FROM booking_areas WHERE source_id=?",
      [key("area", a.id)],
    );
    const id = existing[0]?.id || randomUUID();
    let policy, metadata, site;
    try {
      site = s.parse(s.metadataSchema.pick({ site: true }), {
        site: a.site ?? input.site ?? "MRBS import",
      }).site;
      metadata = sourceMetadata(a, "area");
      policy = areaPolicy(
        a,
        types,
        definitionsFor(a),
      );
      // Retain source timestamps and raw settings; validate against the current
      // scheduling override under the same locks used by import apply.
      await s.resolvePolicy(conn, { ...s.defaults, ...policy });
    } catch (e) {
      errors.push({ area: a.id, error: e.message });
      continue;
    }
    mapping.areas[a.id] = id;
    plan.areas.push({
      ...metadata,
      id,
      source_id: key("area", a.id),
      exists: !!existing.length,
      name: a.area_name || a.name,
      site,
      timezone: zone,
      active: !Number(a.disabled),
      policy,
    });
  }
  const roomFieldConfig = await roomFields.configuration(conn);
  for (const r of rooms) {
    if (
      typeof (r.room_name ?? r.name) !== "string" ||
      !(r.room_name ?? r.name).trim() ||
      (r.room_name ?? r.name).length > 120 ||
      !Number.isInteger(Number(r.capacity ?? 0)) ||
      Number(r.capacity ?? 0) < 0 ||
      Number(r.capacity ?? 0) > 100000 ||
      (r.equipment !== undefined &&
        (!Array.isArray(r.equipment) ||
          r.equipment.length > 50 ||
          r.equipment.some((v) => typeof v !== "string" || v.length > 120)))
    ) {
      errors.push({
        room: r.id,
        error: "Invalid room name, capacity or equipment",
      });
      continue;
    }
    if (!mapping.areas[r.area_id]) {
      errors.push({ room: r.id, error: "Unmapped area" });
      continue;
    }
    const existing = await conn.query(
      "SELECT id FROM booking_rooms WHERE source_id=?",
      [key("room", r.id)],
    );
    let metadata;
    try {
      metadata = {
        ...sourceMetadata(r, "room"),
        custom_fields: sourceRoomFields(r, roomFieldConfig),
      };
    } catch (e) {
      errors.push({ room: r.id, error: e.message });
      continue;
    }
    const id = existing[0]?.id || randomUUID();
    mapping.rooms[r.id] = id;
    plan.rooms.push({
      ...metadata,
      id,
      area_id: mapping.areas[r.area_id],
      source_id: key("room", r.id),
      exists: !!existing.length,
      name: r.room_name || r.name,
      capacity: Number(r.capacity) || 0,
      equipment: r.equipment || [],
      active: !Number(r.disabled),
    });
  }
  const ownerFor = (e) => {
    const mapped =
      input.owners && Object.hasOwn(input.owners, e.create_by)
        ? input.owners[e.create_by]
        : undefined;
    return users.find(
      (u) =>
        u.id === mapped ||
        u.email.toLowerCase() ===
          String(mapped || e.create_by || "").toLowerCase(),
    );
  };
  for (const rep of repeats) {
    const owner = ownerFor(rep);
    if (!owner) {
      unmatched.push({ owner: rep.create_by, series: rep.id });
      continue;
    }
    const existing = await conn.query(
      "SELECT id FROM booking_series WHERE source_id=?",
      [key("series", rep.id)],
    );
    const id = existing[0]?.id || randomUUID();
    const sourceRoom = sourceRooms.get(String(rep.room_id)),
      area = plan.areas.find(
        (a) => a.id === mapping.areas[sourceRoom?.area_id],
      );
    if (!area) {
      errors.push({ series: rep.id, error: "Unmapped series area" });
      continue;
    }
    let rule;
    try {
      if (
        !validEpoch(rep.start_time) ||
        !validEpoch(rep.end_time) ||
        !validEpoch(rep.end_date) ||
        Number(rep.end_time) <= Number(rep.start_time) ||
        Number(rep.end_date) < Number(rep.start_time)
      )
        throw Error("Invalid source recurrence time range");
      rule = recurrence(rep, area.timezone, entries);
    } catch (e) {
      errors.push({ series: rep.id, error: e.message });
      continue;
    }
    mapping.series[rep.id] = id;
    plan.series.push({
      id,
      source_id: key("series", rep.id),
      exists: !!existing.length,
      owner_id: owner.id,
      rule,
    });
  }
  for (const entry of entries) {
    const owner = ownerFor(entry);
    if (!owner) {
      unmatched.push({ owner: entry.create_by, entry: entry.id });
      continue;
    }
    const r = plan.rooms.find((r) => r.id === mapping.rooms[entry.room_id]);
    if (!r) {
      errors.push({ entry: entry.id, error: "Unmapped room" });
      continue;
    }
    if (entry.repeat_id && !mapping.series[entry.repeat_id]) {
      errors.push({ entry: entry.id, error: "Unmapped recurring series" });
      continue;
    }
    if (
      entry.repeat_id &&
      String(sourceSeries.get(String(entry.repeat_id))?.room_id) !==
        String(entry.room_id)
    ) {
      errors.push({
        entry: entry.id,
        error: "Recurring entry room differs from its source series",
      });
      continue;
    }
    const start = Number(entry.start_time) * 1000,
      end = Number(entry.end_time) * 1000;
    if (
      !validEpoch(entry.start_time) ||
      !validEpoch(entry.end_time) ||
      end <= start
    ) {
      errors.push({ entry: entry.id, error: "Invalid time range" });
      continue;
    }
    if (
      (entry.name != null &&
        (typeof entry.name !== "string" || entry.name.length > 200)) ||
      (entry.description != null &&
        (typeof entry.description !== "string" ||
          entry.description.length > 20000)) ||
      (entry.type != null &&
        (typeof entry.type !== "string" || entry.type.length > 40)) ||
      customKeys.some(
        (k) =>
          entry[k] != null &&
          (!["string", "number", "boolean"].includes(typeof entry[k]) ||
            String(entry[k]).length > 2000),
      )
    ) {
      errors.push({
        entry: entry.id,
        error: "Invalid or oversized booking text/custom fields",
      });
      continue;
    }
    const existing = await conn.query(
      "SELECT id FROM booking_reservations WHERE source_id=?",
      [key("entry", entry.id)],
    );
    const item = {
      id: existing[0]?.id || randomUUID(),
      source_id: key("entry", entry.id),
      exists: !!existing.length,
      room_id: r.id,
      owner_id: owner.id,
      series_id: mapping.series[entry.repeat_id] || null,
      start,
      end,
      title: entry.name || "Imported booking",
      notes: entry.description || "",
      type: entry.type || "I",
      private: !!(Number(entry.status) & 1),
      confirmed: !(Number(entry.status) & 4),
      status: Number(entry.status) & 2 ? "pending" : "approved",
      fields: Object.fromEntries(
        customKeys.map((k) => [k, String(entry[k] ?? "")]),
      ),
    };
    if (!item.exists) {
      if (r.exists) {
        const overlap = await s.conflicts(
          conn,
          {
            id: r.id,
            timezone: plan.areas.find((a) => a.id === r.area_id).timezone,
          },
          [{ start, end }],
        );
        if (overlap.length)
          conflicts.push({ source_id: item.source_id, dates: overlap });
      }
    }
    plan.bookings.push(item);
  }
  // A sweep detects every overlapping record without building O(n²) pairs for
  // a malformed 50k-row export. One witnessed overlap per record is sufficient
  // to reject the complete transaction; adjacency remains legal.
  const ordered = plan.bookings
    .filter((b) => !b.exists)
    .sort(
      (a, b) =>
        a.room_id.localeCompare(b.room_id) ||
        a.start - b.start ||
        a.end - b.end,
    );
  let previous;
  for (const item of ordered) {
    if (!previous || previous.room_id !== item.room_id) previous = item;
    else {
      if (previous.end > item.start)
        conflicts.push({
          source_id: item.source_id,
          other: previous.source_id,
          date: new Date(item.start).toISOString(),
        });
      if (item.end > previous.end) previous = item;
    }
  }
  return {
    source,
    counts: {
      areas: plan.areas.length,
      rooms: plan.rooms.length,
      series: plan.series.length,
      bookings: plan.bookings.length,
      skipped: plan.bookings.filter((x) => x.exists).length,
    },
    unmatched,
    errors,
    conflicts,
    plan,
  };
}
async function importExport(user, input, apply = false) {
  if (
    apply &&
    (process.env.BOOKING_IMPORT_APPLY_ENABLED !== "true" ||
      process.env.NODE_ENV === "production")
  )
    throw new s.BookingError(403, "Import apply is disabled. Dry run only");
  return s.transaction(async (conn) => {
    // Lock existing areas and rooms before planning, then use the same lock invariant
    // for every insert. Import is all-or-nothing and repeat source IDs are unique.
    if (apply) {
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      await conn.query("SELECT id FROM booking_areas ORDER BY id FOR UPDATE");
      await conn.query("SELECT id FROM booking_rooms ORDER BY id FOR UPDATE");
    }
    const result = await dryRun(conn, user, input);
    if (!apply) return result;
    if (
      result.unmatched.length ||
      result.errors.length ||
      result.conflicts.length
    )
      throw new s.BookingError(
        409,
        "Import rejected atomically; resolve the dry-run findings",
        { conflicts: result.conflicts },
      );
    const p = result.plan;
    for (const a of p.areas.filter((x) => !x.exists))
      await conn.query(
        "INSERT INTO booking_areas (id,name,site,timezone,active,policy,source_id,sort_key,admin_emails) VALUES (?,?,?,?,?,?,?,?,?)",
        [
          a.id,
          a.name,
          a.site,
          a.timezone,
          a.active,
          JSON.stringify(a.policy),
          a.source_id,
          a.sort_key,
          JSON.stringify(a.admin_emails),
        ],
      );
    for (const r of p.rooms.filter((x) => !x.exists))
      await conn.query(
        "INSERT INTO booking_rooms (id,area_id,name,capacity,equipment,active,policy,source_id,sort_key,admin_emails,description,custom_fields) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        [
          r.id,
          r.area_id,
          r.name,
          r.capacity,
          JSON.stringify(r.equipment),
          r.active,
          "{}",
          r.source_id,
          r.sort_key,
          JSON.stringify(r.admin_emails),
          r.description,
          JSON.stringify(r.custom_fields),
        ],
      );
    for (const rep of p.series.filter((x) => !x.exists))
      await conn.query(
        "INSERT INTO booking_series (id,owner_id,rule,source_id) VALUES (?,?,?,?)",
        [rep.id, rep.owner_id, JSON.stringify(rep.rule), rep.source_id],
      );
    for (const b of p.bookings.filter((x) => !x.exists)) {
      const r = await s.room(conn, b.room_id, true);
      const overlap = await s.conflicts(conn, r, [
        { start: b.start, end: b.end },
      ]);
      if (overlap.length)
        throw new s.BookingError(409, "Concurrent import conflict", {
          conflicts: overlap,
        });
      await conn.query(
        `INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,type,private,confirmed,status,fields,source_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          b.id,
          b.room_id,
          b.owner_id,
          b.series_id,
          b.start,
          b.end,
          b.title,
          b.notes,
          b.type,
          b.private,
          b.confirmed,
          b.status,
          JSON.stringify(b.fields),
          b.source_id,
        ],
      );
      await s.audit(conn, user, b.room_id, b.id, "imported", {
        source_id: b.source_id,
      });
    }
    return { ...result, applied: true };
  });
}
router.post("/imports/mrbs/dry-run", async (req, res, next) => {
  try {
    res.json({ success: true, data: await importExport(req.user, req.body) });
  } catch (e) {
    next(e);
  }
});
module.exports = { router, dryRun, importExport, areaPolicy, recurrence };
