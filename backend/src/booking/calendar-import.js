const express = require("express");
const { randomUUID, createHash } = require("crypto");
const { gunzipSync } = require("zlib");
const { TextDecoder } = require("util");
const AdmZip = require("adm-zip");
const Bunzip = require("seek-bzip");
const ICAL = require("ical.js");
const { DateTime } = require("luxon");
const s = require("./service");
const router = express.Router();
const MAX_BYTES = 8 * 1024 * 1024;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const invalid = (message) => {
  throw new s.BookingError(400, message);
};

function decodeUpload(input) {
  let bytes;
  if (typeof input.calendar === "string")
    bytes = Buffer.from(input.calendar, "utf8");
  else if (
    typeof input.base64 === "string" &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(input.base64)
  )
    bytes = Buffer.from(input.base64, "base64");
  else invalid("Supply a calendar file");
  if (bytes.length > MAX_BYTES) invalid("Calendar input exceeds 8 MB");
  let files = [bytes];
  try {
    const format = input.format || "ics";
    if (format === "gzip")
      files = [gunzipSync(bytes, { maxOutputLength: MAX_BYTES })];
    else if (format === "bzip2") {
      const output = Buffer.alloc(MAX_BYTES);
      let position = 0;
      Bunzip.decode(bytes, {
        writeByte(byte) {
          if (position >= MAX_BYTES)
            invalid("Decompressed calendar exceeds 8 MB");
          output[position++] = byte;
        },
      });
      files = [output.subarray(0, position)];
    } else if (format === "zip") {
      const entries = new AdmZip(bytes)
        .getEntries()
        .filter((e) => !e.isDirectory);
      if (
        !entries.length ||
        entries.length > 20 ||
        entries.some((e) => !/\.ics$/i.test(e.entryName))
      )
        invalid("ZIP files may contain at most 20 .ics calendars");
      if (entries.reduce((n, e) => n + e.header.size, 0) > MAX_BYTES)
        invalid("Decompressed calendars exceed 8 MB");
      // AdmZip's inflater has no output bound for an expected size of zero.
      // An empty .ics is invalid; reject it before calling the inflater.
      if (entries.some((entry) => entry.header.size <= 0))
        invalid("ZIP calendars must have a nonzero declared size");
      files = entries.map((e) => e.getData());
    } else if (format !== "ics") invalid("Unsupported calendar format");
    if (files.reduce((n, b) => n + b.length, 0) > MAX_BYTES)
      invalid("Decompressed calendars exceed 8 MB");
    return files.map((b) =>
      new TextDecoder("utf-8", { fatal: true }).decode(b),
    );
  } catch (e) {
    if (e instanceof s.BookingError) throw e;
    invalid("Invalid or oversized compressed calendar");
  }
}

async function loadURL(conn, input) {
  if (!input.url) return decodeUpload(input);
  let url;
  try {
    url = new URL(input.url);
  } catch {
    invalid("Invalid calendar URL");
  }
  const config = await conn.query(
    "SELECT policy FROM booking_global_policy WHERE id=1",
  );
  const policy = config.length ? s.json(config[0].policy) : {};
  const hosts = policy.importHosts || [];
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !hosts.includes(url.host.toLowerCase())
  )
    throw new s.BookingError(
      403,
      "Calendar URL host is not explicitly allowed by the administrator",
    );
  // No redirects: an allowed host must not redirect into an unapproved service.
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    invalid("Calendar URL could not be fetched; redirects are not followed");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      await response.body.cancel().catch(() => {});
      invalid("Calendar download exceeds 8 MB");
    }
    chunks.push(Buffer.from(chunk));
  }
  return decodeUpload({
    base64: Buffer.concat(chunks).toString("base64"),
    format: input.format || "ics",
  });
}

function timezoneFor(id, component, fallback) {
  id = id || fallback;
  if (["UTC", "Etc/UTC", "Z"].includes(id)) return ICAL.Timezone.utcTimezone;
  const definition = component
    .getAllSubcomponents("vtimezone")
    .find((c) => c.getFirstPropertyValue("tzid") === id);
  if (definition) return new ICAL.Timezone({ component: definition, tzid: id });
  if (!DateTime.now().setZone(id).isValid)
    invalid("Unknown timezone " + id + "; include its VTIMEZONE definition");
  const timezone = new ICAL.Timezone({ tzid: id });
  timezone.utcOffset = (time) =>
    DateTime.fromObject(
      {
        year: time.year,
        month: time.month,
        day: time.day,
        hour: time.hour || 0,
        minute: time.minute || 0,
        second: time.second || 0,
      },
      { zone: id },
    ).offset * 60;
  return timezone;
}

function calendarEvents(calendars, room) {
  const groups = new Map();
  for (const text of calendars) {
    let component;
    try {
      component = new ICAL.Component(ICAL.parse(text));
    } catch {
      invalid("Invalid iCalendar data");
    }
    if (component.name !== "vcalendar")
      invalid("A VCALENDAR component is required");
    const components = component.getAllSubcomponents("vevent");
    if (components.length > 5000) invalid("Too many calendar events");
    // Bind floating/IANA times locally. Do not mutate the global ICAL timezone
    // registry: a custom timezone in one upload must not affect another request.
    for (const entry of components)
      for (const name of [
        "dtstart",
        "dtend",
        "recurrence-id",
        "rdate",
        "exdate",
      ])
        for (const property of entry.getAllProperties(name))
          for (const value of property.getValues()) {
            const bind = (time) => {
              if (time?.icaltype === "date-time" || time?.icaltype === "date") {
                if (time.zone?.tzid !== "UTC")
                  time.zone = timezoneFor(
                    property.getParameter("tzid"),
                    component,
                    room.timezone,
                  );
              }
            };
            if (value?.start) {
              bind(value.start);
              bind(value.end);
            } else bind(value);
          }
    for (const entry of components) {
      const uid = String(entry.getFirstPropertyValue("uid") || "");
      if (!uid || uid.length > 255)
        invalid("Every event requires a UID up to 255 characters");
      if (!groups.has(uid)) groups.set(uid, []);
      groups.get(uid).push(entry);
    }
  }
  const result = [];
  let totalOccurrences = 0;
  for (const [uid, entries] of groups) {
    const roots = entries.filter((c) => !c.hasProperty("recurrence-id"));
    if (roots.length !== 1)
      invalid("Each UID must have exactly one master event: " + uid);
    const root = roots[0],
      sequence = Number(root.getFirstPropertyValue("sequence") || 0);
    if (!Number.isSafeInteger(sequence) || sequence < 0)
      invalid("Invalid event SEQUENCE");
    const cancelled = root.getFirstPropertyValue("status") === "CANCELLED";
    const event = new ICAL.Event(root, {
      exceptions: entries.filter((c) => c !== root),
      strictExceptions: true,
    });
    const occurrences = [];
    if (!cancelled) {
      if (!event.startDate) invalid("Every active event requires DTSTART");
      const iterator = event.iterator();
      let recurrence,
        attempts = 0;
      while ((recurrence = iterator.next())) {
        if (++attempts > 5000) invalid("Recurrence expansion limit reached");
        if (occurrences.length >= 366)
          invalid(
            "Recurrence exceeds 366 occurrences; use a finite COUNT/UNTIL or a smaller export",
          );
        const details = event.getOccurrenceDetails(recurrence),
          item = details.item;
        if (item.component.getFirstPropertyValue("status") === "CANCELLED")
          continue;
        const start = details.startDate.toJSDate().getTime(),
          end = details.endDate.toJSDate().getTime();
        if (!Number.isFinite(start) || end <= start)
          invalid("Invalid calendar time range for " + uid);
        if (++totalOccurrences > 5000)
          invalid("Calendar batch exceeds 5000 reservations; split the export");
        const organiser =
          item.component.getFirstPropertyValue("organizer") ||
          root.getFirstPropertyValue("organizer");
        const property = (name) =>
          item.component.hasProperty(name)
            ? item.component.getFirstPropertyValue(name)
            : root.getFirstPropertyValue(name);
        occurrences.push({
          key: recurrence.toString(),
          start,
          end,
          title: String(property("summary") || "Imported booking").slice(
            0,
            200,
          ),
          notes: String(property("description") ?? "").slice(0, 20000),
          private: ["PRIVATE", "CONFIDENTIAL"].includes(
            String(property("class") || "").toUpperCase(),
          ),
          type: property("x-mrbs-type") === null ? null : String(property("x-mrbs-type")),
          fields: Object.fromEntries((room.policy?.customFields || []).map((field) => {
            const value = String(property("x-mrbs-" + field.key.toLowerCase().replace(/_/g, "-")) ?? "");
            if (value.length > 2000) invalid(`Custom field ${field.key} exceeds 2000 characters`);
            return [field.key, value];
          })),
          confirmed: property("status") !== "TENTATIVE",
          organiser: organiser
            ? String(organiser)
                .replace(/^mailto:/i, "")
                .toLowerCase()
            : null,
        });
        if (!event.isRecurring()) break;
      }
    }
    result.push({
      uid,
      sequence,
      cancelled,
      unsupported_properties: [...new Set(entries.flatMap((entry) => entry.getAllProperties().map((property) => property.name)).filter((name) =>
        name.startsWith("x-mrbs-") && name !== "x-mrbs-type" &&
        !(room.policy?.customFields || []).some((field) => name === "x-mrbs-" + field.key.toLowerCase().replace(/_/g, "-"))))],
      recurring: event.isRecurring(),
      anchor:
        root.hasProperty("dtstart") && event.endDate
          ? {
              start: event.startDate.toJSDate().toISOString(),
              end: event.endDate.toJSDate().toISOString(),
            }
          : null,
      occurrences,
      calendar: entries.map((e) => e.toJSON()),
      digest: digest(
        JSON.stringify({
          cancelled,
          recurring: event.isRecurring(),
          occurrences,
        }),
      ),
    });
  }
  return result;
}

async function importCalendar(user, input, apply = false) {
  if (!input.room_id) invalid("Room is required");
  return s.transaction(async (conn) => {
    if (apply)
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
    const meta = await conn.query(
      "SELECT area_id FROM booking_rooms WHERE id=?",
      [input.room_id],
    );
    if (!meta.length) throw new s.BookingError(404, "Room not found");
    if (apply)
      await conn.query("SELECT id FROM booking_areas WHERE id=? FOR UPDATE", [
        meta[0].area_id,
      ]);
    const room = await s.room(conn, input.room_id, apply),
      permissions = await s.permissions(conn, user, room);
    s.requirePermission(permissions, "manage");
    if (!room.active || !room.area_active)
      throw new s.BookingError(409, "Cannot import into an inactive room");
    const calendars = await loadURL(conn, input),
      events = calendarEvents(calendars, room);
    const accounts = await conn.query(
      "SELECT id,email FROM users WHERE status='active'",
    );
    const plans = [],
      issues = [],
      conflicts = [],
      allExisting = [];
    for (const event of events) {
      if (event.unsupported_properties.length)
        issues.push({ uid: event.uid, error: "Unmapped MRBS calendar properties: " + event.unsupported_properties.join(", ") });
      const existing = await conn.query(
        "SELECT * FROM booking_ical_sources WHERE room_id=? AND uid=?",
        [room.id, event.uid],
      );
      const prior = existing[0];
      let action = event.cancelled ? "cancel" : prior ? "update" : "create";
      if (
        prior &&
        (event.sequence < prior.sequence ||
          (event.sequence === prior.sequence && event.digest === prior.digest))
      )
        action = "skip";
      else if (prior && event.digest === prior.digest) action = "metadata";
      else if (
        prior &&
        event.sequence === prior.sequence &&
        !input.acceptSameSequence
      )
        issues.push({
          uid: event.uid,
          error:
            "Content changed without increasing SEQUENCE; explicitly confirm same-sequence replacement",
        });
      const rows = prior
        ? await conn.query(
            "SELECT b.*,o.recurrence_key,o.native_revision FROM booking_ical_occurrences o JOIN booking_reservations b ON b.id=o.reservation_id WHERE o.source_id=?",
            [prior.id],
          )
        : [];
      const associated = prior
        ? await conn.query(
            "SELECT * FROM booking_reservations WHERE calendar_source_id=?",
            [prior.id],
          )
        : [];
      if (!["skip", "metadata"].includes(action))
        allExisting.push(...new Set([...rows, ...associated].map((r) => r.id)));
      if (
        !["skip", "metadata"].includes(action) &&
        !input.overwriteNativeEdits &&
        (rows.some((r) => r.revision !== r.native_revision) ||
          associated.some(
            (r) =>
              ["approved", "pending"].includes(r.status) &&
              !rows.some((x) => x.id === r.id),
          ))
      )
        issues.push({
          uid: event.uid,
          error:
            "Booking was edited in the intranet; explicitly confirm source replacement",
        });
      for (const item of event.occurrences) {
        if (["skip", "metadata"].includes(action)) continue;
        // Source identities and historical reservations remain exact. Only
        // new or changed calendar intervals follow the room's entry policy.
        const unchanged = rows.some(
          (row) =>
            row.recurrence_key === item.key &&
            Number(row.start_utc_ms) === item.start &&
            Number(row.end_utc_ms) === item.end,
        );
        if (!unchanged && action !== "cancel")
          Object.assign(item, s.normalizeBookingRange(item, room));
        const mapped = item.organiser ? input.owners?.[item.organiser] : null;
        const owner = item.organiser
          ? accounts.find(
              (a) =>
                a.id === mapped ||
                a.email.toLowerCase() ===
                  String(mapped || item.organiser).toLowerCase(),
            )
          : accounts.find((a) => a.id === user.id);
        if (!owner)
          issues.push({
            uid: event.uid,
            owner: item.organiser,
            error: "Unmatched active owner",
          });
        else item.owner_id = owner.id;
        if (item.type !== null && !room.policy.types.includes(item.type))
          issues.push({ uid: event.uid, error: "Unmapped booking type: " + item.type });
        if (action !== "skip" && input.enforcePolicy !== false)
          try {
            s.policyCheck(
              { type: item.type ?? room.policy.types[0], kind: "booking", fields: item.fields },
              [item],
              room,
              true,
              item.fields, // Imports retain source/history values rather than inventing current choices.
            );
          } catch (e) {
            issues.push({
              uid: event.uid,
              date: DateTime.fromMillis(item.start, {
                zone: room.timezone,
              }).toISODate(),
              error: e.message,
            });
          }
      }
      plans.push({
        ...event,
        action,
        source_id: prior?.id || randomUUID(),
        series_id: prior?.series_id || (event.recurring ? randomUUID() : null),
        existing: [
          ...new Map([...rows, ...associated].map((r) => [r.id, r])).values(),
        ],
      });
    }
    const proposed = [];
    for (const plan of plans.filter(
      (p) => !["skip", "metadata", "cancel"].includes(p.action),
    ))
      for (const item of plan.occurrences) {
        const overlap = await s.conflicts(conn, room, [item], allExisting);
        if (overlap.length)
          conflicts.push(...overlap.map((c) => ({ ...c, uid: plan.uid })));
        for (const other of proposed)
          if (other.start < item.end && other.end > item.start)
            conflicts.push({
              uid: plan.uid,
              other: other.uid,
              date: DateTime.fromMillis(item.start, {
                zone: room.timezone,
              }).toISODate(),
            });
        proposed.push({ ...item, uid: plan.uid });
      }
    const review = {
      room_id: room.id,
      timezone: room.timezone,
      events: plans.map((p) => ({
        uid: p.uid,
        sequence: p.sequence,
        action: p.action,
        occurrences: p.occurrences.map((o) => ({
          start: new Date(o.start).toISOString(),
          end: new Date(o.end).toISOString(),
          owner_id: o.owner_id,
          title: o.title,
        })),
      })),
      issues,
      conflicts,
      counts: {
        events: plans.length,
        occurrences: proposed.length,
        skipped: plans.filter((p) => p.action === "skip").length,
      },
    };
    if (!apply) return review;
    if (issues.length || conflicts.length)
      throw new s.BookingError(
        409,
        "Calendar import rejected atomically; resolve the dry-run findings",
        { conflicts, issues },
      );
    for (const plan of plans.filter((p) => p.action !== "skip")) {
      if (plan.series_id) {
        const previous = await conn.query(
          "SELECT owner_id,rule FROM booking_series WHERE id=?",
          [plan.series_id],
        );
        const rule = {
          ...(previous.length ? s.json(previous[0].rule) : {}),
          source: "ical",
          uid: plan.uid,
          calendar: plan.calendar,
          ...(plan.anchor ? { anchor: plan.anchor } : {}),
        };
        await conn.query(
          "INSERT INTO booking_series (id,owner_id,rule) VALUES (?,?,?) ON DUPLICATE KEY UPDATE rule=VALUES(rule)",
          [
            plan.series_id,
            plan.occurrences[0]?.owner_id || previous[0]?.owner_id || user.id,
            JSON.stringify(rule),
          ],
        );
      }
      if (plan.action === "metadata") {
        await conn.query(
          "UPDATE booking_ical_sources SET sequence=?,calendar=? WHERE id=?",
          [plan.sequence, JSON.stringify(plan.calendar), plan.source_id],
        );
        continue;
      }
      for (const old of plan.existing)
        await conn.query(
          "UPDATE booking_reservations SET status='cancelled',revision=revision+1 WHERE id=?",
          [old.id],
        );
      await conn.query(
        "INSERT INTO booking_ical_sources (id,room_id,uid,sequence,digest,series_id,calendar) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE sequence=VALUES(sequence),digest=VALUES(digest),series_id=VALUES(series_id),calendar=VALUES(calendar)",
        [
          plan.source_id,
          room.id,
          plan.uid,
          plan.sequence,
          plan.digest,
          plan.series_id,
          JSON.stringify(plan.calendar),
        ],
      );
      await conn.query(
        "DELETE FROM booking_ical_occurrences WHERE source_id=?",
        [plan.source_id],
      );
      if (plan.action !== "cancel")
        for (const item of plan.occurrences) {
          const id = randomUUID();
          // MRBS import.php preserves the calendar CLASS bit; interactive-save
          // defaults do not rewrite imported flags. Overrides apply on reads.
          const privacy = !!item.private;
          await conn.query(
            `INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,type,private,confirmed,status,fields,calendar_source_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
              id,
              room.id,
              item.owner_id,
              plan.series_id,
              item.start,
              item.end,
              item.title,
              item.notes,
              item.type ?? room.policy.types[0],
              privacy,
              item.confirmed,
              "approved",
              JSON.stringify(item.fields),
              plan.source_id,
            ],
          );
          await conn.query(
            "INSERT INTO booking_ical_occurrences (source_id,recurrence_key,reservation_id) VALUES (?,?,?)",
            [plan.source_id, item.key, id],
          );
          await s.audit(conn, user, room.id, id, "ical-imported", {
            uid: plan.uid,
            sequence: plan.sequence,
          });
        }
      await s.audit(conn, user, room.id, null, "ical-" + plan.action, {
        uid: plan.uid,
        sequence: plan.sequence,
        count: plan.occurrences.length,
      });
    }
    return { ...review, applied: true };
  });
}

for (const [path, apply] of [
  ["/imports/ical/dry-run", false],
  ["/imports/ical/apply", true],
])
  router.post(path, async (req, res, next) => {
    try {
      res.json({
        success: true,
        data: await importCalendar(req.user, req.body, apply),
      });
    } catch (e) {
      if (e instanceof s.BookingError) return next(e);
      next(new s.BookingError(400, "Calendar import failed: " + e.message));
    }
  });
module.exports = { router, decodeUpload, calendarEvents, importCalendar };
